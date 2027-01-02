'use strict';

(() => {
    const $ = (id) => document.getElementById(id);
    const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid'];
    const ATTRIBUTION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
    let plan = null;

    function getAttribution() {
        let stored = null;
        try {
            stored = JSON.parse(localStorage.getItem('dyc.attribution'));
        } catch (error) {
            console.warn('Could not read saved attribution', error);
        }
        const fresh = stored && Date.now() - stored.savedAt < ATTRIBUTION_TTL_MS ? stored.data : {};
        const params = new URLSearchParams(location.search);
        const current = Object.fromEntries(UTM_KEYS.filter((key) => params.get(key)).map((key) => [key, params.get(key)]));
        return { landing_page: location.origin + location.pathname, ...fresh, ...current };
    }

    const cookie = (name) => document.cookie.split('; ').find((c) => c.startsWith(`${name}=`))?.slice(name.length + 1) || '';

    async function request(path, body) {
        const res = await fetch(`/api${path}`, body && {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
        const reply = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(reply.error), { status: res.status, fields: reply.fields });
        return reply;
    }

    function calendlyUrl({ bookingUrl, prefill, plan: booked }) {
        const url = new URL(bookingUrl);
        if (url.origin !== 'https://calendly.com') throw new Error('Invalid booking destination');
        const details = { name: prefill.name, email: prefill.email, a1: prefill.contact, a2: booked.name };
        for (const [key, value] of Object.entries(details)) if (value) url.searchParams.set(key, value);
        return url.toString();
    }

    async function load() {
        try {
            const catalog = await request('/catalog');
            plan = catalog.checkoutEnabled ? catalog.plans.find((p) => p.price === 0) : null;
        } catch (error) {
            console.error('Could not load the free call', error);
        }
        $('free-call-loading').hidden = true;
        if (!plan) {
            $('free-call-closed').hidden = false;
            return;
        }
        $('free-call-features').replaceChildren(...plan.features.map((feature) => {
            const item = document.createElement('li');
            item.textContent = feature;
            return item;
        }));
        $('free-call-form').hidden = false;
    }

    async function submit() {
        const form = $('free-call-form').elements;
        const values = Object.fromEntries(
            ['name', 'phone', 'email', 'currentStatus', 'website'].map((key) => [key, form[key].value.trim()]),
        );
        const attribution = getAttribution();
        const booking = await request('/lead', {
            ...values, planId: plan.id, expectedPrice: 0, consent: true, attribution,
            fbp: cookie('_fbp'),
            fbc: cookie('_fbc') || (attribution.fbclid ? `fb.1.${Date.now()}.${attribution.fbclid}` : ''),
        });
        if (booking.booked || booking.review) {
            $('free-call-form').hidden = true;
            $('free-call-done').textContent = booking.booked
                ? 'Your free call is already booked. Check your email for the Calendly confirmation and meeting link.'
                : 'We are checking your free call booking. Message us on WhatsApp if you need help with it.';
            $('free-call-done').hidden = false;
            return;
        }
        location.assign(calendlyUrl(booking));
    }

    function showErrors(message, fields = {}) {
        for (const key of ['name', 'phone', 'email']) $(`free-call-${key}-error`).textContent = fields[key] || '';
        $('free-call-error').textContent = message;
        $('free-call-error').hidden = !message;
    }

    $('free-call-form').addEventListener('submit', async (event) => {
        event.preventDefault();
        const button = $('free-call-submit');
        if (button.disabled) return;
        showErrors('');
        button.disabled = true;
        try {
            await submit();
        } catch (error) {
            console.error('Free call booking failed', error);
            const fields = error.fields || {};
            const first = ['name', 'phone', 'email'].find((key) => fields[key]);
            const message = error.status && error.message ? error.message
                : 'Could not book your call. Check your connection and try again, or message us on WhatsApp.';
            showErrors(first ? '' : message, fields);
            if (first) $('free-call-form').elements[first].focus();
        } finally {
            button.disabled = false;
        }
    });
    load();
})();
