/**
 * DebugYourCareer — main client script
 *
 * Lead-first funnel:
 *   1. Any `.book-cta[data-plan-id]` opens the lead modal (name, WhatsApp, email).
 *   2. Submit -> POST /api/lead: lead saved in Firestore, Razorpay order created.
 *      Browser fires Meta `Lead` + GA4 `generate_lead` using the same eventID as
 *      the server-side Conversions API event, so Meta deduplicates.
 *   3. Razorpay Standard Checkout opens prefilled with the same details
 *      (`InitiateCheckout` / `begin_checkout`).
 *   4. Success -> POST /api/verify (signature checked server-side). Only then do
 *      `Purchase` / `purchase` fire and Calendly opens in the same tab, prefilled.
 *   5. The server verifies initial bookings with Calendly before conversions.
 *
 * Every step is recorded on the lead so unpaid leads can be followed up in /admin.
 */

'use strict';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Initial display defaults; replaced by /api/catalog before a purchase can start. */
const PLANS = {
    diagnosis: { name: 'Diagnosis Session', price: 89 },
    resume: { name: 'Resume Review', price: 199 },
    social: { name: 'Social Profile Review', price: 199 },
    mock: { name: 'Mock Interview', price: 349 },
    'prep-pack': { name: 'Interview Prep Pack', price: 799 },
    placement: { name: 'Full Placement Prep', price: 1499 },
};

const CONFIG = {
    apiBase: '/api',
    currency: 'INR',
    brandName: 'DebugYourCareer',
    brandColor: '#6366f1',
    metaPixelId: '1145272234680051',
    measurementId: 'G-TQDPKWBBW0',
    whatsappNumber: '917827981994',
    storage: {
        lead: 'dyc.lead',
        booking: 'dyc.pendingBooking',
        confirmedBooking: 'dyc.confirmedBooking',
        attribution: 'dyc.attribution',
    },
    attributionTtlMs: 30 * 24 * 60 * 60 * 1000,
    sentMaterialsTtlMs: 14 * 24 * 60 * 60 * 1000,
    scriptWaitRetries: 50,
    scriptWaitDelayMs: 200,
    razorpayScript: 'https://checkout.razorpay.com/v1/checkout.js',
};

const ATTRIBUTION_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'];
const DEFAULT_BUTTON_LABELS = { plan: 'Book now', payment: 'Continue' };
const Catalog = { ready: false, checkoutEnabled: false, buttonLabels: { ...DEFAULT_BUTTON_LABELS } };

