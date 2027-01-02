'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const source = fs.readFileSync(path.join(root, 'script.js'), 'utf8');

function browser(deferTimers = false) {
    const navigations = [];
    const elements = new Map();
    const storage = new Map();
    const listeners = new Map();
    const documentListeners = new Map();
    const timers = new Map();
    const appended = [];
    let timerId = 0;
    const context = {
        URL, URLSearchParams, console,
        setTimeout: (callback) => {
            const id = ++timerId;
            if (deferTimers) timers.set(id, callback); else callback();
            return id;
        },
        clearTimeout: (id) => timers.delete(id),
        requestAnimationFrame: (callback) => callback(),
        localStorage: {
            getItem: (key) => storage.get(key),
            setItem: (key, value) => storage.set(key, value),
            removeItem: (key) => storage.delete(key),
        },
        document: {
            addEventListener: (type, callback) => documentListeners.set(type, callback),
            querySelectorAll: () => [],
            createElement: (tag) => ({ tag, remove() {} }),
            head: { appendChild: (node) => appended.push(node) },
            body: { classList: (() => {
                const classes = new Set();
                return { add: (name) => classes.add(name), remove: (name) => classes.delete(name), contains: (name) => classes.has(name) };
            })() },
            getElementById: (id) => {
                if (!elements.has(id)) elements.set(id, {
                    hidden: true, scrollIntoView() {}, addEventListener() {}, querySelectorAll: () => [],
                    querySelector: (selector) => id === 'leadModal' && selector === '[role="dialog"]' ? { focus() {} } : null,
                });
                return elements.get(id);
            },
        },
        window: { location: { assign: (url) => navigations.push(url) }, open() {}, addEventListener: (type, callback) => listeners.set(type, callback) },
    };
    vm.createContext(context);
    vm.runInContext(`${source}\nglobalThis.funnel = LeadFunnel; globalThis.buildUrl = buildCalendlyUrl;`, context);
    return { context, navigations, elements, storage, listeners, documentListeners, timers, appended };
}

const booking = {
    leadId: '919876543210', paymentId: 'pay_1',
    plan: { id: 'mock', name: 'Mock Interview', price: 349 },
    bookingUrl: 'https://calendly.com/x/y?utm_term=opaque-reference',
    prefill: { name: 'Asha & Verma', email: 'asha+career@example.com', contact: '+919876543210' },
};

function preparePurchase(context) {
    vm.runInContext('Catalog.ready = true; Catalog.checkoutEnabled = true;', context);
    const stub = () => ({ textContent: '', hidden: true, setAttribute() {}, focus() {}, querySelector: () => null, querySelectorAll: () => [] });
    context.funnel.els = { planName: stub(), planPrice: stub(), modal: stub(), dialog: { focus() {} }, submit: stub(), form: stub() };
    context.funnel.prefillForm = () => {};
    context.funnel.setFormError = () => {};
    context.funnel.showView = () => {};
}

test('reminder tokens are removed before analytics and still resume the lead', async () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const analyticsStart = html.indexOf('<script async src="https://www.googletagmanager.com/');
    assert.ok(analyticsStart > 0, 'Analytics tag is present');

    const { context, storage } = browser(true);
    const token = 'synthetic_reminder_token_123';
    let current = new URL(`https://debugyourcareer.in/?utm_source=facebook&resume=${token}#plans`);
    const location = {};
    for (const property of ['href', 'hostname', 'pathname', 'search', 'hash']) {
        Object.defineProperty(location, property, { get: () => current[property] });
    }
    context.window.location = context.location = location;
    context.window.history = context.history = {
        replaceState: (_state, _title, url) => { current = new URL(url, current); },
    };
    context.document.referrer = '';

    const earlyScripts = html.slice(0, analyticsStart).matchAll(/<script(?![^>]*type=)[^>]*>([\s\S]*?)<\/script>/g);
    for (const [, script] of earlyScripts) vm.runInContext(script, context);

    assert.equal(current.searchParams.has('resume'), false, 'Analytics must not see the reminder token in the URL');
    assert.equal(current.searchParams.get('utm_source'), 'facebook');
    assert.equal(current.hash, '#plans');
    vm.runInContext('captureAttribution()', context);
    assert.doesNotMatch(JSON.parse(storage.get('dyc.attribution')).data.landing_page, /resume=/);

    let request;
    let opened;
    const values = { name: 'Test User', phone: '9876543210', email: 'test@example.com', currentStatus: 'graduate' };
    context.funnel.els = { form: { reset() {} } };
    context.funnel.open = (plan, source) => { opened = [plan, source]; };
    context.fetch = async (url, options) => {
        request = { url, body: JSON.parse(options.body) };
        return { ok: true, json: async () => ({ paid: false, planId: 'mock', values }) };
    };
    await context.funnel.resumeFromReminder();
    assert.equal(request?.url, '/api/resume');
    assert.equal(request?.body.token, token);
    assert.deepEqual(opened, ['mock', 'reminder_email']);
    assert.deepEqual(JSON.parse(storage.get('dyc.lead')).values, values);
});

test('public catalog replaces stale plans with escaped managed cards and announces checkout pauses', async () => {
    const { context, elements } = browser(true);
    const catalog = {
        revision: 3, checkoutEnabled: false, announcement: '<strong>Back soon</strong>',
        plans: [{
            id: 'career-pack', name: '<img src=x>', price: 250.5, active: true,
            period: '/ pack', description: '<script>bad</script>', features: ['Feedback & support'], badge: 'New',
        }],
    };
    context.fetch = async () => ({ ok: true, json: async () => catalog });
    assert.equal(vm.runInContext('typeof loadCatalog', context), 'function');
    await vm.runInContext('loadCatalog()', context);
    const markup = elements.get('plansGrid').innerHTML;
    assert.match(markup, /career-pack/);
    assert.match(markup, /250.5/);
    assert.match(markup, /&lt;img/);
    assert.doesNotMatch(markup, /<script>|<img src=x/);
    assert.doesNotMatch(markup, /Diagnosis Session/);
    assert.equal(elements.get('catalogAnnouncement').textContent, catalog.announcement);
    assert.match(elements.get('catalogMessage').textContent, /paused/i);
});

test('managed plan cards use the escaped plan button label from the catalog', async () => {
    const { context, elements } = browser(true);
    const catalog = {
        revision: 4, checkoutEnabled: true, announcement: '', buttonLabels: { plan: 'Choose <b>this</b> plan', payment: 'Pay securely' },
        plans: [{ id: 'mock', name: 'Mock', price: 349, period: '/ session', description: 'Practice', features: ['Feedback'], badge: '' }],
    };
    context.fetch = async () => ({ ok: true, json: async () => catalog });
    await vm.runInContext('loadCatalog()', context);
    const markup = elements.get('plansGrid').innerHTML;
    assert.match(markup, />Choose &lt;b&gt;this&lt;\/b&gt; plan<\/button>/);
    assert.doesNotMatch(markup, /Book &amp; pay/);
});

test('managed plan badges occupy their own row before titles instead of covering them on mobile', () => {
    const { context } = browser(true);
    const markup = vm.runInContext(`planCards([{
        id: 'mock', name: 'Mock Interview', price: 349, period: '/ session',
        description: 'Practice your interview', features: ['Feedback'], badge: 'Most popular'
    }], true)`, context);
    assert.match(markup, /plan-card--managed/);
    assert.ok(markup.indexOf('class="plan-tag"') < markup.indexOf('<h3>'));
    const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    const badgeStyle = css.match(/\.plan-card--managed \.plan-tag\s*\{([^}]+)\}/)?.[1] || '';
    assert.match(badgeStyle, /position:\s*static/);
    assert.match(badgeStyle, /max-width:\s*100%/);
});

