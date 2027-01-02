'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('CRM shows per-payment booking and independent delivery states with escaped operational errors', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    assert.equal(vm.runInContext('typeof bookingDetails', context), 'function');
    vm.runInContext(`payments = [{
        id: 'pay_old', leadId: 'lead', bookingSyncState: 'confirmed', bookedAt: new Date(),
        metaDelivery: { state: 'accepted' }, ga4Delivery: { state: 'ambiguous', reason: '<script>bad</script>' }
    }];`, context);
    const markup = vm.runInContext("bookingDetails({ id: 'lead' })", context);
    assert.match(markup, /Initial booking confirmed/);
    assert.match(markup, /Meta: accepted/);
    assert.match(markup, /GA4: ambiguous/);
    assert.doesNotMatch(markup, /<script>/);
    assert.match(markup, /&lt;script&gt;/);
});

test('CRM flags conversions held because a booking is not API-confirmed', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    vm.runInContext(`payments = [{
        id: 'pay_old', leadId: 'lead', bookingSyncState: 'pending',
        conversionError: 'unconfirmed_booking'
    }];`, context);
    const markup = vm.runInContext("bookingDetails({ id: 'lead' })", context);
    assert.match(markup, /Conversion review: unconfirmed_booking/);
});

test('CRM shows an escaped retry error alongside an unresolved booking review', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    vm.runInContext(`payments = [{
        id: 'pay_old', leadId: 'lead', bookingSyncState: 'review',
        bookingSyncError: 'ambiguous_match', bookingSyncRetryError: '<script>retry</script>'
    }];`, context);
    const markup = vm.runInContext("bookingDetails({ id: 'lead' })", context);
    assert.match(markup, /Booking sync: review \(ambiguous_match\)/);
    assert.match(markup, /Retry error: &lt;script&gt;retry&lt;\/script&gt;/);
    assert.doesNotMatch(markup, /<script>/);
});

test('CRM shows the latest inquiry safely and flag an unsent admin alert', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    const markup = vm.runInContext(`leadDetail({
        id: 'lead', name: 'Existing buyer', planName: 'Diagnosis Session', status: 'paid',
        contactInquiry: { name: 'Asha', email: 'asha@example.com', message: '<img src=x>' },
        history: [{ type: 'contact_email_failed', at: '2026-12-16T08:00:00Z' }]
    })`, context);
    assert.match(markup, /Their latest message/);
    assert.match(markup, /asha@example\.com/);
    assert.match(markup, /&lt;img src=x&gt;/);
    assert.doesNotMatch(markup, /<img src=x>/);
    assert.match(markup, /Contact alert not sent/);
    assert.match(markup, /Diagnosis Session/);
});

test('CRM WhatsApp follow-up for a contact-only lead refers to the inquiry, not payment', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    const text = vm.runInContext("waText({ name: 'Asha', contactInquiry: { name: 'Asha' } })", context);
    assert.match(text, /thanks for your message/i);
    assert.doesNotMatch(text, /payment|booking/i);
});

test('CRM timeline presents readable events in chronological order', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    const markup = vm.runInContext(`leadDetail({
        id: 'lead', name: 'Test', planName: 'Diagnosis Session',
        history: [
            { type: 'paid', at: '2026-11-03T08:24:26Z', amount: 89 },
            { type: 'form_submitted', at: '2026-11-03T08:22:05Z' },
            { type: 'checkout_opened', at: '2026-11-03T08:23:15Z' }
        ]
    })`, context);

    assert.match(markup, /Activity timeline/);
    assert.match(markup, /newest first/i);
    assert.ok(markup.indexOf('Payment received') < markup.indexOf('Checkout opened'));
    assert.ok(markup.indexOf('Checkout opened') < markup.indexOf('Lead form submitted'));
    assert.match(markup, /₹89/);
});

test('CRM timeline distinguishes events in the same minute with precise accessible timestamps', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    const markup = vm.runInContext(`timelineDetails({ history: [
        { type: 'checkout_opened', at: '2026-11-03T08:24:15Z' },
        { type: 'paid', at: '2026-11-03T08:24:26Z', amount: 89 }
    ] })`, context);

    assert.match(markup, /datetime="2026-11-03T08:24:26\.000Z"/);
    assert.match(markup, /datetime="2026-11-03T08:24:15\.000Z"/);
    assert.match(markup, /2026[^<]*:26/);
    assert.match(markup, /2026[^<]*:15/);
});

test('CRM timeline makes unknown event names readable and escapes their details', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    const markup = vm.runInContext(`timelineDetails({ history: [
        { type: 'manual_follow_up', at: '2026-11-03T08:24:15Z', reason: '<img src=x onerror=alert(1)>' }
    ] })`, context);

    assert.match(markup, /Manual follow up/);
    assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(markup, /<img/);
});