function escapeCatalogText(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function planCards(plans, enabled, buttonLabel = DEFAULT_BUTTON_LABELS.plan) {
    return plans.map((plan, i) => `
        <div class="plan-card plan-card--managed">
            <div class="plan-stub">
                <div class="plan-stub__top" aria-hidden="true"><span>No. ${String(i + 1).padStart(2, '0')}</span><i class="plan-bars"></i></div>
                ${plan.badge ? `<div class="plan-tag">${escapeCatalogText(plan.badge)}</div>` : ''}
                <h3>${escapeCatalogText(plan.name)}</h3>
                <div class="plan-price"><span class="plan-currency">₹</span><span class="plan-amount">${Number(plan.price).toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>
                    <span class="plan-period">${escapeCatalogText(plan.period)}</span></div>
                <p class="plan-desc">${escapeCatalogText(plan.description)}</p>
            </div>
            <div class="plan-body">
                <ul class="plan-features">${plan.features.map((feature) => `<li><i class="fas fa-check" aria-hidden="true"></i> ${escapeCatalogText(feature)}</li>`).join('')}</ul>
                <div class="plan-cta"><button type="button" class="plan-btn plan-btn--secondary book-cta" data-plan-id="${escapeCatalogText(plan.id)}"
                    ${enabled ? '' : 'disabled'}>${escapeCatalogText(buttonLabel)}</button></div>
            </div>
        </div>`).join('');
}

async function loadCatalog() {
    const message = document.getElementById('catalogMessage');
    const grid = document.getElementById('plansGrid');
    const retry = document.getElementById('catalogRetry');
    try {
        const response = await fetch(`${CONFIG.apiBase}/catalog`, { cache: 'no-store' });
        if (!response.ok) throw new Error('Current plans could not be loaded.');
        const catalog = await response.json();
        if (!Array.isArray(catalog.plans) || typeof catalog.checkoutEnabled !== 'boolean') throw new Error('Invalid plan catalog.');
        for (const id of Object.keys(PLANS)) delete PLANS[id];
        // Free plans are booked on /free-call, never beside the paid plans.
        const plans = catalog.plans.filter((plan) => plan.price > 0);
        const freeCall = document.getElementById('footerFreeCall');
        if (freeCall) freeCall.hidden = !catalog.plans.some((plan) => plan.price === 0);
        for (const plan of plans) {
            Object.defineProperty(PLANS, plan.id, { value: plan, configurable: true, enumerable: true, writable: true });
        }
        Catalog.ready = true;
        Catalog.checkoutEnabled = catalog.checkoutEnabled;
        Catalog.buttonLabels = { ...DEFAULT_BUTTON_LABELS, ...catalog.buttonLabels };
        grid.innerHTML = planCards(plans, catalog.checkoutEnabled, Catalog.buttonLabels.plan);
        grid.hidden = false;
        const announcement = document.getElementById('catalogAnnouncement');
        announcement.textContent = catalog.announcement;
        announcement.hidden = !catalog.announcement;
        message.textContent = !catalog.checkoutEnabled ? 'New checkouts are paused. Please contact us for help.'
            : !plans.length ? 'No plans are available right now. Please contact us.' : '';
        retry.hidden = true;
        document.querySelectorAll('.book-cta').forEach((button) => {
            button.hidden = !Object.hasOwn(PLANS, button.dataset.planId);
            button.setAttribute('aria-disabled', String(!catalog.checkoutEnabled));
        });
    } catch (error) {
        console.error('Catalog load failed', error);
        Catalog.ready = false;
        Catalog.checkoutEnabled = false;
        grid.hidden = true;
        message.textContent = 'Current plans could not be loaded. Please retry or contact us before paying.';
        retry.hidden = false;
    }
}

// ---------------------------------------------------------------------------
// Bootstrap
// ---------------------------------------------------------------------------

document.addEventListener('DOMContentLoaded', () => {
    captureGoogleIds();
    captureAttribution();
    initSmoothScrollNav();
    initCtaTracking();
    initFaqTracking();
    initContactTracking();
    initContactForm();
    Catalog.loading = loadCatalog();
    LeadFunnel.init();
    document.getElementById('catalogRetry')?.addEventListener('click', loadCatalog);
});

// ---------------------------------------------------------------------------
// Storage helpers (never throw — private mode / quota)
// ---------------------------------------------------------------------------

function storeGet(key) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

function storeSet(key, value) {
    try {
        localStorage.setItem(key, JSON.stringify(value));
    } catch {
        // ignore
    }
}

function storeRemove(key) {
    try {
        localStorage.removeItem(key);
    } catch {
        // ignore
    }
}

function getCookie(name) {
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : '';
}

// ---------------------------------------------------------------------------
// Attribution — first touch kept for 30 days; a new ad click starts a new window
// ---------------------------------------------------------------------------

function readUrlAttribution() {
    const params = new URLSearchParams(window.location.search);
    const data = {};
    ATTRIBUTION_PARAMS.forEach((key) => {
        const v = params.get(key);
        if (v) data[key] = v.slice(0, 500);
    });
    return data;
}

function captureAttribution() {
    const fromUrl = readUrlAttribution();
    const stored = storeGet(CONFIG.storage.attribution);
    const fresh = stored && Date.now() - stored.savedAt < CONFIG.attributionTtlMs;

    if (!fresh || Object.keys(fromUrl).length) {
        storeSet(CONFIG.storage.attribution, {
            savedAt: Date.now(),
            data: {
                ...fromUrl,
                landing_page: window.location.href.slice(0, 500),
                referrer: document.referrer.slice(0, 500),
            },
        });
    }
}

function getAttribution() {
    const stored = storeGet(CONFIG.storage.attribution);
    const attribution = stored?.data || readUrlAttribution();
    let changed = false;
    for (const key of ['landing_page', 'referrer']) {
        if (typeof attribution[key] !== 'string' || !attribution[key]) continue;
        let url;
        try {
            url = new URL(attribution[key]);
        } catch {
            console.warn('Invalid saved attribution URL; omitting it');
            delete attribution[key];
            changed = true;
            continue;
        }
        if (url.searchParams.has('resume')) {
            url.searchParams.delete('resume');
            attribution[key] = url.href;
            changed = true;
        }
    }
    if (changed && stored?.data) storeSet(CONFIG.storage.attribution, stored);
    return attribution;
}

/** Meta browser ids, used by the Conversions API to match server events to the ad click. */
function getMetaIds(attribution) {
    let fbc = getCookie('_fbc');
    if (!fbc && attribution.fbclid) fbc = `fb.1.${Date.now()}.${attribution.fbclid}`;
    return { fbp: getCookie('_fbp'), fbc };
}

function leadSource(attribution) {
    if (attribution.utm_source) return attribution.utm_source;
    if (attribution.fbclid) return 'facebook';
    if (attribution.gclid) return 'google';
    return 'direct';
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

const googleIds = {};

function googleMetadata() {
    const consent = window.dycAnalyticsConsent || {};
    if (window[`ga-disable-${CONFIG.measurementId}`] || window.navigator?.globalPrivacyControl ||
        window.navigator?.doNotTrack === '1' || consent.analyticsStorage === 'DENIED') {
        return { analyticsStorage: 'DENIED', adUserData: 'DENIED', adPersonalization: 'DENIED' };
    }
    return { ...googleIds, ...consent };
}

function captureGoogleIds() {
    if (googleMetadata().analyticsStorage === 'DENIED' || typeof window.gtag !== 'function') return;
    const deadline = Date.now() + 5000;
    for (const [field, key] of [['client_id', 'clientId'], ['session_id', 'sessionId']]) {
        try {
            window.gtag('get', CONFIG.measurementId, field, (value) => {
                if (Date.now() <= deadline && value != null) googleIds[key] = String(value);
            });
        } catch {
            console.warn('Google identifier capture unavailable');
        }
    }
}

/** GA4 event. No-ops if gtag is blocked. */
function gaEvent(name, params = {}) {
    try {
        if (typeof window.gtag === 'function') window.gtag('event', name, params);
    } catch {
        // Never let analytics break the page.
    }
}

/** Meta Pixel standard event. `eventID` must equal the server CAPI event_id for dedup. */
function metaEvent(name, data = {}, eventID) {
    try {
        if (typeof window.fbq !== 'function') return;
        if (eventID) window.fbq('track', name, data, { eventID });
        else window.fbq('track', name, data);
    } catch {
        // Never let analytics break the page.
    }
}

/** Advanced matching for Pixel + GA4 user-provided data (the tags hash it). */
function setAnalyticsUser(leadId, prefill) {
    const [fn, ...rest] = (prefill.name || '').trim().toLowerCase().split(/\s+/);
    const phone = (prefill.contact || '').replace(/\D/g, '');
    try {
        if (typeof window.fbq === 'function') {
            const match = { em: (prefill.email || '').toLowerCase(), ph: phone, country: 'in', external_id: leadId };
            if (fn) match.fn = fn;
            if (rest.length) match.ln = rest.join(' ');
            window.fbq('init', CONFIG.metaPixelId, match);
        }
        if (typeof window.gtag === 'function') {
            window.gtag('set', 'user_data', { email: prefill.email, phone_number: `+${phone}` });
        }
    } catch {
        // ignore
    }
}

function planItem(plan) {
    return { item_id: plan.id, item_name: plan.name, price: plan.price, quantity: 1 };
}

// ---------------------------------------------------------------------------
// Navigation / CTA / FAQ / contact tracking
// ---------------------------------------------------------------------------

function initSmoothScrollNav() {
    document.querySelectorAll('a.nav-link, a.mobile-link, .cta-button.secondary').forEach((link) => {
        link.addEventListener('click', (e) => {
            const href = link.getAttribute('href');
            if (!href || !href.startsWith('#')) return;
            const target = document.querySelector(href);
            if (!target) return;
            e.preventDefault();
            const offset = target.getBoundingClientRect().top + window.pageYOffset - 80;
            if (window.DYCScroll) window.DYCScroll.scrollTo(offset);
            else window.scrollTo({ top: offset, behavior: 'smooth' });
        });
    });
}

function initCtaTracking() {
    document.querySelectorAll('a.nav-link, a.mobile-link, .cta-button.secondary').forEach((el) => {
        el.addEventListener('click', () => {
            gaEvent('cta_click', {
                label: el.textContent.trim(),
                location: el.closest('section, nav')?.id || 'unknown',
            });
        });
    });
}

function initFaqTracking() {
    document.querySelectorAll('.faq-question').forEach((question) => {
        question.addEventListener('click', () => {
            const label = question.querySelector('span')?.textContent.trim() || 'unknown';
            gaEvent('faq_open', { question: label });
        });
    });
}

function initContactTracking() {
    document.querySelectorAll('.contact-card a, a[href^="https://wa.me"]').forEach((link) => {
        link.addEventListener('click', () => {
            const href = link.getAttribute('href') || '';
            const channel = href.startsWith('mailto:') ? 'email' : href.includes('wa.me') ? 'whatsapp' : 'phone';
            gaEvent('contact_click', { channel });
            metaEvent('Contact', { content_name: channel });
        });
    });
}

function initContactForm() {
    const form = document.getElementById('contactForm');
    if (!form) return;
    const submit = form.querySelector('[type="submit"]');
    const status = form.querySelector('[role="status"]');
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (submit.disabled) return;
        const values = Object.fromEntries(new FormData(form));
        if (!normalizePhone(values.phone)) {
            status.textContent = 'Enter a valid 10-digit Indian mobile number.';
            form.elements.phone.focus();
            return;
        }
        submit.disabled = true;
        delete form.dataset.sent;
        status.textContent = 'Sending your message…';
        try {
            const result = await api('/contact', { ...values, consent: true, attribution: getAttribution() });
            if (result.received !== true) throw new Error('We could not confirm your message. Please try again.');
            form.reset();
            form.dataset.sent = 'true';
            status.textContent = 'Message received. We’ll be in touch soon.';
        } catch (error) {
            status.textContent = error.status && error.status < 500 ? error.message
                : 'We could not confirm your message. Please try again or use the contact links below.';
        } finally {
            submit.disabled = false;
        }
    });
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

async function api(path, body) {
    const res = await fetch(`${CONFIG.apiBase}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
    });
    return readReply(res);
}

async function readReply(res) {
    let json = {};
    try {
        json = await res.json();
    } catch {
        // non-JSON error page
    }
    if (!res.ok) {
        const err = new Error(json.error || 'Something went wrong. Please try again.');
        err.fields = json.fields;
        err.status = res.status;
        throw err;
    }
    return json;
}

/** Fire-and-forget funnel tracking; never blocks the user. */
function apiQuiet(path, body) {
    api(path, body).catch(() => {});
}

function waitFor(check, retries = CONFIG.scriptWaitRetries) {
    return new Promise((resolve, reject) => {
        const tick = (n) => {
            if (check()) return resolve();
            if (n <= 0) return reject(new Error('Script did not load'));
            setTimeout(() => tick(n - 1), CONFIG.scriptWaitDelayMs);
        };
        tick(retries);
    });
}

/**
 * Razorpay Checkout is ~500 KB once it pulls its chunks, so it is fetched only when
 * someone starts booking rather than on every page view.
 */
function loadRazorpay() {
    if (typeof window.Razorpay === 'function' || loadRazorpay.pending) return;
    const script = document.createElement('script');
    script.src = CONFIG.razorpayScript;
    script.async = true;
    script.onerror = () => {
        loadRazorpay.pending = false;
        script.remove();
    };
    loadRazorpay.pending = true;
    document.head.appendChild(script);
}

// ---------------------------------------------------------------------------
// Validation (mirrors functions/lib/validate.js)
// ---------------------------------------------------------------------------

function normalizePhone(raw) {
    let digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    return /^[6-9]\d{9}$/.test(digits) ? digits : '';
}

function validateLeadForm(values) {
    const errors = {};
    if (values.name.trim().length < 2) errors.name = 'Please enter your name';
    if (!normalizePhone(values.phone)) errors.phone = 'Enter a valid 10-digit mobile number';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email.trim())) errors.email = 'Enter a valid email address';
    return errors;
}

// ---------------------------------------------------------------------------
// Lead funnel: modal -> lead -> Razorpay -> verify -> Calendly
// ---------------------------------------------------------------------------

const LeadFunnel = {
    els: null,
    planId: 'diagnosis',
    lead: null, // response of /api/lead
    lastFocus: null,
    paying: false,
    verifying: false,
    bookingViewVersion: 0,
    bookingViewDismissed: false,
    bookingViewPaymentId: null,

    init() {
        const modal = document.getElementById('leadModal');
        const form = document.getElementById('leadForm');
        if (!modal || !form) return;

        this.els = {
            modal,
            dialog: modal.querySelector('[role="dialog"]'),
            form,
            planName: document.getElementById('leadPlanName'),
            planDesc: document.getElementById('leadPlanDesc'),
            planPrice: document.getElementById('leadPlanPrice'),
            formError: document.getElementById('leadFormError'),
            submit: document.getElementById('leadSubmit'),
            retry: document.getElementById('leadRetry'),
            retryMessage: document.getElementById('leadRetryMessage'),
            edit: document.getElementById('leadEdit'),
            whatsapp: document.getElementById('leadWhatsappHelp'),
            views: modal.querySelectorAll('[data-view]'),
        };

        document.addEventListener('click', (event) => {
            const button = event.target.closest('.book-cta');
            if (!button) return;
            event.preventDefault();
            const location = button.closest('section')?.id || (button.closest('#stickyCTA') ? 'sticky' : 'unknown');
            this.open(button.dataset.planId, location);
        });

        modal.querySelectorAll('[data-close-modal]').forEach((el) => el.addEventListener('click', () => this.close()));
        document.addEventListener('keydown', (e) => {
            if (modal.hidden || this.paying) return;
            if (e.key === 'Escape' && !this.verifying) this.close();
            if (e.key !== 'Tab') return;

            const stops = [...modal.querySelectorAll('button, input, select, a[href]')]
                .filter((el) => el.tabIndex >= 0 && !el.disabled && el.getClientRects().length);
            const edge = e.shiftKey ? stops[0] : stops.at(-1);
            const active = document.activeElement;
            if (active === edge || !modal.contains(active) || (active === this.els.dialog && e.shiftKey)) {
                e.preventDefault();
                (e.shiftKey ? stops.at(-1) : stops[0])?.focus();
            }
        });

        form.addEventListener('submit', (e) => {
            e.preventDefault();
            this.submit();
        });
        form.querySelectorAll('input, select').forEach((input) => {
            input.addEventListener('input', () => this.setFieldError(input.name, ''));
        });

        this.els.retry?.addEventListener('click', () => this.openCheckout());
        this.els.edit?.addEventListener('click', () => this.showView('form'));

        for (const [id, send] of [['resume-upload', () => this.sendResume()], ['profile-links', () => this.sendLinks()]]) {
            document.getElementById(id)?.addEventListener('submit', (e) => {
                e.preventDefault();
                send();
            });
        }

        window.addEventListener('pagehide', () => {
            this.bookingPageHidden = true;
            clearTimeout(this.bookingRedirectTimer);
            clearTimeout(this.bookingPollTimer);
        });
        window.addEventListener('pageshow', (event) => {
            this.bookingPageHidden = false;
            if (event.persisted) {
                clearTimeout(this.bookingRedirectTimer);
                this.resumePendingBooking();
            }
        });
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                clearTimeout(this.bookingPollTimer);
                return;
            }
            return this.resumePendingBooking({ background: true });
        });
        this.resumePendingBooking();
        this.resumeFromReminder();
        this.bookFromLink();
    },

    /** `/?book=<plan-id>&from=<source>`: open that plan's booking form once prices load. */
    async bookFromLink() {
        const params = new URLSearchParams(window.location.search);
        const planId = params.get('book');
        if (!planId) return;
        const from = params.get('from');
        params.delete('book');
        params.delete('from');
        const qs = params.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);
        await Catalog.loading;
        // Matched in JS: the query value never goes into a selector.
        const button = [...document.querySelectorAll('#plansGrid .book-cta')].find((b) => b.dataset.planId === planId);
        button?.scrollIntoView({ behavior: 'instant', block: 'center', inline: 'center' });
        this.open(planId, ['blog', 'service'].includes(from) ? from : 'free_tool');
        if (button) this.lastFocus = button;
    },

    /** `?resume=<token>` from the payment-reminder email: reopen the form prefilled. */
    async resumeFromReminder() {
        const params = new URLSearchParams(window.location.search);
        let token = params.get('resume');
        if (typeof dycResumeToken !== 'undefined') {
            token = dycResumeToken || token;
            dycResumeToken = null;
        }
        if (!token) return;
        params.delete('resume');
        const qs = params.toString();
        window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`);

        try {
            const res = await api('/resume', { token });
            gaEvent('reminder_click', { plan_id: res.planId, already_paid: res.paid });
            if (res.paid) return;
            await Catalog.loading;
            storeSet(CONFIG.storage.lead, { leadId: `91${res.values.phone}`, values: res.values });
            this.els.form.reset();
            this.open(res.planId, 'reminder_email');
        } catch {
            // Expired or invalid link: just show the page.
        }
    },

    // ----- modal --------------------------------------------------------------

    open(planId, location) {
        if (!Catalog.ready || !Catalog.checkoutEnabled || !Object.hasOwn(PLANS, planId)) {
            const message = document.getElementById('catalogMessage');
            message.textContent = !Catalog.ready ? 'Please load current pricing before booking.'
                : !Catalog.checkoutEnabled ? 'New checkouts are paused. Please contact us.'
                    : 'This plan is no longer available. Please choose another plan.';
            message.scrollIntoView({ behavior: 'smooth', block: 'center' });
            return;
        }
        // Switching plans needs a new order; keep the saved details though.
        if (this.lead && this.lead.plan?.id !== planId) this.lead = null;
        this.planId = planId;
        const plan = { id: this.planId, ...PLANS[this.planId] };
        this.expectedPrice = plan.price;

        this.els.planName.textContent = plan.name;
        this.els.planPrice.textContent = `₹${plan.price}`;
        if (this.els.planDesc) this.els.planDesc.textContent = plan.description || '';
        this.setSubmitting(false);
        this.prefillForm();
        this.setFormError('');
        this.showView('form');
        loadRazorpay();

        this.hideBooking();

        this.lastFocus = document.activeElement;
        this.els.modal.hidden = false;
        this.els.modal.setAttribute('aria-hidden', 'false');
        document.body.classList.add('lead-modal-open');

        this.els.dialog.focus({ preventScroll: true });

        // Interest signal only — deliberately NOT a Meta conversion.
        gaEvent('select_item', { item_list_id: location, items: [planItem(plan)] });
        gaEvent('lead_form_open', { plan_id: plan.id, location });
    },

    close() {
        this.els.modal.hidden = true;
        this.els.modal.setAttribute('aria-hidden', 'true');
        document.body.classList.remove('lead-modal-open');
        this.lastFocus?.focus?.({ preventScroll: true });
    },

    showView(name) {
        this.els.views.forEach((v) => {
            v.hidden = v.dataset.view !== name;
        });
    },

    prefillForm() {
        const saved = storeGet(CONFIG.storage.lead);
        if (!saved?.values) return;
        const { form } = this.els;
        ['name', 'phone', 'email', 'currentStatus'].forEach((key) => {
            const field = form.elements[key];
            if (field && !field.value && saved.values[key]) field.value = saved.values[key];
        });
    },

    formValues() {
        const f = this.els.form.elements;
        return {
            name: f.name.value,
            phone: f.phone.value,
            email: f.email.value,
            currentStatus: f.currentStatus ? f.currentStatus.value : '',
            website: f.website ? f.website.value : '',
        };
    },

    setFieldError(name, message) {
        const field = this.els.form.elements[name];
        field?.closest?.('.lead-field')?.classList.toggle('is-invalid', Boolean(message));
        const slot = this.els.form.querySelector(`[data-error-for="${name}"]`);
        if (slot) slot.textContent = message || '';
    },

    setFormError(message) {
        this.els.formError.textContent = message;
        this.els.formError.hidden = !message;
    },

    setSubmitting(on) {
        this.els.submit.disabled = on;
        const label = this.els.submit.querySelector('.lead-form__submit-label');
        if (label) label.textContent = on ? 'Saving your details' : Catalog.buttonLabels.payment;
    },

    // ----- step 1: lead ---------------------------------------------------------

    async submit() {
        const values = this.formValues();
        const errors = validateLeadForm(values);
        ['name', 'phone', 'email'].forEach((k) => this.setFieldError(k, errors[k]));
        this.setFormError('');
        if (Object.keys(errors).length) {
            this.els.form.elements[Object.keys(errors)[0]].focus();
            gaEvent('lead_form_error', { fields: Object.keys(errors).join(',') });
            return;
        }

        const attribution = getAttribution();
        const phone = normalizePhone(values.phone);
        this.setSubmitting(true);
        try {
            const res = await api('/lead', {
                ...values,
                phone,
                planId: this.planId,
                expectedPrice: this.expectedPrice,
                consent: true,
                analytics: googleMetadata(),
                attribution: { ...attribution, ...readUrlAttribution() },
                ...getMetaIds(attribution),
            });

            this.lead = res;
            storeSet(CONFIG.storage.lead, {
                leadId: res.leadId,
                values: { name: values.name, phone, email: values.email, currentStatus: values.currentStatus },
            });
            setAnalyticsUser(res.leadId, res.prefill);

            // Count each person once: repeat submissions are not new leads.
            if (res.isNew) {
                metaEvent('Lead', {
                    value: res.plan.price,
                    currency: CONFIG.currency,
                    content_name: res.plan.name,
                    content_ids: [res.plan.id],
                }, res.leadEventId);
                gaEvent('generate_lead', {
                    value: res.plan.price,
                    currency: CONFIG.currency,
                    lead_source: leadSource(attribution),
                    plan_id: res.plan.id,
                });
            } else {
                gaEvent('lead_resubmitted', { plan_id: res.plan.id });
            }

            if (!res.order) {
                this.showRetry(
                    "Payment is temporarily unavailable. Your details are saved — we'll WhatsApp you shortly to confirm your slot.",
                    false,
                );
                gaEvent('checkout_unavailable', { plan_id: res.plan.id });
                return;
            }
            await this.openCheckout();
        } catch (err) {
            if (err.fields) Object.entries(err.fields).forEach(([k, msg]) => this.setFieldError(k, msg));
            this.setFormError(err.message || 'Could not save your details. Please try again.');
            gaEvent('lead_submit_failed', { status: err.status || 0 });
        } finally {
            this.setSubmitting(false);
        }
    },

    // ----- step 2: payment ------------------------------------------------------

    async openCheckout() {
        const { lead } = this;
        if (!lead?.order) {
            this.showView('form');
            return;
        }

        this.showView('processing');
        loadRazorpay();
        try {
            await waitFor(() => typeof window.Razorpay === 'function');
        } catch {
            this.showRetry('Could not load the payment window. Check your connection and try again.');
            return;
        }

        const { order, plan, prefill, leadId } = lead;
        const rzp = new window.Razorpay({
            key: order.keyId,
            order_id: order.id,
            amount: order.amount,
            currency: order.currency,
            name: CONFIG.brandName,
            description: plan.name,
            image: `${window.location.origin}/assets/dyc-logo-transparent.png`,
            prefill,
            notes: { leadId, planId: plan.id },
            theme: { color: CONFIG.brandColor },
            retry: { enabled: true },
            handler: (response) => this.verify(response),
            modal: {
                confirm_close: true,
                ondismiss: () => {
                    if (this.verifying) return;
                    apiQuiet('/checkout-event', { leadId, orderId: order.id, type: 'checkout_closed' });
                    gaEvent('checkout_abandoned', { plan_id: plan.id, value: plan.price, currency: CONFIG.currency });
                    this.showRetry('No money was deducted. You can try again — UPI usually works best.');
                },
            },
        });

        rzp.on('payment.failed', (resp) => {
            const reason = resp?.error?.description || resp?.error?.reason || 'unknown';
            apiQuiet('/checkout-event', { leadId, orderId: order.id, type: 'payment_failed', reason: String(reason).slice(0, 200) });
            gaEvent('payment_failed', { plan_id: plan.id, reason: String(reason).slice(0, 100) });
        });

        this.paying = true;
        rzp.open();

        apiQuiet('/checkout-event', { leadId, orderId: order.id, type: 'checkout_opened' });
        metaEvent('InitiateCheckout', {
            value: plan.price,
            currency: CONFIG.currency,
            content_name: plan.name,
            content_ids: [plan.id],
            num_items: 1,
        }, `checkout_${order.id}`);
        gaEvent('begin_checkout', { value: plan.price, currency: CONFIG.currency, items: [planItem(plan)] });
    },

    showRetry(message, canRetry = true) {
        this.paying = false;
        if (this.els.retryMessage) this.els.retryMessage.textContent = message;
        if (this.els.retry) this.els.retry.hidden = !canRetry;
        if (this.els.whatsapp && this.lead?.prefill) {
            const text = `Hi, I'm ${this.lead.prefill.name}. I tried to book the ${this.lead.plan?.name || 'session'} on DebugYourCareer and need help with the payment.`;
            this.els.whatsapp.href = `https://wa.me/${CONFIG.whatsappNumber}?text=${encodeURIComponent(text)}`;
        }
        this.showView('retry');
    },

    // ----- step 3: verify -------------------------------------------------------

    async verify(response) {
        const { lead } = this;
        this.verifying = true;
        this.showView('verifying');
        try {
            const res = await api('/verify', {
                leadId: lead.leadId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
            });

            metaEvent('Purchase', {
                value: res.plan.price,
                currency: CONFIG.currency,
                content_name: res.plan.name,
                content_ids: [res.plan.id],
                content_type: 'product',
                num_items: 1,
            }, res.purchaseEventId);
            gaEvent('purchase', {
                transaction_id: res.paymentId,
                value: res.plan.price,
                currency: CONFIG.currency,
                items: [planItem(res.plan)],
            });

            const booking = {
                leadId: lead.leadId,
                paymentId: res.paymentId,
                plan: res.plan,
                bookingUrl: res.bookingUrl,
                prefill: res.prefill || lead.prefill,
                review: !!res.review,
                reviewReason: res.reviewReason || '',
                ...(res.materials ? { materials: res.materials } : {}),
                savedAt: Date.now(),
            };
            const pending = storeGet(CONFIG.storage.booking);
            if (res.booked) {
                this.rememberConfirmedBooking(booking);
            } else if (!res.review || !pending || pending.paymentId === booking.paymentId) {
                storeSet(CONFIG.storage.booking, booking);
            }
            this.lead = null;

            this.verifying = false;
            this.paying = false;
            this.close();
            this.bookingViewDismissed = false;
            if (res.materials && !res.booked) {
                this.showMaterials(booking);
                return;
            }
            this.showBooking(booking, {
                autoNavigate: !res.booked && !res.review, booked: !!res.booked,
                review: !!res.review, reviewReason: res.reviewReason,
            });
            if (res.reviewReason === 'ambiguous_match' && storeGet(CONFIG.storage.booking)?.paymentId === booking.paymentId) {
                this.scheduleBookingCheck();
            }
        } catch (err) {
            // The Razorpay webhook still marks the payment paid; give the user a human path.
            gaEvent('payment_verify_failed', { status: err.status || 0 });
            this.verifying = false;
            this.showRetry(
                "We received your payment but couldn't confirm it automatically. Please don't pay again — message us on WhatsApp and we'll book your slot right away.",
                false,
            );
        }
    },

    // ----- step 4: Calendly -----------------------------------------------------

    scheduleBookingCheck() {
        clearTimeout(this.bookingPollTimer);
        if (this.bookingPageHidden || document.hidden) return;
        this.bookingPollTimer = setTimeout(() => this.resumePendingBooking({ background: true }), 30_000);
    },

    rememberConfirmedBooking(booking) {
        const pending = storeGet(CONFIG.storage.booking);
        if (pending && pending.paymentId !== booking.paymentId) return;
        storeSet(CONFIG.storage.confirmedBooking, {
            leadId: booking.leadId, paymentId: booking.paymentId, plan: booking.plan,
        });
        if (storeGet(CONFIG.storage.confirmedBooking)?.paymentId !== booking.paymentId) {
            console.warn('Booking confirmation could not be saved in this browser; keeping any saved payment');
            return;
        }
        if (pending?.paymentId === booking.paymentId) storeRemove(CONFIG.storage.booking);
    },

    hideBooking() {
        this.bookingViewVersion++;
        this.bookingViewDismissed = true;
        this.bookingViewPaymentId = null;
        const section = document.getElementById('booking-success');
        if (section) section.hidden = true;
        document.body.classList.remove('payment-success-active');
        clearTimeout(this.bookingRedirectTimer);
        clearTimeout(this.bookingPollTimer);
    },

    showBooking(booking, { autoNavigate = false, booked = false, checking = false, review = false, reviewReason = '', background = false, trackView = !background } = {}) {
        this.bookingViewPaymentId = booking.paymentId;
        this.showMaterialsForm(null);
        const section = document.getElementById('booking-success');
        const planCopy = document.getElementById('booking-plan-copy');
        const directLink = document.getElementById('calendly-direct-link');
        const setupNote = document.getElementById('calendly-setup-note');
        let url = '';
        let invalidLink = false;
        if (!booked && !checking && !review) {
            try {
                url = buildCalendlyUrl(booking);
            } catch {
                invalidLink = true;
                console.warn('Paid booking link is invalid; contact support');
            }
        }
        const title = document.getElementById('booking-status-title');
        const label = document.getElementById('booking-status-label');
        const nextCopy = document.getElementById('booking-next-copy');
        if (nextCopy) nextCopy.textContent = booked || review ? 'Check your email for Calendly confirmation and joining details.'
            : checking ? 'Checking your booking status. Please wait a moment.'
            : autoNavigate ? 'Once you book, Calendly will email your confirmation.'
            : 'If you have booked, check your Calendly confirmation email for joining details.';
        if (title) title.textContent = booked ? 'Your booking is confirmed.'
            : review ? 'Your booking needs a quick review.'
            : checking || !autoNavigate ? 'Your payment is confirmed.' : "You're paid. Let's choose your time.";
        if (label) label.textContent = booked ? 'Booking confirmed' : 'Payment confirmed';

        if (planCopy) planCopy.textContent = `Your ${booking.plan.name} (₹${booking.plan.price}) payment is confirmed. You do not need to pay again.`;
        if (directLink) {
            directLink.href = url;
            directLink.hidden = booked || checking || review || invalidLink;
            directLink.textContent = autoNavigate ? 'Choose your slot' : 'Continue booking';
        }
        if (setupNote) {
            setupNote.textContent = invalidLink
                ? 'Your payment is confirmed, but the booking link is unavailable. Message us on WhatsApp. Do not pay again.'
                : review && reviewReason === 'ambiguous_match'
                ? 'We found multiple matching bookings for this payment. Do not book or pay again. Check your Calendly confirmations or message us on WhatsApp so we can review the intended meeting.'
                : review
                ? "We couldn't verify an earlier booking automatically. If you have not received a confirmation, message us on WhatsApp. Do not pay again."
                : checking
                ? 'Checking your booking status before showing the booking link.'
                : booked
                ? 'Check your email for Calendly confirmation and joining details. For changes, use the links in that email.'
                : autoNavigate
                ? 'Opening Calendly in this tab. If it does not open, choose your slot below.'
                : 'Already booked? Do not book again. This page checks Calendly automatically. Only continue below if you still need to choose a time.';
            setupNote.hidden = false;
        }

        if (section) section.hidden = false;
        document.body.classList.add('payment-success-active');
        if (section && !background) requestAnimationFrame(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        clearTimeout(this.bookingRedirectTimer);
        if (autoNavigate && !booked && !checking && !review && !invalidLink) {
            this.bookingRedirectTimer = setTimeout(() => window.location.assign(url), 500);
        }

        if (trackView) gaEvent('booking_view', { plan_id: booking.plan.id });
    },

    // ----- step 4 for written reviews: send the resume or profile links ----------

    /** Reveals the form for `kind`, or hides both when it is null. */
    showMaterialsForm(kind) {
        document.getElementById('resume-upload').hidden = kind !== 'resume';
        document.getElementById('profile-links').hidden = kind !== 'links';
    },

    showMaterials(booking, { scroll = true } = {}) {
        const { kind, state, fileName, links } = booking.materials;
        const text = (id, value) => { document.getElementById(id).textContent = value; };
        const received = state === 'received';
        const thing = kind === 'resume' ? 'resume' : 'profile links';
        this.bookingViewPaymentId = booking.paymentId;
        this.materialsBooking = booking;

        text('booking-status-label', received ? 'Received' : 'Payment confirmed');
        text('booking-status-title', received ? `We have your ${thing}.` : `You're paid. Now send your ${thing}.`);
        text('booking-plan-copy', `Your ${booking.plan.name} (₹${booking.plan.price}) payment is confirmed. You do not need to pay again.`);
        let url = '';
        if (received && booking.bookingUrl) {
            try {
                url = buildCalendlyUrl(booking);
            } catch {
                console.warn('Feedback call link is invalid; contact support');
            }
        }
        text('booking-next-copy', url ? 'Now book your 15-minute feedback call. Pick a time at least two days from now, so Jai can review it first.'
            : received ? 'Jai will review it, then message you on WhatsApp to set up your 15-minute feedback call.'
                : 'After you send it, you can book a 15-minute call with Jai to go through the feedback.');
        text('resume-upload-submit', received ? 'Replace my resume' : 'Send my resume');
        text('profile-links-submit', received ? 'Update my links' : 'Send my links');
        for (const id of ['resume-upload-submit', 'profile-links-submit']) {
            document.getElementById(id).className = `plan-btn plan-btn--${received ? 'secondary' : 'primary'} lead-form__submit`;
        }

        const note = document.getElementById('calendly-setup-note');
        const sent = fileName || Object.values(links || {}).join(', ');
        note.textContent = received && sent ? `Received: ${sent}` : '';
        note.hidden = !note.textContent;
        const callLink = document.getElementById('calendly-direct-link');
        callLink.href = url;
        callLink.hidden = !url;
        callLink.textContent = 'Book my feedback call';
        this.showMaterialsForm(state === 'erased' ? null : kind);

        const section = document.getElementById('booking-success');
        section.hidden = false;
        document.body.classList.add('payment-success-active');
        if (scroll) requestAnimationFrame(() => section.scrollIntoView({ behavior: 'smooth', block: 'start' }));
        gaEvent('materials_view', { plan_id: booking.plan.id, state });
    },

    async sendMaterials(prefix, send) {
        const pending = storeGet(CONFIG.storage.booking);
        const booking = this.materialsBooking || pending;
        const button = document.getElementById(`${prefix}-submit`);
        const error = document.getElementById(`${prefix}-error`);
        const label = button.textContent;
        error.hidden = true;
        button.disabled = true;
        button.textContent = 'Sending…';
        try {
            const { materials, bookingUrl, prefill, booked } = await send(booking);
            const sent = { ...booking, materials, bookingUrl, prefill: prefill || booking.prefill, savedAt: Date.now() };
            // Another purchase may have been saved from a different tab.
            if (!pending || pending.paymentId === sent.paymentId) storeSet(CONFIG.storage.booking, sent);
            if (booked) {
                this.showBooking(sent, { booked: true });
                this.rememberConfirmedBooking(sent);
            } else {
                this.showMaterials(sent);
            }
            gaEvent('materials_sent', { plan_id: sent.plan.id, kind: materials.kind });
        } catch (err) {
            button.textContent = label;
            error.textContent = err.status ? err.message
                : 'Could not send it. Check your connection and try again, or send it to us on WhatsApp.';
            error.hidden = false;
            gaEvent('materials_failed', { status: err.status || 0 });
        } finally {
            button.disabled = false;
        }
    },

    sendResume() {
        return this.sendMaterials('resume-upload', async ({ leadId, paymentId }) => {
            const [file] = document.getElementById('resume-file').files;
            if (!file) throw Object.assign(new Error('Please choose your resume file.'), { status: 400 });
            if (file.size > 4 * 1024 * 1024) throw Object.assign(new Error('This file is larger than 4 MB. Please send a smaller PDF.'), { status: 400 });
            return readReply(await fetch(`${CONFIG.apiBase}/materials/resume`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/octet-stream',
                    'X-Lead-Id': leadId, 'X-Payment-Id': paymentId, 'X-File-Name': encodeURIComponent(file.name),
                },
                body: file,
            }));
        });
    },

    sendLinks() {
        const fields = ['linkedin', 'naukri', 'other'];
        const showErrors = (errors) => fields.forEach((key) => {
            document.getElementById(`link-${key}-error`).textContent = errors[key] || '';
        });
        showErrors({});
        return this.sendMaterials('profile-links', async ({ leadId, paymentId }) => {
            const links = Object.fromEntries(fields.map((key) => [key, document.getElementById(`link-${key}`).value]));
            try {
                return await api('/materials/links', { leadId, paymentId, links });
            } catch (err) {
                if (err.fields) {
                    showErrors(err.fields);
                    err.message = 'Please fix the link marked above.';
                }
                throw err;
            }
        });
    },

    async resumePendingBooking({ background = false } = {}) {
        clearTimeout(this.bookingPollTimer);
        if (this.bookingViewDismissed || this.bookingPageHidden) return;
        const pending = storeGet(CONFIG.storage.booking);
        if (pending?.leadId && pending?.paymentId) {
            if (this.bookingViewPaymentId && this.bookingViewPaymentId !== pending.paymentId) return;
            // A review was already shown; the server keeps the payment, so do not keep reopening it on every visit.
            if (pending.review && (!background || document.getElementById('booking-success')?.hidden !== false)) {
                this.hideBooking();
                storeRemove(CONFIG.storage.booking);
                return;
            }
        }
        if (document.hidden) return;
        if (!pending?.leadId || !pending?.paymentId) {
            const confirmed = storeGet(CONFIG.storage.confirmedBooking);
            if (confirmed?.paymentId && confirmed?.plan && (!this.bookingViewPaymentId || this.bookingViewPaymentId === confirmed.paymentId)) {
                this.showBooking(confirmed, { booked: true, background });
            }
            return;
        }
        if (pending.materials) {
            // A phone's file picker hides the tab; redrawing then would lose the chosen file.
            if (background && this.bookingViewPaymentId === pending.paymentId) return;
            if (pending.materials.state !== 'waiting' && Date.now() - pending.savedAt > CONFIG.sentMaterialsTtlMs) {
                storeRemove(CONFIG.storage.booking);
                return;
            }
        }
        if (this.bookingCheckPaymentId === pending.paymentId) return;
        this.bookingCheckPaymentId = pending.paymentId;
        const viewVersion = this.bookingViewVersion;
        if (!background && !pending.materials) this.showBooking(pending, { checking: true });
        try {
            const res = await api('/booking-link', { leadId: pending.leadId, paymentId: pending.paymentId });
            if (viewVersion !== this.bookingViewVersion || storeGet(CONFIG.storage.booking)?.paymentId !== pending.paymentId) return;
            if (res.materials && !res.booked && !res.review) {
                const booking = {
                    ...pending, plan: res.plan || pending.plan, materials: res.materials,
                    bookingUrl: res.bookingUrl, prefill: res.prefill || pending.prefill,
                };
                storeSet(CONFIG.storage.booking, booking);
                this.showMaterials(booking, { scroll: !background });
                return;
            }
            if (res.booked) {
                this.showBooking(pending, { booked: true, background, trackView: false });
                this.rememberConfirmedBooking(pending);
                return;
            }
            if (res.review) {
                storeSet(CONFIG.storage.booking, { ...pending, review: true, reviewReason: res.reviewReason });
                this.showBooking(pending, { review: true, reviewReason: res.reviewReason, background, trackView: false });
                if (res.reviewReason !== 'ambiguous_match') return;
            } else {
                const booking = {
                    ...pending, bookingUrl: res.bookingUrl, plan: res.plan || pending.plan,
                    prefill: res.prefill || pending.prefill, review: false, reviewReason: '',
                };
                storeSet(CONFIG.storage.booking, booking);
                this.showBooking(booking, { background, trackView: false });
            }
        } catch (err) {
            if (viewVersion !== this.bookingViewVersion || storeGet(CONFIG.storage.booking)?.paymentId !== pending.paymentId) return;
            if (pending.materials) {
                this.showMaterials(pending, { scroll: !background });
                return;
            }
            this.showBooking(pending, { review: !!pending.review, reviewReason: pending.reviewReason, background, trackView: false });
            const note = document.getElementById('calendly-setup-note');
            if (note) note.textContent = pending.review
                ? 'Your payment is retained, but we could not recheck your booking review. Do not book or pay again. Message us on WhatsApp if you need help.'
                : 'Your saved payment is retained, but we could not recheck booking status. Try again later or message us on WhatsApp. Do not pay again.';
        } finally {
            if (this.bookingCheckPaymentId === pending.paymentId) this.bookingCheckPaymentId = null;
        }
        this.scheduleBookingCheck();
    },

};

// ---------------------------------------------------------------------------
// Calendly helpers
// ---------------------------------------------------------------------------

/**
 * a1 = first custom question on the Calendly event (set it to "WhatsApp number").
 * a2 = second custom question (optional, "Plan").
 */
function calendlyPrefill(prefill, plan) {
    return {
        name: prefill?.name || '',
        email: prefill?.email || '',
        customAnswers: { a1: prefill?.contact || '', a2: plan?.name || '' },
    };
}

/** Preserve the server's correlation reference while prefilling Calendly. */
function buildCalendlyUrl(booking) {
    const url = new URL(booking.bookingUrl);
    if (url.origin !== 'https://calendly.com' || url.username || url.password) throw new Error('Invalid booking destination');
    const p = calendlyPrefill(booking.prefill, booking.plan);
    if (p.name) url.searchParams.set('name', p.name);
    if (p.email) url.searchParams.set('email', p.email);
    if (p.customAnswers.a1) url.searchParams.set('a1', p.customAnswers.a1);
    if (p.customAnswers.a2) url.searchParams.set('a2', p.customAnswers.a2);
    return url.toString();
}