test('managed pricing allows long valid suffixes to wrap rather than widening the mobile grid', () => {
    const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    const cardStyle = css.match(/\.plan-card--managed\s*\{([^}]+)\}/)?.[1] || '';
    const priceStyle = css.match(/\.plan-card--managed \.plan-price\s*\{([^}]+)\}/)?.[1] || '';
    const suffixStyle = css.match(/\.plan-card--managed \.plan-period\s*\{([^}]+)\}/)?.[1] || '';
    assert.match(cardStyle, /min-width:\s*0/);
    assert.match(priceStyle, /flex-wrap:\s*wrap/);
    assert.match(suffixStyle, /overflow-wrap:\s*anywhere/);
});

test('checkout cannot open for unverified pricing, paused sales or removed plans', () => {
    const { context, elements } = browser(true);
    preparePurchase(context);
    vm.runInContext('Catalog.ready = false;', context);
    context.funnel.open('mock', 'plans');
    assert.equal(context.funnel.els.modal.hidden, true);
    assert.match(elements.get('catalogMessage').textContent, /load/i);
    vm.runInContext('Catalog.ready = true; Catalog.checkoutEnabled = false;', context);
    context.funnel.open('mock', 'plans');
    assert.equal(context.funnel.els.modal.hidden, true);
    assert.match(elements.get('catalogMessage').textContent, /paused/i);
    vm.runInContext('Catalog.checkoutEnabled = true;', context);
    context.funnel.open('nonexistent', 'plans');
    assert.equal(context.funnel.els.modal.hidden, true);
    assert.match(elements.get('catalogMessage').textContent, /available/i);
});

test('Razorpay checkout is fetched once when booking starts, not on page load', () => {
    const { context, appended } = browser(true);
    preparePurchase(context);
    assert.equal(appended.length, 0, 'no checkout script before the visitor shows intent');
    context.funnel.open('mock', 'plans');
    context.funnel.open('mock', 'plans');
    const scripts = appended.filter((node) => node.tag === 'script');
    assert.equal(scripts.length, 1);
    assert.equal(scripts[0].src, 'https://checkout.razorpay.com/v1/checkout.js');
    scripts[0].onerror();
    context.funnel.open('mock', 'plans');
    assert.equal(appended.filter((node) => node.tag === 'script').length, 2, 'a failed load can be retried');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /<script[^>]+checkout\.razorpay\.com/);
});

test('opening the booking form focuses the dialog without opening the mobile keyboard', () => {
    const { context } = browser(true);
    preparePurchase(context);
    let focused = '';
    const firstInput = { value: '', focus: () => { focused = 'input'; } };
    const dialog = { focus: () => { focused = 'dialog'; } };
    const modal = {
        hidden: true,
        setAttribute() {},
        querySelector: () => dialog,
    };
    context.funnel.els.modal = modal;
    context.funnel.els.dialog = dialog;
    context.funnel.els.form.querySelectorAll = () => [firstInput];

    context.funnel.open('mock', 'plans');

    assert.equal(focused, 'dialog');
});