test('CRM timeline distinguishes an order amount from a received payment', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    const markup = vm.runInContext(`timelineDetails({ history: [
        { type: 'order_created', at: '2026-11-03T08:22:05Z', amount: 199 },
        { type: 'paid', at: '2026-11-03T08:24:26Z', amount: 89 }
    ] })`, context);

    assert.match(markup, /class="timeline-entry__amount">₹199/);
    assert.match(markup, /class="timeline-entry__amount timeline-entry__amount--paid">₹89/);
});

test('CRM timeline describes a reminder link click accurately', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);

    const markup = vm.runInContext(`timelineDetails({ history: [
        { type: 'reminder_clicked', at: '2026-11-03T08:24:15Z' }
    ] })`, context);
    assert.match(markup, /Reminder link clicked/);
    assert.doesNotMatch(markup, /reminder opened/i);
});

test('CRM timeline uses a singular count for one event', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);

    const markup = vm.runInContext(`timelineDetails({ history: [
        { type: 'form_submitted', at: '2026-11-03T08:24:15Z' }
    ] })`, context);
    assert.match(markup, /1 event · newest first/);
});

test('CRM timeline discloses when older events are not shown', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);

    const markup = vm.runInContext(`timelineDetails({ history: Array.from({ length: 14 }, (_, i) => ({
        type: 'event_' + i, at: new Date(Date.UTC(2026, 10, 3, 8, 24, i)).toISOString()
    })) })`, context);
    assert.match(markup, /12 of 14 events · newest first/);
    assert.equal((markup.match(/class="timeline-entry timeline-entry--/g) || []).length, 12);
    assert.doesNotMatch(markup, />Event 0</);
    assert.match(markup, />Event 13</);
});

function crmPage() {
    const elements = new Map();
    const make = (id) => ({
        id, value: '', checked: false, hidden: false, textContent: '', markup: '', writes: 0, details: [], attributes: {},
        classList: { toggle() {}, add() {}, remove() {} },
        addEventListener() {}, setAttribute(name, value) { this.attributes[name] = value; },
        contains: (el) => el?.inside === id,
        querySelector: () => null,
        querySelectorAll(selector) {
            return this.details.filter((detail) => !selector.includes('[open]') || detail.open);
        },
        get innerHTML() { return this.markup; },
        set innerHTML(markup) {
            this.markup = markup;
            this.writes += 1;
            this.details = [...markup.matchAll(/<details[^>]*data-section="([^"]+)"[^>]*>/g)].map(([, section]) => ({ dataset: { section }, open: false }));
        },
    });
    const document = {
        activeElement: null,
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, make(id));
            return elements.get(id);
        },
    };
    const context = loadCrm(document);
    return { context, document, el: document.getElementById, run: (code) => vm.runInContext(code, context) };
}

test('CRM keeps the open sections of a lead open across live updates, but not when another lead is chosen', () => {
    const { el, run } = crmPage();
    run(`leads = [
        { id: 'one', name: 'One', history: [{ type: 'form_submitted', at: '2026-11-03T08:24:15Z' }] },
        { id: 'two', name: 'Two', history: [{ type: 'paid', at: '2026-11-03T08:24:26Z' }] }
    ];
    payments = [{ id: 'p1', leadId: 'one' }, { id: 'p2', leadId: 'two' }];
    selectedId = 'one';
    render();`);
    const section = (name) => el('detail').details.find((detail) => detail.dataset.section === name);
    section('timeline').open = true;
    run('render()');
    assert.equal(section('timeline').open, true);
    assert.equal(section('booking').open, false);
    run("selectedId = 'two'; render()");
    assert.equal(section('timeline').open, false);
});

test('CRM does not redraw a note while it is being typed, and catches up afterwards', () => {
    const { document, el, run } = crmPage();
    run("leads = [{ id: 'one', name: 'One' }]; selectedId = 'one'; render();");
    const before = el('detail').writes;
    document.activeElement = { inside: 'detail', dataset: { field: 'notes' }, value: 'Half a sen' };
    run('render()');
    assert.equal(el('detail').writes, before, 'the text box keeps its text and cursor');
    document.activeElement = null;
    run('render()');
    assert.equal(el('detail').writes, before + 1);
});