test('Shift+Tab from the booking dialog stays inside the form', () => {
    const { context, elements, documentListeners } = browser(true);
    vm.runInContext('Catalog.ready = Catalog.checkoutEnabled = true;', context);
    const focusable = () => ({
        tabIndex: 0,
        disabled: false,
        addEventListener() {},
        getClientRects: () => [{}],
        focus() { context.document.activeElement = this; },
    });
    const close = focusable();
    const input = { ...focusable(), value: '' };
    const submit = focusable();
    const dialog = { focus() { context.document.activeElement = this; } };
    const modal = {
        hidden: true,
        setAttribute() {},
        querySelector: () => dialog,
        contains: (element) => [dialog, close, input, submit].includes(element),
        querySelectorAll: (selector) => selector === '[data-close-modal]' ? [close]
            : selector === 'button, input, select, a[href]' ? [close, input, submit] : [],
    };
    const form = {
        addEventListener() {},
        querySelectorAll: (selector) => selector === 'input, select' ? [input]
            : selector === 'input[required]' ? [input] : [],
    };
    elements.set('leadModal', modal);
    elements.set('leadForm', form);
    elements.set('leadSubmit', { querySelector: () => null, addEventListener() {} });
    context.funnel.resumePendingBooking = () => {};
    context.funnel.resumeFromReminder = () => {};
    context.funnel.init();
    context.funnel.open('mock', 'plans');

    assert.equal(context.document.activeElement, dialog);
    assert.equal(modal.hidden, false);
    const event = { key: 'Tab', shiftKey: true, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    documentListeners.get('keydown')(event);

    assert.equal(event.defaultPrevented, true);
    assert.equal(context.document.activeElement, submit);
});

test('contact form catches incomplete mobile numbers before sending and preserves drafts on failure', async () => {
    const { context, elements } = browser(true);
    const status = { textContent: '' };
    const submit = { disabled: false };
    const values = { name: 'Asha Verma', phone: '987654321', email: 'asha@example.com', message: 'Help with interviews', website: '' };
    context.FormData = class {
        *[Symbol.iterator]() { yield* Object.entries(values); }
    };
    let onSubmit, resets = 0, phoneFocused = false;
    const dataset = {};
    elements.set('contactForm', {
        dataset,
        elements: { phone: { focus: () => { phoneFocused = true; } } },
        querySelector: (selector) => selector === '[type="submit"]' ? submit : status,
        addEventListener: (_type, callback) => { onSubmit = callback; },
        reset: () => { resets++; },
    });
    const requests = [];
    context.fetch = async (url, options) => {
        requests.push({ url, body: JSON.parse(options.body) });
        return { ok: true, json: async () => requests.length === 1 ? {} : { received: true } };
    };
    vm.runInContext('getAttribution = () => ({ utm_source: "test" }); initContactForm();', context);

    await onSubmit({ preventDefault() {} });
    assert.equal(requests.length, 0);
    assert.match(status.textContent, /10-digit/);
    assert.equal(phoneFocused, true);
    values.phone = '9876543210';

    await onSubmit({ preventDefault() {} });
    assert.equal(resets, 0);
    assert.match(status.textContent, /try again/i);
    assert.equal(submit.disabled, false);
    assert.equal(dataset.sent, undefined, 'the postcard is only stamped once the message is confirmed');

    await onSubmit({ preventDefault() {} });
    assert.deepEqual(requests[1], { url: '/api/contact', body: { ...values, consent: true, attribution: { utm_source: 'test' } } });
    assert.equal(resets, 1);
    assert.match(status.textContent, /message received/i);
    assert.equal(dataset.sent, 'true');
    assert.equal(submit.disabled, false);
});

test('checkout submits the price shown when the customer opened the form', async () => {
    const { context } = browser(true);
    preparePurchase(context);
    context.funnel.open('mock', 'plans');
    context.funnel.formValues = () => ({ name: 'Test User', phone: '9876543210', email: 'test@example.com' });
    context.funnel.setFieldError = () => {};
    context.funnel.setSubmitting = () => {};
    vm.runInContext(`
        getAttribution = () => ({});
        googleMetadata = () => ({});
        readUrlAttribution = () => ({});
        getMetaIds = () => ({});
        api = async (_path, payload) => { globalThis.sent = payload; throw new Error('Connection failed'); };
        PLANS.mock.price = 999;
    `, context);
    await context.funnel.submit();
    assert.equal(context.sent.expectedPrice, 349);
});

test('reminder links wait for current catalog pricing before opening their plan', async () => {
    const { context } = browser(true);
    context.window.location = { search: '?resume=synthetic_reminder_token_123', pathname: '/', hash: '' };
    context.window.history = { replaceState() {} };
    context.funnel.els = { form: { reset() {} } };
    context.fetch = async () => ({ ok: true, json: async () => ({ paid: false, planId: 'mock', values: { phone: '9876543210' } }) });
    let release;
    context.catalogLoading = new Promise((resolve) => { release = resolve; });
    vm.runInContext('Catalog.loading = catalogLoading;', context);
    let opened = false;
    context.funnel.open = () => { opened = true; };
    const resuming = context.funnel.resumeFromReminder();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(opened, false);
    release();
    await resuming;
    assert.equal(opened, true);
});

test('previously stored attribution does not resend reminder tokens', () => {
    const { context, storage } = browser(true);
    storage.set('dyc.attribution', JSON.stringify({
        savedAt: Date.now(),
        data: {
            utm_source: 'facebook',
            landing_page: 'https://debugyourcareer.in/?utm_source=facebook&resume=synthetic_token',
            referrer: 'https://debugyourcareer.in/?resume=synthetic_token',
        },
    }));

    const attribution = vm.runInContext('getAttribution()', context);

    assert.equal(new URL(attribution.landing_page).searchParams.has('resume'), false);
    assert.equal(new URL(attribution.referrer).searchParams.has('resume'), false);
    assert.equal(new URL(attribution.landing_page).searchParams.get('utm_source'), 'facebook');
    assert.doesNotMatch(storage.get('dyc.attribution'), /resume=/);
});

test('booking links do not repeat prices while each plan shows its actual price', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const { PLANS: serverPlans } = require('../lib/config');
    const cards = [...html.matchAll(/<div class="plan-card(?: [^"]*)?">([\s\S]*?)<div class="plan-cta">([\s\S]*?)<\/div>\s*<\/div>/g)];
    assert.equal(cards.length, Object.keys(serverPlans).length);

    for (const [, card, action] of cards) {
        const link = action.match(/<a\b([^>]*)>([\s\S]*?)<\/a>/);
        const planId = link?.[1].match(/data-plan-id="([^"]+)"/)?.[1];
        const price = card.match(/<div class="plan-price">[\s\S]*?<span class="plan-currency">₹<\/span><span class="plan-amount">([^<]+)<\/span>/);
        assert.ok(serverPlans[planId], `Unknown plan in booking link: ${planId}`);
        assert.ok(price, `Missing visible price for ${planId}`);
        assert.equal(Number(price[1].replace(/,/g, '')), serverPlans[planId].price);
        assert.doesNotMatch(link[2], /₹|&#8377;|&#x20b9;/i, `${planId} repeats the price on its button`);
    }

    for (const filename of fs.readdirSync(path.join(root, 'blog')).filter((name) => name.endsWith('.html'))) {
        const page = fs.readFileSync(path.join(root, 'blog', filename), 'utf8');
        for (const [, label] of page.matchAll(/<a\b[^>]*href="\/#plans"[^>]*>([\s\S]*?)<\/a>/g)) {
            assert.doesNotMatch(label, /₹|&#8377;|&#x20b9;/i, `${filename} repeats the price on a booking link`);
        }
    }
});

test('the booking form discloses the selected price before continuing to payment', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const form = html.match(/<form id="leadForm"[^>]*>([\s\S]*?)<\/form>/)?.[1];
    assert.ok(form, 'Booking form is present');
    const pricePosition = form.indexOf('id="leadPlanPrice"');
    const submitPosition = form.indexOf('id="leadSubmit"');
    assert.ok(pricePosition >= 0 && pricePosition < submitPosition, 'Show the plan price before the submit button');
    assert.match(form.slice(0, submitPosition), /plan price/i);
    const initialLabel = form.match(/<span class="lead-form__submit-label">([^<]+)<\/span>/)?.[1];
    assert.equal(initialLabel, 'Continue');

    const { context } = browser(true);
    const { PLANS: serverPlans } = require('../lib/config');
    preparePurchase(context);
    const label = { textContent: initialLabel };
    context.funnel.els.submit.querySelector = () => label;
    for (const [planId, plan] of Object.entries(serverPlans)) {
        context.funnel.open(planId, 'plans');
        assert.equal(context.funnel.els.planName.textContent, plan.name);
        assert.equal(Number(context.funnel.els.planPrice.textContent.replace(/[₹,]/g, '')), plan.price);
    }

    context.funnel.setSubmitting(true);
    assert.equal(context.funnel.els.submit.disabled, true);
    context.funnel.setSubmitting(false);
    assert.equal(context.funnel.els.submit.disabled, false);
    assert.equal(label.textContent, 'Continue');
});

test('the booking form submit button uses the managed payment label after opening and saving', async () => {
    const { context } = browser(true);
    preparePurchase(context);
    vm.runInContext("Catalog.buttonLabels = { plan: 'Book now', payment: 'Pay securely' };", context);
    const label = { textContent: 'Continue' };
    context.funnel.els.submit.querySelector = () => label;
    context.funnel.open('mock', 'plans');
    assert.equal(label.textContent, 'Pay securely');
    context.funnel.setSubmitting(true);
    context.funnel.setSubmitting(false);
    assert.equal(label.textContent, 'Pay securely');
});

test('booking copy explains the paid service without judging visitors', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const dialog = html.match(/<div id="leadModal"[\s\S]*?<\/form>/)?.[0] || '';
    const faq = html.match(/<section class="faq"[\s\S]*?<\/section>/)?.[0] || '';
    assert.match(dialog, /pay securely/i);
    assert.match(faq, /current options and prices before you book/i);
    const judgmentalCopy = html.match(/only serious|serious only|no free slots|aren't committed|wastes both our time|best ₹89 you'll ever spend/i);
    assert.equal(judgmentalCopy?.[0], undefined, 'Avoid judgmental or high-pressure booking copy');
});

test('fresh paid transition opens same-tab Calendly; returning stays manual without an embed', () => {
    const { context, navigations, elements } = browser();
    context.funnel.showBooking(booking, { autoNavigate: true });
    assert.equal(navigations.length, 1);
    const url = new URL(navigations[0]);
    assert.equal(url.searchParams.get('utm_term'), 'opaque-reference');
    assert.equal(url.searchParams.get('name'), booking.prefill.name);
    assert.equal(url.searchParams.get('email'), booking.prefill.email);
    context.funnel.showBooking(booking);
    assert.equal(navigations.length, 1);
    assert.equal(elements.get('calendly-direct-link').href, url.toString());
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.doesNotMatch(html, /calendly-inline-widget|assets\.calendly\.com/);
    assert.doesNotMatch(source, /window\.open|initInlineWidget|onCalendlyMessage|metaEvent\('Schedule'|gaEvent\('schedule'/);
});

test('returning customers see API-confirmed bookings without clearing a newer pending payment', async () => {
    const { context, storage, elements, navigations } = browser();
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    context.fetch = async () => ({ ok: true, json: async () => ({ booked: true }) });
    await context.funnel.resumePendingBooking();
    assert.match(elements.get('booking-status-title')?.textContent || '', /booking is confirmed/i);
    assert.equal(storage.has('dyc.pendingBooking'), false);
    assert.equal(elements.get('calendly-direct-link').hidden, true);
    assert.match(elements.get('booking-next-copy')?.textContent || '', /check your email/i);
    assert.equal(navigations.length, 0);

    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    context.fetch = async () => {
        storage.set('dyc.pendingBooking', JSON.stringify({ ...booking, paymentId: 'pay_newer' }));
        return { ok: true, json: async () => ({ booked: true }) };
    };
    await context.funnel.resumePendingBooking();
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).paymentId, 'pay_newer');
});

test('restoring a booking records one view while its status is checked', async () => {
    const { context, storage } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let views = 0;
    context.window.gtag = (_command, name) => { if (name === 'booking_view') views++; };
    context.fetch = async () => ({ ok: true, json: async () => ({ booked: true }) });

    await context.funnel.resumePendingBooking();

    assert.equal(views, 1);
});

test('a booking shown in the background is counted when shown in the foreground', () => {
    const { context } = browser(true);
    let views = 0;
    context.window.gtag = (_command, name) => { if (name === 'booking_view') views++; };

    context.funnel.showBooking(booking, { background: true });
    context.funnel.showBooking(booking);

    assert.equal(views, 1);
});

test('a pending booking becomes confirmed automatically after Calendly sync without a refresh', async () => {
    const { context, storage, elements, navigations, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let checks = 0;
    context.fetch = async () => ({
        ok: true,
        json: async () => ++checks === 1 ? { ...booking, booked: false } : { booked: true },
    });

    await context.funnel.resumePendingBooking();
    assert.equal(checks, 1);
    assert.equal(timers.size, 1, 'A pending booking should schedule another status check');
    const [timerId, recheck] = timers.entries().next().value;
    timers.delete(timerId);
    await recheck();

    assert.equal(checks, 2);
    assert.match(elements.get('booking-status-title').textContent, /booking is confirmed/i);
    assert.equal(elements.get('calendly-direct-link').hidden, true);
    assert.equal(storage.has('dyc.pendingBooking'), false);
    assert.equal(timers.size, 0);
    assert.equal(navigations.length, 0);
});

test('background booking checks do not scroll or repeat analytics while waiting', async () => {
    const { context, storage, elements, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let views = 0;
    let scrolls = 0;
    context.window.gtag = (command, name) => { if (name === 'booking_view') views++; };
    context.document.getElementById('booking-success').scrollIntoView = () => { scrolls++; };
    context.fetch = async () => ({ ok: true, json: async () => ({ ...booking, booked: false }) });
    await context.funnel.resumePendingBooking();
    const initialViews = views;
    const initialScrolls = scrolls;

    const [timerId, recheck] = timers.entries().next().value;
    timers.delete(timerId);
    await recheck();
    assert.equal(views, initialViews);
    assert.equal(scrolls, initialScrolls);
    assert.equal(elements.get('calendly-direct-link').hidden, false);
    assert.equal(timers.size, 1);
});

test('a returned payment awaiting sync does not tell an already-booked customer to book again', async () => {
    const { context, storage, elements } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    context.fetch = async () => ({ ok: true, json: async () => ({ ...booking, booked: false }) });
    await context.funnel.resumePendingBooking();
    assert.equal(elements.get('booking-status-title').textContent, 'Your payment is confirmed.');
    assert.match(elements.get('calendly-setup-note').textContent, /already booked\? do not book again/i);
    assert.match(elements.get('calendly-setup-note').textContent, /checks.*automatically/i);
    assert.equal(elements.get('calendly-direct-link').hidden, false);
});

test('an API-confirmed booking remains visible after a page refresh', async () => {
    const initial = browser(true);
    initial.storage.set('dyc.pendingBooking', JSON.stringify(booking));
    initial.context.fetch = async () => ({ ok: true, json: async () => ({ booked: true }) });
    await initial.context.funnel.resumePendingBooking();

    const refreshed = browser(true);
    for (const [key, value] of initial.storage) refreshed.storage.set(key, value);
    await refreshed.context.funnel.resumePendingBooking();

    assert.match(refreshed.elements.get('booking-status-title')?.textContent || '', /booking is confirmed/i);
    assert.equal(refreshed.elements.get('calendly-direct-link').hidden, true);
    assert.equal(refreshed.storage.has('dyc.pendingBooking'), false);
    assert.equal(refreshed.navigations.length, 0);
});

test('a failed confirmed-receipt save retains the paid state for a later recheck', async () => {
    const { context, storage, elements } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    context.localStorage.setItem = () => { throw new Error('Storage quota reached'); };
    context.fetch = async () => ({ ok: true, json: async () => ({ booked: true }) });
    await context.funnel.resumePendingBooking();
    assert.match(elements.get('booking-status-title').textContent, /booking is confirmed/i);
    assert.equal(storage.has('dyc.pendingBooking'), true, 'Keep the paid state when the receipt cannot be saved');
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).paymentId, booking.paymentId);
});

test('a legacy booking under review never offers a duplicate scheduling link', async () => {
    const { context, storage, elements, navigations } = browser();
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let respond;
    context.fetch = () => new Promise((resolve) => { respond = resolve; });
    const checking = context.funnel.resumePendingBooking();
    const hiddenDuringCheck = elements.get('calendly-direct-link').hidden;
    respond({ ok: true, json: async () => ({ booked: false, review: true }) });
    await checking;
    assert.equal(hiddenDuringCheck, true);
    assert.equal(elements.get('calendly-direct-link').hidden, true);
    assert.match(elements.get('booking-status-title').textContent, /booking needs a quick review/i);
    assert.match(elements.get('booking-next-copy').textContent, /check your email/i);
    assert.match(elements.get('calendly-setup-note').textContent, /whatsapp.*do not pay again/i);
    assert.equal(storage.has('dyc.pendingBooking'), true);
    assert.equal(navigations.length, 0);
});