test('CRM puts every lead in exactly one list: to do, in progress or finished', () => {
    const context = loadCrm();
    const groups = JSON.parse(vm.runInContext(`JSON.stringify((() => {
        const now = new Date('2026-11-17T10:00:00Z');
        const ago = (min) => new Date(now.getTime() - min * 60000);
        const leads = {
            fresh: { status: 'new', createdAt: ago(10) },
            old: { status: 'new', createdAt: ago(5000) },
            paid: { status: 'paid', contactAttempts: 2, createdAt: ago(600) },
            due: { status: 'new', crmStatus: 'interested', contactAttempts: 1, nextFollowUp: '2026-11-16' },
            planned: { status: 'new', crmStatus: 'interested', contactAttempts: 1, nextFollowUp: '2026-11-30' },
            undated: { status: 'new', crmStatus: 'contacted', contactAttempts: 1 },
            plannedFirst: { status: 'new', createdAt: ago(10), nextFollowUp: '2026-11-30' },
            booked: { status: 'booked', crmStatus: 'new' },
            bookedDue: { status: 'booked', nextFollowUp: '2026-11-17' },
            converted: { status: 'paid', crmStatus: 'converted' },
            lost: { status: 'new', crmStatus: 'not_interested', nextFollowUp: '2026-11-01' },
        };
        return Object.fromEntries(Object.entries(leads).map(([k, l]) => [k, groupOf(l, now) + ':' + viewOf(l, now)]));
    })())`, context));
    assert.deepEqual(groups, {
        fresh: 'fresh:todo', old: 'waiting:todo', paid: 'paid:todo', due: 'due:todo',
        planned: 'planned:progress', undated: 'undated:progress', plannedFirst: 'planned:progress',
        booked: 'booked:finished', bookedDue: 'due:todo', converted: 'converted:finished', lost: 'lost:finished',
    });
});

test('CRM tells the admin in one plain sentence what to do next', () => {
    const context = loadCrm();
    const next = (lead) => vm.runInContext(`nextStep(${JSON.stringify(lead)}, new Date('2026-11-17T10:00:00Z'))`, context);
    assert.match(next({ status: 'paid' }), /paid.*slot/i);
    assert.match(next({ status: 'payment_failed' }), /payment failed.*call/i);
    assert.match(next({ status: 'checkout_abandoned' }), /left.*payment/i);
    assert.match(next({ status: 'tool_lead', toolLead: { tools: ['resume-builder'] } }), /resume builder/i);
    assert.match(next({ status: 'new', contactInquiry: { message: 'Hi' } }), /message.*reply/i);
    assert.match(next({ status: 'new', planName: 'Mock Interview' }), /not paid.*call/i);
    assert.match(next({ status: 'new', contactAttempts: 1, nextFollowUp: '2026-11-15' }), /was due 15 Nov/i);
    assert.match(next({ status: 'new', contactAttempts: 1, nextFollowUp: '2026-11-17' }), /follow up today/i);
    assert.match(next({ status: 'new', contactAttempts: 1, nextFollowUp: '2026-11-30' }), /30 Nov/);
    assert.match(next({ status: 'new', contactAttempts: 1 }), /no follow-up date/i);
    assert.match(next({ status: 'booked' }), /booked/i);
});

test('CRM list groups the to-do leads under plain headings, escapes names and searches every list', () => {
    const { el, run } = crmPage();
    run(`leads = [
        { id: 'a', name: '<img src=x>', phone: '9800000001', status: 'new', createdAt: new Date(Date.now() - 5 * 60000) },
        { id: 'b', name: 'Paid Person', status: 'paid', planName: 'Resume Review', createdAt: new Date() },
        { id: 'c', name: 'Booked Person', status: 'booked', createdAt: new Date() },
    ]; render();`);
    const list = el('rows').innerHTML;
    assert.match(list, /Just came in/);
    assert.match(list, /Paid, needs a slot/);
    assert.match(list, /&lt;img src=x&gt;/);
    assert.doesNotMatch(list, /<img src=x>|Booked Person/);
    assert.match(el('views').innerHTML, /data-view="todo"[^>]*aria-pressed="true"[^>]*>To do <span[^>]*>2</);
    assert.match(el('views').innerHTML, /data-view="finished"[^>]*>Finished <span[^>]*>1</);

    el('search').value = 'booked per';
    run('render()');
    assert.match(el('rows').innerHTML, /Booked Person/, 'search is not limited to the open list');
});

test('CRM warns in plain words when a payment could not be matched to a booking', () => {
    const context = loadCrm();
    vm.runInContext("payments = [{ id: 'p', leadId: 'a', bookingSyncState: 'review', bookingSyncError: 'ambiguous_match' }, { id: 'q', leadId: 'b', bookingSyncState: 'confirmed' }];", context);
    assert.match(vm.runInContext("leadDetail({ id: 'a', name: 'A', status: 'paid' })", context), /Check this booking in Calendly/);
    assert.doesNotMatch(vm.runInContext("leadDetail({ id: 'b', name: 'B', status: 'booked' })", context), /Check this booking/);
});