test('ambiguous booking review explains the issue and updates when the server confirms it', async () => {
    const { context, storage, elements, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let checks = 0;
    context.fetch = async () => ({
        ok: true,
        json: async () => ++checks === 1
            ? { booked: false, review: true, reviewReason: 'ambiguous_match' }
            : { booked: true },
    });

    await context.funnel.resumePendingBooking();
    assert.equal(elements.get('calendly-direct-link').hidden, true);
    assert.match(elements.get('calendly-setup-note').textContent, /multiple.*booking/i);
    assert.match(elements.get('calendly-setup-note').textContent, /do not book or pay again/i);
    assert.equal(timers.size, 1);
    const [timerId, recheck] = timers.entries().next().value;
    timers.delete(timerId);
    await recheck();
    assert.match(elements.get('booking-status-title').textContent, /booking is confirmed/i);
    assert.equal(timers.size, 0);
});

test('a booking review already shown is cleared on refresh instead of reappearing', async () => {
    const { context, storage, elements, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify({ ...booking, review: true, reviewReason: 'ambiguous_match' }));
    let checks = 0;
    context.fetch = async () => {
        checks++;
        return { ok: true, json: async () => ({ booked: false, review: true, reviewReason: 'ambiguous_match' }) };
    };
    await context.funnel.resumePendingBooking();
    assert.equal(elements.get('booking-success')?.hidden ?? true, true);
    assert.equal(storage.has('dyc.pendingBooking'), false);
    assert.equal(checks, 0);
    assert.equal(timers.size, 0);
});

test('a saved review stays hidden when the page first loads in a background tab', async () => {
    const { context, storage, elements, documentListeners } = browser(true);
    context.document.hidden = true;
    storage.set('dyc.pendingBooking', JSON.stringify({ ...booking, review: true, reviewReason: 'ambiguous_match' }));
    let checks = 0;
    context.fetch = async () => {
        checks++;
        return { ok: true, json: async () => ({ review: true, reviewReason: 'ambiguous_match' }) };
    };
    context.funnel.init();

    context.document.hidden = false;
    await documentListeners.get('visibilitychange')();

    assert.equal(elements.get('booking-success')?.hidden ?? true, true);
    assert.equal(storage.has('dyc.pendingBooking'), false);
    assert.equal(checks, 0);
});

test('a reviewed booking is hidden when returning to a cached page', () => {
    const { context, storage, elements, listeners } = browser(true);
    context.funnel.init();
    storage.set('dyc.pendingBooking', JSON.stringify({ ...booking, review: true, reviewReason: 'ambiguous_match' }));
    context.funnel.showBooking(booking, { review: true, reviewReason: 'ambiguous_match' });

    listeners.get('pagehide')();
    listeners.get('pageshow')({ persisted: true });

    assert.equal(elements.get('booking-success').hidden, true);
    assert.equal(context.document.body.classList.contains('payment-success-active'), false);
});

test('a cached review stays hidden when the restored tab is initially in the background', async () => {
    const { context, storage, elements, listeners, documentListeners } = browser(true);
    context.funnel.init();
    storage.set('dyc.pendingBooking', JSON.stringify({ ...booking, review: true, reviewReason: 'ambiguous_match' }));
    context.funnel.showBooking(booking, { review: true, reviewReason: 'ambiguous_match' });
    context.fetch = async () => ({
        ok: true, json: async () => ({ review: true, reviewReason: 'ambiguous_match' }),
    });

    listeners.get('pagehide')();
    context.document.hidden = true;
    listeners.get('pageshow')({ persisted: true });
    context.document.hidden = false;
    await documentListeners.get('visibilitychange')();

    assert.equal(elements.get('booking-success').hidden, true);
    assert.equal(storage.has('dyc.pendingBooking'), false);
});

test('starting a new purchase hides an earlier booking panel', () => {
    const { context, elements } = browser(true);
    context.funnel.showBooking(booking, { review: true, reviewReason: 'ambiguous_match' });
    preparePurchase(context);
    context.funnel.open('diagnosis', 'pricing');
    assert.equal(elements.get('booking-success').hidden, true);
    assert.equal(context.document.body.classList.contains('payment-success-active'), false);
});

test('starting a new purchase cancels the previous Calendly redirect', () => {
    const { context, timers } = browser(true);
    context.funnel.showBooking(booking, { autoNavigate: true });
    assert.equal(timers.size, 1);
    preparePurchase(context);

    context.funnel.open('diagnosis', 'pricing');

    assert.equal(timers.size, 0);
});

test('starting a new purchase cancels the previous booking poll', async () => {
    const { context, storage, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    context.fetch = async () => ({
        ok: true, json: async () => ({ review: true, reviewReason: 'ambiguous_match' }),
    });
    await context.funnel.resumePendingBooking();
    assert.equal(timers.size, 1);
    preparePurchase(context);

    context.funnel.open('diagnosis', 'pricing');

    assert.equal(timers.size, 0);
});

test('an in-flight booking check cannot reopen the panel after starting a new purchase', async () => {
    const { context, storage, elements, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let respond;
    context.fetch = () => new Promise((resolve) => { respond = resolve; });
    const checking = context.funnel.resumePendingBooking();
    preparePurchase(context);
    context.funnel.open('diagnosis', 'pricing');

    respond({ ok: true, json: async () => ({ review: true, reviewReason: 'ambiguous_match' }) });
    await checking;

    assert.equal(elements.get('booking-success').hidden, true);
    assert.equal(context.document.body.classList.contains('payment-success-active'), false);
    assert.equal(timers.size, 0);
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).paymentId, booking.paymentId);
});

test('returning to the tab does not reopen an old booking after starting a new purchase', async () => {
    const { context, storage, elements, documentListeners } = browser(true);
    context.funnel.init();
    storage.set('dyc.pendingBooking', JSON.stringify({ ...booking, review: true, reviewReason: 'ambiguous_match' }));
    context.funnel.showBooking(booking, { review: true, reviewReason: 'ambiguous_match' });
    preparePurchase(context);
    context.funnel.open('diagnosis', 'pricing');
    let checks = 0;
    context.fetch = async () => {
        checks++;
        return { ok: true, json: async () => ({ review: true, reviewReason: 'ambiguous_match' }) };
    };

    await documentListeners.get('visibilitychange')();

    assert.equal(elements.get('booking-success').hidden, true);
    assert.equal(checks, 0);
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).paymentId, booking.paymentId);
});

test('booking checks resume for a newly verified purchase', async () => {
    const { context, elements, timers } = browser(true);
    preparePurchase(context);
    context.funnel.open('mock', 'pricing');
    context.funnel.lead = { leadId: booking.leadId, prefill: booking.prefill };
    let checks = 0;
    context.fetch = async () => ({
        ok: true, json: async () => ++checks === 1
            ? { booked: false, review: true, reviewReason: 'ambiguous_match', plan: booking.plan, paymentId: booking.paymentId }
            : { booked: true },
    });

    await context.funnel.verify({});
    const [timerId, recheck] = timers.entries().next().value;
    timers.delete(timerId);
    await recheck();

    assert.equal(checks, 2);
    assert.match(elements.get('booking-status-title').textContent, /booking is confirmed/i);
});

test('an older saved review cannot replace a different newly verified booking', async () => {
    const { context, storage, elements, documentListeners } = browser(true);
    context.funnel.init();
    storage.set('dyc.pendingBooking', JSON.stringify({ ...booking, review: true, reviewReason: 'ambiguous_match' }));
    preparePurchase(context);
    context.funnel.open('resume', 'pricing');
    context.funnel.lead = { leadId: booking.leadId, prefill: booking.prefill };
    const newPlan = { id: 'resume', name: 'Resume Review', price: 199 };
    let oldChecks = 0;
    context.fetch = async (url) => ({
        ok: true,
        json: async () => {
            if (url.endsWith('/verify')) {
                return { booked: false, review: true, reviewReason: 'ambiguous_match', plan: newPlan, paymentId: 'pay_newer' };
            }
            oldChecks++;
            return { booked: false, review: true, reviewReason: 'ambiguous_match' };
        },
    });
    await context.funnel.verify({});
    assert.match(elements.get('booking-plan-copy').textContent, /resume review/i);

    await documentListeners.get('visibilitychange')();

    assert.match(elements.get('booking-plan-copy').textContent, /resume review/i);
    assert.equal(oldChecks, 0);
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).paymentId, booking.paymentId);
});

test('a failed recheck cannot reopen scheduling after an ambiguous booking review', async () => {
    const { context, storage, elements, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    context.fetch = async () => ({
        ok: true, json: async () => ({ booked: false, review: true, reviewReason: 'ambiguous_match' }),
    });
    await context.funnel.resumePendingBooking();
    context.fetch = async () => { throw new Error('Network unavailable'); };
    const [timerId, recheck] = timers.entries().next().value;
    timers.delete(timerId);
    await recheck();
    assert.equal(elements.get('calendly-direct-link').hidden, true);
    assert.match(elements.get('booking-status-title').textContent, /review/i);
    assert.match(elements.get('calendly-setup-note').textContent, /could not recheck/i);
    assert.match(elements.get('calendly-setup-note').textContent, /do not book or pay again/i);
});

test('a failed older booking recheck cannot replace a newer payment screen', async () => {
    const { context, storage, elements } = browser();
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    const newer = { ...booking, paymentId: 'pay_newer', bookingUrl: 'https://calendly.com/x/y?utm_term=newer' };
    context.fetch = async () => {
        storage.set('dyc.pendingBooking', JSON.stringify(newer));
        context.funnel.showBooking(newer);
        throw new Error('Network unavailable');
    };
    await context.funnel.resumePendingBooking();
    assert.equal(new URL(elements.get('calendly-direct-link').href).searchParams.get('utm_term'), 'newer');
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).paymentId, 'pay_newer');
});

test('booking navigation rejects unsafe destinations without losing the paid confirmation', () => {
    const { context, navigations, elements } = browser();
    for (const bookingUrl of ['https://evil.example/x', 'http://calendly.com/x', 'https://calendly.com:8443/x', 'https://user:pass@calendly.com/x', 'not a URL']) {
        assert.throws(() => context.buildUrl({ ...booking, bookingUrl }));
        context.funnel.showBooking({ ...booking, bookingUrl }, { autoNavigate: true });
        assert.equal(navigations.length, 0);
        assert.equal(elements.get('calendly-direct-link').hidden, true);
        assert.match(elements.get('calendly-setup-note').textContent, /do not pay again/i);
    }
});

test('Google metadata uses supported real tag identifiers and honors explicit opt-outs', () => {
    const { context } = browser();
    assert.equal(vm.runInContext('typeof captureGoogleIds', context), 'function');
    const requests = [];
    context.window.gtag = (command, stream, field, callback) => {
        requests.push([command, stream, field]);
        callback(field === 'client_id' ? '123.456' : '789');
    };
    const metadata = vm.runInContext('captureGoogleIds(); googleMetadata()', context);
    assert.equal(metadata.clientId, '123.456');
    assert.equal(metadata.sessionId, '789');
    assert.equal(requests.length, 2);
    assert.ok(requests.every(([command, stream]) => command === 'get' && stream === 'G-TQDPKWBBW0'));
    context.window['ga-disable-G-TQDPKWBBW0'] = true;
    const denied = vm.runInContext('googleMetadata()', context);
    assert.equal(denied.analyticsStorage, 'DENIED');
    assert.equal(denied.clientId, undefined);
});

test('browser Back cancels a pending redirect and rechecks booking without navigating again', () => {
    const { context, navigations, listeners, timers } = browser(true);
    context.funnel.init();
    context.funnel.showBooking(booking, { autoNavigate: true });
    assert.equal(timers.size, 1);
    assert.equal(typeof listeners.get('pagehide'), 'function');
    listeners.get('pagehide')();
    assert.equal(timers.size, 0);
    let checks = 0;
    context.funnel.resumePendingBooking = () => { checks++; };
    listeners.get('pageshow')({ persisted: true });
    assert.equal(checks, 1);
    assert.equal(navigations.length, 0);
});

test('leaving the page stops booking polling even if an in-flight check finishes later', async () => {
    const { context, storage, listeners, timers } = browser(true);
    context.funnel.init();
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let respond;
    context.fetch = () => new Promise((resolve) => { respond = resolve; });
    const checking = context.funnel.resumePendingBooking();
    listeners.get('pagehide')();
    respond({ ok: true, json: async () => ({ ...booking, booked: false }) });
    await checking;
    assert.equal(timers.size, 0);
});

test('booking polling pauses in a hidden tab and checks again when the tab becomes visible', async () => {
    const { context, storage, documentListeners, timers } = browser(true);
    context.funnel.init();
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    let checks = 0;
    context.fetch = async () => {
        checks++;
        return { ok: true, json: async () => ({ ...booking, booked: false }) };
    };
    await context.funnel.resumePendingBooking();
    assert.equal(timers.size, 1);
    const visibilityChanged = documentListeners.get('visibilitychange');
    assert.equal(typeof visibilityChanged, 'function');
    context.document.hidden = true;
    await visibilityChanged();
    assert.equal(timers.size, 0);
    context.document.hidden = false;
    await visibilityChanged();
    assert.equal(checks, 2);
    assert.equal(timers.size, 1);
});

test('overlapping booking rechecks share one in-flight request per payment', async () => {
    const { context, storage, timers } = browser(true);
    storage.set('dyc.pendingBooking', JSON.stringify(booking));
    const responses = [];
    context.fetch = () => new Promise((resolve) => responses.push(resolve));
    const first = context.funnel.resumePendingBooking();
    const second = context.funnel.resumePendingBooking();
    const requests = responses.length;
    for (const respond of responses) respond({ ok: true, json: async () => ({ ...booking, booked: false }) });
    await Promise.all([first, second]);
    assert.equal(requests, 1);
    assert.equal(timers.size, 1);
});

test('only server-verified payment opens booking, even when browser storage is unavailable', async () => {
    for (const verified of [true, false]) {
        const { context, navigations } = browser();
        context.funnel.lead = { leadId: booking.leadId, prefill: { email: 'outdated@example.com' } };
        context.funnel.showView = () => {};
        context.funnel.close = () => {};
        let retries = 0;
        context.funnel.showRetry = () => { retries++; };
        context.localStorage.setItem = () => { throw new Error('Storage disabled'); };
        context.fetch = async () => ({
            ok: verified, status: verified ? 200 : 400,
            json: async () => verified ? { ...booking, purchaseEventId: 'purchase_pay_1' } : { error: 'Bad signature' },
        });
        await context.funnel.verify({});
        assert.equal(navigations.length, verified ? 1 : 0);
        assert.equal(retries, verified ? 0 : 1);
        if (verified) assert.equal(new URL(navigations[0]).searchParams.get('email'), booking.prefill.email);
    }
});

test('re-verifying an existing booking shows its state without reopening Calendly', async () => {
    for (const [result, title] of [
        [{ booked: true }, /booking is confirmed/i],
        [{ booked: false, review: true }, /booking needs a quick review/i],
    ]) {
        const { context, storage, navigations, elements } = browser();
        storage.set('dyc.pendingBooking', JSON.stringify(booking));
        context.funnel.lead = { leadId: booking.leadId, prefill: booking.prefill };
        context.funnel.showView = () => {};
        context.funnel.close = () => {};
        context.fetch = async () => ({
            ok: true, json: async () => ({ ...result, plan: booking.plan, paymentId: booking.paymentId }),
        });
        await context.funnel.verify({});
        assert.equal(navigations.length, 0);
        assert.equal(elements.get('calendly-direct-link').hidden, true);
        assert.match(elements.get('booking-status-title').textContent, title);
        assert.equal(storage.has('dyc.pendingBooking'), !result.booked);
    }
});

test('a booking confirmed during payment verification also survives refresh', async () => {
    const initial = browser(true);
    initial.storage.set('dyc.pendingBooking', JSON.stringify(booking));
    initial.context.funnel.lead = { leadId: booking.leadId, prefill: booking.prefill };
    initial.context.funnel.showView = () => {};
    initial.context.funnel.close = () => {};
    initial.context.fetch = async () => ({
        ok: true, json: async () => ({ booked: true, plan: booking.plan, paymentId: booking.paymentId }),
    });
    await initial.context.funnel.verify({});
    const refreshed = browser(true);
    for (const [key, value] of initial.storage) refreshed.storage.set(key, value);
    await refreshed.context.funnel.resumePendingBooking();
    assert.match(refreshed.elements.get('booking-status-title')?.textContent || '', /booking is confirmed/i);
    const receipt = JSON.parse(refreshed.storage.get('dyc.confirmedBooking'));
    assert.equal(receipt.prefill, undefined);
    assert.equal(receipt.bookingUrl, undefined);
});