test('CRM shows tool answers as readable labels instead of code, and still escapes them', () => {
    const context = loadCrm();
    const markup = vm.runInContext("readable({ hoursPerWeek: 10, resume: { fullName: '<b>Asha</b>', skills: ['Java', 'SQL'], projects: [{ name: 'App' }], empty: '' } })", context);
    assert.match(markup, /<dt>Hours per week<\/dt><dd>10<\/dd>/);
    assert.match(markup, /<dt>Full name<\/dt><dd>&lt;b&gt;Asha&lt;\/b&gt;<\/dd>/);
    assert.match(markup, /Java, SQL/);
    assert.doesNotMatch(markup, /[{}"]\s*[:,]|<b>|Empty/);
});

test('CRM reports do not count free-tool leads as people who reached payment', () => {
    const { el, run } = crmPage();
    run("renderKpis([{ status: 'tool_lead' }, { status: 'new' }, { status: 'checkout_started' }, { status: 'paid', totalPaid: 100 }])");
    assert.match(el('kpis').innerHTML, /Reached payment<\/span><strong>2</);
});

test('CRM timeline keeps a lead readable when history entries lack valid data', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);

    let markup;
    assert.doesNotThrow(() => {
        markup = vm.runInContext(`(() => {
            const lead = { id: 'one', history: [
                null,
                { type: 'paid', at: 'invalid timestamp', amount: 89 },
                { type: 'checkout_opened', at: '2026-11-03T08:24:15Z' }
            ] };
            renderKpis([lead]);
            return leadDetail(lead);
        })()`, context);
    });
    assert.match(markup, /Checkout opened/);
    assert.match(markup, /Payment received/);
    assert.match(markup, />Activity</);
    assert.equal((markup.match(/Time unavailable/g) || []).length, 2);
    assert.ok(markup.indexOf('Checkout opened') < markup.indexOf('Payment received'));
});

test('CRM timeline does not present legacy bookings as API-confirmed', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document: { getElementById: () => ({ addEventListener() {} }) } });
    vm.runInContext(source, context);
    vm.runInContext(`payments = [
        { id: 'legacy', leadId: 'lead', bookedAt: new Date(), bookingSyncState: 'review' },
        { id: 'verified', leadId: 'lead', bookingSyncState: 'confirmed' }
    ];`, context);

    const markup = vm.runInContext(`timelineDetails({ id: 'lead', history: [
        { type: 'booked', paymentId: 'legacy', at: '2026-11-03T08:24:15Z' },
        { type: 'booked', paymentId: 'verified', at: '2026-11-03T08:25:15Z' },
        { type: 'booked', paymentId: 'missing', at: '2026-11-03T08:26:15Z' }
    ] })`, context);
    const items = markup.match(/<li class="timeline-entry[\s\S]*?<\/li>/g);
    assert.match(items.find((item) => item.includes('Initial booking confirmed')) || '', /timeline-entry--success/);
    assert.match(items.find((item) => item.includes('Booking recorded (not API-verified)')) || '', /timeline-entry--default/);
    assert.match(items.find((item) => item.includes('Booking recorded (verification unavailable)')) || '', /timeline-entry--default/);
});

function loadCrm(document = { getElementById: () => ({ addEventListener() {} }) }) {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    const context = vm.createContext({ document });
    vm.runInContext(source, context);
    return context;
}

test('CRM priority sort puts fresh uncontacted leads and paid-unbooked buyers ahead of closed leads', () => {
    const context = loadCrm();
    const order = vm.runInContext(`(() => {
        const now = new Date('2026-11-17T10:00:00Z');
        const ago = (min) => new Date(now.getTime() - min * 60000);
        return sortLeads([
            { id: 'closed', status: 'new', crmStatus: 'not_interested', createdAt: ago(1) },
            { id: 'later', status: 'new', crmStatus: 'contacted', contactAttempts: 1, nextFollowUp: '2026-11-30', createdAt: ago(2) },
            { id: 'booked', status: 'booked', crmStatus: 'converted', createdAt: ago(3) },
            { id: 'paid', status: 'paid', crmStatus: 'new', contactAttempts: 1, createdAt: ago(600) },
            { id: 'fresh', status: 'new', crmStatus: 'new', createdAt: ago(10) },
        ], 'priority', now).map((l) => l.id).join(',');
    })()`, context);
    assert.equal(order, 'fresh,paid,later,closed,booked');
});

test('CRM first contact attempt records response time, marks the lead contacted, and schedules a retry after no answer', () => {
    const context = loadCrm();
    const update = JSON.parse(vm.runInContext(`JSON.stringify(contactUpdate(
        { crmStatus: 'new' }, 'no_answer', new Date('2026-11-17T10:00:00Z')))`, context));
    assert.deepEqual(update, {
        contactAttempts: 1,
        lastContactOutcome: 'no_answer',
        lastContactedAt: '2026-11-17T10:00:00.000Z',
        firstContactedAt: '2026-11-17T10:00:00.000Z',
        crmStatus: 'contacted',
        nextFollowUp: '2026-11-18',
        contactLog: [{ type: 'contact_attempt', outcome: 'no_answer', at: '2026-11-17T10:00:00.000Z' }],
    });
});

test('CRM repeat contact attempt preserves first response, progressed status, and a later follow-up', () => {
    const context = loadCrm();
    const update = JSON.parse(vm.runInContext(`JSON.stringify(contactUpdate({
        crmStatus: 'interested', contactAttempts: 2, firstContactedAt: '2026-11-15T09:00:00.000Z', nextFollowUp: '2026-11-20',
        contactLog: [{ type: 'contact_attempt', outcome: 'no_answer', at: '2026-11-15T09:00:00.000Z' }],
    }, 'connected', new Date('2026-11-17T10:00:00Z')))`, context));
    assert.equal(update.contactAttempts, 3);
    assert.equal('firstContactedAt' in update, false);
    assert.equal('crmStatus' in update, false);
    assert.equal('nextFollowUp' in update, false);
    assert.equal(update.contactLog.length, 2);
    assert.equal(update.contactLog[1].outcome, 'connected');
});

test('CRM flags an uncontacted lead with its waiting time and offers contact logging', () => {
    const context = loadCrm();
    const markup = vm.runInContext(`leadDetail({ id: 'lead', name: 'A', status: 'new', crmStatus: 'new',
        createdAt: new Date(Date.now() - 12 * 60000) })`, context);
    assert.match(markup, /class="speed speed--hot"[^>]*>Not contacted · waiting 12m</);
    for (const outcome of ['connected', 'no_answer', 'whatsapp']) assert.match(markup, new RegExp(`data-log="${outcome}"`));

    const contacted = vm.runInContext(`leadDetail({ id: 'lead', name: 'A', status: 'new', crmStatus: 'contacted',
        contactAttempts: 3, lastContactOutcome: 'no_answer', createdAt: new Date() })`, context);
    assert.match(contacted, /3 attempts · last: No answer/);
    assert.doesNotMatch(contacted, /Not contacted/);
});

test('CRM offers quick follow-up dates that roll over month boundaries', () => {
    const context = loadCrm();
    assert.equal(vm.runInContext(`addDays('2026-11-29', 3)`, context), '2026-12-02');
    const markup = vm.runInContext(`leadDetail({ id: 'lead', name: 'A', status: 'new' })`, context);
    for (const days of [1, 3, 7]) assert.match(markup, new RegExp(`data-followup="${days}"`));
});

test('CRM asks for a lost reason only when a lead is marked not interested', () => {
    const context = loadCrm();
    const lost = vm.runInContext(`leadDetail({ id: 'lead', name: 'A', status: 'new', crmStatus: 'not_interested', lostReason: 'price' })`, context);
    assert.match(lost, /<select data-field="lostReason"/);
    assert.match(lost, /<option value="price" selected>Price too high<\/option>/);

    const open = vm.runInContext(`leadDetail({ id: 'lead', name: 'A', status: 'new', crmStatus: 'interested' })`, context);
    assert.doesNotMatch(open, /data-field="lostReason"/);
});

test('CRM source report shows leads, buyers, conversion, and revenue per source and campaign', () => {
    const context = loadCrm();
    const report = JSON.parse(vm.runInContext(`JSON.stringify(sourceReport([
        { status: 'paid', totalPaid: 199, attribution: { utm_source: 'facebook', utm_campaign: 'resume' } },
        { status: 'new', attribution: { utm_source: 'facebook', utm_campaign: 'resume' } },
        { status: 'booked', totalPaid: 89, attribution: { utm_source: 'instagram', utm_campaign: 'content' } },
        { status: 'new' },
    ]))`, context));
    assert.deepEqual(report, [
        { source: 'facebook', campaign: 'resume', leads: 2, paid: 1, revenue: 199, rate: 50 },
        { source: 'instagram', campaign: 'content', leads: 1, paid: 1, revenue: 89, rate: 100 },
        { source: 'direct', campaign: '—', leads: 1, paid: 0, revenue: 0, rate: 0 },
    ]);
});