test('payment verification returning ambiguity keeps automatic review checks active', async () => {
    const { context, storage, timers, elements } = browser(true);
    context.funnel.lead = { leadId: booking.leadId, prefill: booking.prefill };
    context.funnel.showView = () => {};
    context.funnel.close = () => {};
    let checks = 0;
    context.fetch = async () => ({
        ok: true, json: async () => ++checks === 1
            ? { booked: false, review: true, reviewReason: 'ambiguous_match', plan: booking.plan, paymentId: booking.paymentId }
            : { booked: true },
    });
    await context.funnel.verify({});
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).review, true);
    assert.equal(timers.size, 1);
    const [timerId, recheck] = timers.entries().next().value;
    timers.delete(timerId);
    await recheck();
    assert.match(elements.get('booking-status-title').textContent, /booking is confirmed/i);
});

test('compact paid confirmation omits redundant step panels above the booking action', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.equal(/class="booking-success__step"/.test(html), false, 'Redundant step panels must be absent');
});

test('the booking-review fix uses a script revision newer than v7', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const revision = html.match(/src="script\.min\.js\?v=(\d+)"/);
    assert.ok(revision && Number(revision[1]) >= 8, 'Use a new asset revision so browsers do not retain the old review flow');
});

test('the public page loads and initializes the requested OpenAI pixel', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const head = html.match(/<head>([\s\S]*?)<\/head>/i)[1];
    const pixelScripts = [...head.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
        .map((match) => match[1]).filter((script) => /\boaiq\b|bzrcdn\.openai\.com/.test(script));
    assert.equal(pixelScripts.length, 1, 'Install the OpenAI pixel once in the page head');

    const inserted = [];
    const first = { parentNode: { insertBefore: (element, before) => {
        assert.equal(before, first);
        inserted.push(element);
    } } };
    const context = vm.createContext({
        document: {
            createElement: (tag) => {
                assert.equal(tag, 'script');
                return { set async(value) { this.isAsync = Boolean(value); }, get async() { return this.isAsync; } };
            },
            getElementsByTagName: (tag) => { assert.equal(tag, 'script'); return [first]; },
        },
    });
    context.window = context;
    vm.runInContext(pixelScripts[0], context);

    assert.equal(inserted.length, 1);
    assert.equal(inserted[0].src, 'https://bzrcdn.openai.com/sdk/oaiq.min.js');
    assert.equal(inserted[0].async, true);
    assert.equal(context.oaiq.q.length, 1);
    assert.equal(context.oaiq.q[0][0], 'init');
    assert.equal(context.oaiq.q[0][1].pixelId, '7na1xkDwiTedMniHSAd3aw');
    assert.equal(context.oaiq.q[0][1].debug, true);
});

test('free plans stay out of the homepage grid so they never sit beside the paid plans', async () => {
    const { context, elements } = browser(true);
    const plan = (id, price) => ({ id, name: id, price, period: '', description: 'd', features: ['f'], badge: '' });
    context.fetch = async () => ({ ok: true, json: async () => ({
        checkoutEnabled: true, announcement: '', plans: [plan('free-intro', 0), plan('diagnosis', 89)],
    }) });
    await vm.runInContext('loadCatalog()', context);
    assert.match(elements.get('plansGrid').innerHTML, /data-plan-id="diagnosis"/);
    assert.doesNotMatch(elements.get('plansGrid').innerHTML, /free-intro/);
    assert.equal(vm.runInContext("Object.hasOwn(PLANS, 'free-intro')", context), false);
});

const resumePurchase = {
    plan: { id: 'resume', name: 'Resume Review', price: 199 }, paymentId: 'pay_r', purchaseEventId: 'purchase_pay_r',
    materials: { kind: 'resume', state: 'waiting' },
};

/** Pays for the resume review in a browser whose API answers come from `replies`. */
async function buyReview(replies = {}) {
    const page = browser(true);
    const requests = [];
    page.context.fetch = async (url, options) => {
        requests.push({ url, options });
        const reply = url === '/api/verify' ? resumePurchase : replies[url];
        return { ok: !reply.error, status: reply.error ? 400 : 200, json: async () => reply };
    };
    preparePurchase(page.context);
    page.context.funnel.close = () => {};
    page.context.funnel.lead = { leadId: '919876543210', prefill: booking.prefill, plan: resumePurchase.plan };
    await page.context.funnel.verify({ razorpay_order_id: 'o', razorpay_payment_id: 'pay_r', razorpay_signature: 's' });
    return { ...page, requests };
}

test('a paid resume review asks for the resume instead of opening Calendly', async () => {
    const { elements, navigations, timers, storage } = await buyReview();
    for (const callback of timers.values()) callback();

    assert.equal(elements.get('booking-success').hidden, false);
    assert.equal(elements.get('resume-upload').hidden, false);
    assert.equal(elements.get('profile-links').hidden, true);
    assert.equal(elements.get('calendly-direct-link').hidden, true);
    assert.match(elements.get('booking-status-title').textContent, /resume/i);
    assert.doesNotMatch(elements.get('booking-next-copy').textContent, /calendly/i);
    assert.deepEqual(navigations, []);
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).materials.kind, 'resume');
});

test('a buyer who refreshes gets the resume form back, and choosing a file does not reset it', async () => {
    const reply = { booked: false, materials: { kind: 'resume', state: 'waiting' }, plan: resumePurchase.plan };
    const { context, elements, requests, timers } = await buyReview({ '/api/booking-link': reply });
    context.funnel.bookingViewPaymentId = null;
    elements.get('resume-upload').hidden = true;

    await context.funnel.resumePendingBooking();
    assert.equal(elements.get('resume-upload').hidden, false);
    assert.equal(elements.get('calendly-direct-link').hidden, true);

    // Opening the phone's file picker hides and shows the tab.
    const before = requests.length;
    await context.funnel.resumePendingBooking({ background: true });
    assert.equal(requests.length, before);
    assert.equal(timers.size, 0, 'Written reviews do not poll Calendly');
});

test('sending a resume uploads the file for this payment and confirms it was received', async () => {
    const reply = { materials: { kind: 'resume', state: 'received', fileName: 'Asha रिज्यूमे.pdf' } };
    const { context, elements, requests, storage } = await buyReview({ '/api/materials/resume': reply });
    const file = { name: 'Asha रिज्यूमे.pdf', size: 1000 };
    context.document.getElementById('resume-file').files = [file];
    await context.funnel.sendResume();

    const { url, options } = requests.at(-1);
    assert.equal(url, '/api/materials/resume');
    assert.equal(options.body, file);
    assert.equal(options.headers['X-Lead-Id'], '919876543210');
    assert.equal(options.headers['X-Payment-Id'], 'pay_r');
    assert.equal(decodeURIComponent(options.headers['X-File-Name']), file.name);
    assert.match(elements.get('booking-status-title').textContent, /we have your resume/i);
    assert.match(elements.get('calendly-setup-note').textContent, /रिज्यूमे/);
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).materials.state, 'received');
});

test('after sending a resume the buyer can book a feedback call, without being redirected', async () => {
    const reply = {
        materials: { kind: 'resume', state: 'received', fileName: 'cv.pdf' },
        bookingUrl: 'https://calendly.com/x/y?utm_term=ref_r', prefill: booking.prefill,
    };
    const { context, elements, navigations, timers, storage } = await buyReview({ '/api/materials/resume': reply });
    assert.match(elements.get('booking-next-copy').textContent, /15-minute/);
    context.document.getElementById('resume-file').files = [{ name: 'cv.pdf', size: 1000 }];
    await context.funnel.sendResume();
    for (const callback of timers.values()) callback();

    const link = elements.get('calendly-direct-link');
    assert.equal(link.hidden, false);
    assert.equal(link.textContent, 'Book my feedback call');
    assert.equal(new URL(link.href).searchParams.get('utm_term'), 'ref_r');
    assert.match(elements.get('booking-next-copy').textContent, /15-minute feedback call/);
    assert.deepEqual(navigations, []);
    assert.equal(JSON.parse(storage.get('dyc.pendingBooking')).bookingUrl, reply.bookingUrl);
});

test('a missing or oversized resume is explained without uploading it', async () => {
    const { context, elements, requests } = await buyReview();
    const before = requests.length;
    for (const [files, message] of [[[], /choose your resume/i], [[{ name: 'a.pdf', size: 5 * 1024 * 1024 }], /4 MB/]]) {
        context.document.getElementById('resume-file').files = files;
        await context.funnel.sendResume();
        assert.match(elements.get('resume-upload-error').textContent, message);
        assert.equal(elements.get('resume-upload-error').hidden, false);
        assert.equal(elements.get('resume-upload-submit').disabled, false);
    }
    assert.equal(requests.length, before);
});

test('a social profile buyer sends links and sees which one needs fixing', async () => {
    const { context, elements, requests } = await buyReview();
    const links = { linkedin: 'linkedin.com/in/me', naukri: '', other: 'github.com/asha' };
    for (const [key, value] of Object.entries(links)) context.document.getElementById(`link-${key}`).value = value;
    context.funnel.materialsBooking = { ...context.funnel.materialsBooking, materials: { kind: 'links', state: 'waiting' } };
    let reply = { error: 'bad', fields: { linkedin: 'That link only opens for you.' } };
    context.fetch = async (url, options) => {
        requests.push({ url, options });
        return { ok: !reply.error, status: reply.error ? 400 : 200, json: async () => reply };
    };
    await context.funnel.sendLinks();
    assert.equal(requests.at(-1).url, '/api/materials/links');
    assert.deepEqual(JSON.parse(requests.at(-1).options.body), { leadId: '919876543210', paymentId: 'pay_r', links });
    assert.equal(elements.get('link-linkedin-error').textContent, 'That link only opens for you.');
    assert.equal(elements.get('link-other-error').textContent, '');

    reply = { materials: { kind: 'links', state: 'received', links: { linkedin: 'https://linkedin.com/in/asha' } } };
    await context.funnel.sendLinks();
    assert.equal(elements.get('link-linkedin-error').textContent, '');
    assert.match(elements.get('booking-status-title').textContent, /we have your profile links/i);
    assert.match(elements.get('calendly-setup-note').textContent, /linkedin\.com\/in\/asha/);
});

test('the homepage has labelled resume and profile link forms for paid reviews', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const section = html.match(/<section id="booking-success"[\s\S]*?<\/section>/)[0];
    const resume = section.match(/<form id="resume-upload"[\s\S]*?<\/form>/)?.[0] || '';
    const links = section.match(/<form id="profile-links"[\s\S]*?<\/form>/)?.[0] || '';
    assert.match(resume, /<label[^>]*for="resume-file"/);
    assert.match(resume, /id="resume-file"[^>]*accept="\.pdf,\.doc,\.docx/);
    for (const field of ['linkedin', 'naukri', 'other']) {
        assert.match(links, new RegExp(`<label[^>]*for="link-${field}"`));
        assert.match(links, new RegExp(`id="link-${field}"[^>]*aria-describedby="link-${field}-error"`));
        assert.match(links, new RegExp(`id="link-${field}-error"`));
    }
    for (const [form, id] of [[resume, 'resume-upload'], [links, 'profile-links']]) {
        assert.match(form, new RegExp(`id="${id}-submit"`));
        assert.match(form, new RegExp(`id="${id}-error"[^>]*role="alert"`));
        assert.match(form, /href="\/privacy/);
    }
    assert.doesNotMatch(html, /You pick a time slot right after payment/, 'Written reviews have no time slot');
});

test('the homepage free-call link appears only while the catalog offers a free call', async () => {
    assert.match(fs.readFileSync(path.join(root, 'index.html'), 'utf8'), /<div id="footerFreeCall" hidden><a href="\/free-call">/);
    const { context, elements } = browser(true);
    const plan = (id, price) => ({ id, name: id, price, period: '', description: 'd', features: ['f'], badge: '' });
    let plans = [plan('free-intro', 0), plan('diagnosis', 89)];
    context.fetch = async () => ({ ok: true, json: async () => ({ checkoutEnabled: true, announcement: '', plans }) });
    await vm.runInContext('loadCatalog()', context);
    assert.equal(elements.get('footerFreeCall').hidden, false);
    plans = [plan('diagnosis', 89)];
    await vm.runInContext('loadCatalog()', context);
    assert.equal(elements.get('footerFreeCall').hidden, true);
});

test('a book link from a free tool opens that plan after pricing loads and leaves a clean address', async () => {
    const { context } = browser(true);
    context.window.location = { search: '?book=resume&utm_source=x', pathname: '/', hash: '' };
    let address;
    context.window.history = { replaceState: (_state, _title, url) => { address = url; } };
    let release;
    context.catalogLoading = new Promise((resolve) => { release = resolve; });
    vm.runInContext('Catalog.loading = catalogLoading;', context);
    let opened;
    context.funnel.open = (plan, source) => { opened = [plan, source]; };
    const booking = context.funnel.bookFromLink();
    assert.equal(address, '/?utm_source=x');
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(opened, undefined);
    release();
    await booking;
    assert.deepEqual(opened, ['resume', 'free_tool']);
    assert.match(source, /this\.bookFromLink\(\);/);
});

test('closing a booking form opened from a link returns to that plan', async () => {
    const { context } = browser(true);
    preparePurchase(context);
    vm.runInContext('Catalog.loading = Promise.resolve();', context);
    context.window.location = { search: '?book=mock&from=blog', pathname: '/', hash: '' };
    context.window.history = { replaceState() {} };
    const calls = [];
    const button = (planId) => ({ dataset: { planId }, scrollIntoView: () => calls.push(`scroll:${planId}`), focus: () => calls.push(`focus:${planId}`) });
    context.document.querySelectorAll = () => [button('resume'), button('mock')];
    context.funnel.els.modal.hidden = true;

    await context.funnel.bookFromLink();
    assert.equal(context.funnel.els.modal.hidden, false);
    context.funnel.close();
    assert.deepEqual(calls, ['scroll:mock', 'focus:mock']);
});

test('the booking form says what the chosen plan includes, from the catalog', () => {
    const { context } = browser(true);
    preparePurchase(context);
    context.funnel.els.planDesc = { textContent: '' };
    vm.runInContext("PLANS.mock.description = 'A live practice interview';", context);
    context.funnel.open('mock', 'blog');
    assert.equal(context.funnel.els.planDesc.textContent, 'A live practice interview');
});

async function followBookLink(search) {
    const { context } = browser(true);
    context.window.location = { search, pathname: '/', hash: '' };
    let address;
    context.window.history = { replaceState: (_state, _title, url) => { address = url; } };
    let opened;
    context.funnel.open = (plan, location) => { opened = [plan, location]; };
    await context.funnel.bookFromLink();
    return { address, opened };
}

test('a book link records whether it came from an article or a service page', async () => {
    assert.deepEqual(await followBookLink('?book=mock&from=blog&utm_source=x'), { address: '/?utm_source=x', opened: ['mock', 'blog'] });
    assert.deepEqual((await followBookLink('?book=mock&from=service')).opened, ['mock', 'service']);
    assert.deepEqual((await followBookLink('?book=mock&from=<b>')).opened, ['mock', 'free_tool']);
});