test('CRM source report table escapes attacker-controlled campaign names', () => {
    const context = loadCrm();
    const markup = vm.runInContext(`sourceReportMarkup([
        { status: 'paid', totalPaid: 199, attribution: { utm_source: 'facebook', utm_campaign: '<img src=x onerror=alert(1)>' } },
    ])`, context);
    assert.match(markup, /<td>facebook<\/td>/);
    assert.match(markup, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(markup, /<img/);
    assert.match(markup, /₹199/);
    assert.match(markup, /100%/);
});

test('CRM response stats count uncontacted open leads and median first response time', () => {
    const context = loadCrm();
    const stats = JSON.parse(vm.runInContext(`JSON.stringify(responseStats([
        { status: 'new', createdAt: '2025-01-01T10:00:00Z', firstContactedAt: '2025-01-01T10:04:00Z' },
        { status: 'new', createdAt: '2025-01-01T10:00:00Z', firstContactedAt: '2025-01-01T11:00:00Z' },
        { status: 'paid', createdAt: '2025-01-01T10:00:00Z', firstContactedAt: '2025-01-01T10:10:00Z' },
        { status: 'new', createdAt: '2025-01-01T10:00:00Z' },
        { status: 'new', crmStatus: 'not_interested', createdAt: '2025-01-01T10:00:00Z' },
    ]))`, context));
    assert.deepEqual(stats, { waiting: 1, medianMinutes: 10, within5: 1, responded: 3 });
});

test('CRM reports show leads waiting for first contact and median first response', () => {
    const kpis = {};
    const context = loadCrm({ getElementById: (id) => (id === 'kpis' ? kpis : { addEventListener() {} }) });
    vm.runInContext(`renderKpis([
        { status: 'new', createdAt: '2025-01-01T10:00:00Z', firstContactedAt: '2025-01-01T10:04:00Z', contactAttempts: 1 },
        { status: 'new', createdAt: '2025-01-01T10:00:00Z' },
    ])`, context);
    assert.match(kpis.innerHTML, /Not contacted yet<\/div><div class="kpi__value">1</);
    assert.match(kpis.innerHTML, /Typical time to first contact<\/div><div class="kpi__value">4m</);
    assert.match(kpis.innerHTML, /1 of 1 within 5 min/);
});

test('CRM timeline includes logged contact attempts alongside system history', () => {
    const context = loadCrm();
    const markup = vm.runInContext(`timelineDetails({
        id: 'lead',
        history: [{ type: 'lead_created', at: '2025-01-01T10:00:00Z' }],
        contactLog: [{ type: 'contact_attempt', outcome: 'no_answer', at: '2025-01-01T10:05:00Z' }],
    })`, context);
    assert.match(markup, /2 events/);
    assert.match(markup, /Contact attempt: No answer/);
});

test('CRM CSV export includes contact activity and lost reason', () => {
    const context = loadCrm();
    const csv = vm.runInContext(`toCsv([{ name: 'A', status: 'new', crmStatus: 'not_interested', lostReason: 'price',
        contactAttempts: 2, lastContactOutcome: 'no_answer', firstContactedAt: '2025-01-01T10:04:00.000Z', lastContactedAt: '2025-01-02T10:00:00.000Z' }])`, context);
    const [header, row] = csv.split('\n');
    assert.match(header, /"Contact attempts","First contacted","Last contacted","Last outcome","Lost reason"/);
    assert.match(row, /"2","2025-01-01T10:04:00.000Z","2025-01-02T10:00:00.000Z","No answer","Price too high"/);
});

test('CRM treats a free-tool lead as an open lead to contact, named by the tools used, with a message that refers to them', () => {
    const context = loadCrm();
    const lead = "{ id: 'l', name: 'Asha Nair', phone: '9876543210', email: 'a@b.co', status: 'tool_lead', crmStatus: 'new', createdAt: new Date(Date.now() - 5 * 60000), toolLead: { tools: ['resume-builder', 'placement-planner'], lastTool: 'placement-planner', count: 2 } }";
    assert.equal(vm.runInContext("FUNNEL_LABELS.tool_lead", context), 'Free tool lead');
    assert.equal(vm.runInContext("UNPAID.has('tool_lead')", context), true, 'an unpaid-stage filter must still list it');
    assert.ok(vm.runInContext(`priorityScore(${lead})`, context) >= 70, 'fresh and uncontacted ranks like any new lead');

    assert.equal(vm.runInContext(`toolNames(${lead})`, context), 'Resume builder, Placement planner');
    const text = vm.runInContext(`waText(${lead})`, context);
    assert.match(text, /free Resume builder and Placement planner/i);
    assert.doesNotMatch(text, /payment|booking|slot/i);

    const markup = vm.runInContext(`leadDetail(${lead})`, context);
    assert.match(markup, /Free tools: Resume builder, Placement planner/);
    assert.match(markup, /class="badge b-tool_lead">Free tool lead</);
    assert.match(vm.runInContext("toCsv([" + lead + "])", context), /"Free tools used"/);
    assert.doesNotMatch(vm.runInContext("leadDetail({ id: 'p', name: 'P', status: 'new', crmStatus: 'new', createdAt: new Date() })", context), /Free tools:/);
});

test('CRM shows what a student entered in a tool only on request, escaped, with the consent record and an erase option', () => {
    const context = loadCrm();
    const lead = "{ id: '919876543210', name: 'Asha', status: 'tool_lead', toolLead: { tools: ['resume-builder'], count: 1 } }";
    const before = vm.runInContext(`toolDataDetails(${lead})`, context);
    assert.match(before, /data-load-tool-data="919876543210"/);
    assert.match(before, /data-erase-tool="919876543210"/);
    assert.doesNotMatch(before, /<pre/, 'nothing is fetched or shown until the admin asks');
    assert.equal(vm.runInContext("toolDataDetails({ id: 'p', name: 'P', status: 'new' })", context), '', 'ordinary leads have no tool data section');

    vm.runInContext(`toolData['919876543210'] = [{
        id: 's1', tool: 'resume-builder', createdAt: new Date('2026-12-29T10:00:00Z'),
        consent: { version: '2026-12-29', text: 'I agree <b>x</b>', at: new Date('2026-12-29T10:00:00Z') },
        data: { action: 'docx', resume: { name: '<img src=x onerror=alert(1)>' } },
    }];`, context);
    const after = vm.runInContext(`toolDataDetails(${lead})`, context);
    assert.match(after, /Resume builder/);
    assert.match(after, /Consent notice 2026-12-29/);
    assert.match(after, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(after, /<img|<b>x/);
    assert.match(after, /data-erase-tool="919876543210"/);

    vm.runInContext("toolData['919876543210'] = 'error';", context);
    assert.match(vm.runInContext(`toolDataDetails(${lead})`, context), /Could not load/);
    vm.runInContext("toolData['919876543210'] = [];", context);
    assert.match(vm.runInContext(`toolDataDetails(${lead})`, context), /Nothing saved/);

    assert.match(vm.runInContext(`leadDetail(${lead})`, context), /data-load-tool-data="919876543210"/, 'the section is part of the lead details');
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    assert.match(html, /import \{[^}]*\bgetDocs\b[^}]*\bwhere\b[^}]*\} from 'https:\/\/www\.gstatic\.com\/firebasejs\/[^']*firebase-firestore\.js'/);
    assert.match(html, /where\('leadId', '==', id\)/);
    assert.match(html, /\/api\/admin\/leads\/\$\{encodeURIComponent\(id\)\}\/erase-tool-data/);
    assert.match(html, /Authorization: `Bearer \$\{await adminUser\.getIdToken\(\)\}`/);
    assert.match(html, /confirm\(`Erase everything/, 'erasing asks for confirmation first');
});

test('CRM opens the person from an email link, in the list they belong to, and then tidies the address', () => {
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    const source = html.match(/<script type="module">([\s\S]*?)<\/script>/)[1]
        .replace(/^\s*import .+;$/gm, '').replace(/\s*initFilters\(\);\s*boot\(\);\s*$/, '');
    assert.match(source, /linkedLead = linkedLeadFrom\(window\.location\.search\)/, 'boot reads ?lead= from the link');
    assert.match(source, /if \(linkedLead\) openLinkedLead\(\);\s*else render\(\);/, 'opened as soon as the leads load');
    const calls = { opened: '', url: '', toast: '' };
    const context = vm.createContext({
        calls, URLSearchParams,
        document: { getElementById: () => ({ addEventListener() {}, value: 'old search' }) },
        window: { location: { pathname: '/admin' }, history: { replaceState: (state, title, url) => { calls.url = url; } } },
    });
    vm.runInContext(source, context);
    assert.equal(vm.runInContext("linkedLeadFrom('?lead=919800000001')", context), '919800000001');
    assert.equal(vm.runInContext("linkedLeadFrom('?lead=%3Cscript%3E')", context), '', 'only a real lead id is used');
    assert.equal(vm.runInContext("linkedLeadFrom('')", context), '');

    vm.runInContext(`openLead = (id) => { calls.opened = id; }; toast = (m) => { calls.toast = m; }; render = () => {};
        leads = [{ id: '919800000001', name: 'Asha', status: 'booked', crmStatus: 'converted' }];
        view = 'todo'; linkedLead = '919800000001'; openLinkedLead();`, context);
    assert.equal(calls.opened, '919800000001');
    assert.equal(vm.runInContext('view', context), 'finished', 'shows the list the person is in');
    assert.equal(vm.runInContext('linkedLead', context), '', 'opened once, not on every live update');
    assert.equal(calls.url, '/admin', 'the address no longer carries the lead');

    vm.runInContext("calls.opened = ''; linkedLead = '919800000009'; openLinkedLead();", context);
    assert.equal(calls.opened, '');
    assert.match(calls.toast, /could not find/i);
});

test('CRM tells the admin where a free call lead stands and never treats it as a payment', () => {
    const context = loadCrm();
    const run = (code) => vm.runInContext(code, context);
    const waiting = "{ id: 'f', name: 'Asha', status: 'free_call', planName: 'Free Intro Call', price: 0, crmStatus: 'new', createdAt: new Date() }";
    const booked = "{ id: 'g', name: 'Ravi', status: 'free_booked', planName: 'Free Intro Call', price: 0, crmStatus: 'new', createdAt: new Date() }";
    assert.match(run(`stageBadge(${waiting})`), /Free call · no time yet/);
    assert.match(run(`nextStep(${waiting})`), /free call but have not picked a time/i);
    assert.doesNotMatch(run(`waText(${waiting})`), /payment/i);
    assert.match(run(`stageBadge(${booked})`), /Free call booked/);
    assert.equal(run(`groupOf(${booked})`), 'booked');
    assert.match(run(`nextStep(${booked})`), /free call is booked/i);
    assert.doesNotMatch(run(`waText(${booked})`), /payment/i);
    assert.equal(run(`UNPAID.has('free_call') && UNPAID.has('free_booked')`), true);
    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    for (const status of ['free_call', 'free_booked']) assert.match(html, new RegExp(`<option value="${status}">`));
});

test('CRM keeps a review on the to-do list after the buyer books their feedback call', () => {
    const context = loadCrm();
    const run = (code) => vm.runInContext(code, context);
    const lead = (crmStatus) => `{ id: 'r', name: 'Asha', status: 'booked', planName: 'Resume Review', lastPaymentId: 'pay_1',
        crmStatus: '${crmStatus}', createdAt: new Date(), materials: { pay_1: { kind: 'resume', state: 'received' } } }`;
    assert.equal(run(`groupOf(${lead('new')})`), 'review');
    assert.match(run(`nextStep(${lead('new')})`), /booked their feedback call/i);
    assert.match(run(`stageBadge(${lead('new')})`), /Feedback call booked · review to write/);
    assert.equal(run(`groupOf(${lead('converted')})`), 'booked', 'finished once the admin closes it');
});

test('CRM shows paid reviews waiting for a resume, then the resume and links, escaped and erasable', () => {
    const context = loadCrm();
    const run = (code) => vm.runInContext(code, context);
    const lead = (materials) => `{ id: '919876543210', name: 'Asha', status: 'paid', planName: 'Resume Review', lastPaymentId: 'pay_1',
        crmStatus: 'new', createdAt: new Date(), materials: ${JSON.stringify(materials)} }`;
    const waiting = lead({ pay_1: { kind: 'resume', state: 'waiting' } });
    assert.equal(run(`groupOf(${waiting})`), 'materials');
    assert.match(run(`nextStep(${waiting})`), /not sent their resume/i);
    assert.match(run(`stageBadge(${waiting})`), /Paid · waiting for resume/);
    assert.match(run(`waText(${waiting})`), /send (me )?your resume/i);
    assert.doesNotMatch(run(`waText(${waiting}) + nextStep(${waiting})`), /slot/i);

    const resume = lead({ pay_1: { kind: 'resume', state: 'received', fileName: '<b>cv</b>.pdf', uploadId: 'u' } });
    assert.equal(run(`groupOf(${resume})`), 'review');
    assert.match(run(`nextStep(${resume})`), /resume is here/i);
    assert.match(run(`stageBadge(${resume})`), /Paid · review to write/);
    const panel = run(`leadDetail(${resume})`);
    assert.match(panel, /data-download-resume="pay_1"/);
    assert.match(panel, /&lt;b&gt;cv&lt;\/b&gt;\.pdf/);
    assert.match(panel, /data-erase-materials="919876543210"/);
    assert.doesNotMatch(panel, /<b>cv/);

    const links = run(`leadDetail(${lead({ pay_1: { kind: 'links', state: 'received', links: { linkedin: 'https://www.linkedin.com/in/a"b', other: 'javascript:alert(1)' } } })})`);
    assert.match(links, /href="https:\/\/www\.linkedin\.com\/in\/a&quot;b" target="_blank" rel="noopener noreferrer"/);
    assert.doesNotMatch(links, /href="javascript:/);

    const erased = lead({ pay_1: { kind: 'resume', state: 'erased' } });
    assert.match(run(`leadDetail(${erased})`), /erased/i);
    assert.doesNotMatch(run(`leadDetail(${erased})`), /data-erase-materials|data-download-resume/);
    assert.equal(run("materialsDetails({ id: 'p', status: 'paid' })"), '');

    const html = fs.readFileSync(path.join(__dirname, '../../admin.html'), 'utf8');
    assert.match(html, /\/api\/admin\/materials\/\$\{encodeURIComponent\(paymentId\)\}\/file/);
    assert.match(html, /\/api\/admin\/leads\/\$\{encodeURIComponent\(id\)\}\/erase-materials/);
    assert.match(html, /confirm\(`Erase the resume and profile links/);
});
