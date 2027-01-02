'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '../..');
const FREE = { id: 'free-intro', name: 'Free Intro Call', price: 0, period: '/ 10-min call', description: 'A short call', features: ['One clear next step'] };
const ASHA = { name: 'Asha', phone: '9876543210', email: 'asha@example.com', currentStatus: 'graduate', website: '' };
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** Opens /free-call in a small fake browser; `replies` maps an API path to [status, body]. */
async function openPage(replies = {}, { stored = null, search = '' } = {}) {
    const elements = new Map();
    const element = (id) => {
        if (!elements.has(id)) {
            elements.set(id, {
                hidden: true, disabled: false, textContent: '', handlers: {}, children: [],
                addEventListener(type, handler) { this.handlers[type] = handler; },
                replaceChildren(...nodes) { this.children = nodes; },
                focus() { this.focused = true; },
            });
        }
        return elements.get(id);
    };
    const requests = [];
    const visited = [];
    element('free-call-form').elements = Object.fromEntries(Object.entries(ASHA).map(([key, value]) => [key, { value, focus() {} }]));
    const all = { '/api/catalog': [200, { checkoutEnabled: true, plans: [{ id: 'diagnosis', price: 89 }, FREE] }], ...replies };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'free-call.js'), 'utf8'), {
        URL, URLSearchParams, Date, console: { warn() {}, error() {} },
        document: { getElementById: element, createElement: () => ({ textContent: '' }), cookie: '_fbp=fb.1.1.2' },
        localStorage: { getItem: () => (stored ? JSON.stringify(stored) : null) },
        location: { origin: 'https://debugyourcareer.in', pathname: '/free-call', search, assign: (url) => visited.push(url) },
        fetch: async (url, options) => {
            requests.push({ url, options });
            const [status, body] = all[url];
            return { ok: status < 400, status, json: async () => body };
        },
    });
    await settle();
    const submit = async () => {
        element('free-call-form').handlers.submit({ preventDefault() {} });
        await settle();
        await settle();
    };
    return { element, requests, visited, submit };
}

const BOOKED = [200, {
    free: true, paymentId: 'free_1', plan: { name: 'Free Intro Call' },
    prefill: { name: 'Asha', email: 'asha@example.com', contact: '+919876543210' },
    bookingUrl: 'https://calendly.com/jai/intro?utm_term=dyc_ref',
}];

test('the free call page books without payment and opens Calendly with details filled in', async () => {
    const page = await openPage({ '/api/lead': BOOKED }, {
        stored: { savedAt: Date.now(), data: { utm_source: 'instagram' } }, search: '?utm_campaign=bio',
    });
    assert.equal(page.element('free-call-form').hidden, false);
    assert.equal(page.element('free-call-features').children[0].textContent, 'One clear next step');

    await page.submit();
    const sent = JSON.parse(page.requests.at(-1).options.body);
    assert.deepEqual(
        [sent.planId, sent.expectedPrice, sent.name, sent.phone, sent.email, sent.currentStatus, sent.consent],
        ['free-intro', 0, 'Asha', '9876543210', 'asha@example.com', 'graduate', true],
    );
    assert.equal(sent.attribution.utm_source, 'instagram');
    assert.equal(sent.attribution.utm_campaign, 'bio');
    assert.equal(sent.fbp, 'fb.1.1.2');

    const url = new URL(page.visited[0]);
    assert.equal(url.origin + url.pathname, 'https://calendly.com/jai/intro');
    assert.deepEqual(
        ['utm_term', 'name', 'email', 'a1', 'a2'].map((key) => url.searchParams.get(key)),
        ['dyc_ref', 'Asha', 'asha@example.com', '+919876543210', 'Free Intro Call'],
    );
});

test('the page says when free calls are closed instead of showing a dead form', async () => {
    for (const catalog of [
        [200, { checkoutEnabled: true, plans: [{ id: 'diagnosis', price: 89 }] }],
        [200, { checkoutEnabled: false, plans: [FREE] }],
        [500, {}],
    ]) {
        const page = await openPage({ '/api/catalog': catalog });
        assert.equal(page.element('free-call-form').hidden, true);
        assert.equal(page.element('free-call-closed').hidden, false);
        assert.equal(page.element('free-call-loading').hidden, true);
    }
});

test('a rejected request shows what to fix and lets the visitor try again', async () => {
    const page = await openPage({ '/api/lead': [400, { error: 'Enter a valid 10-digit mobile number', fields: { phone: 'Enter a valid 10-digit mobile number' } }] });
    await page.submit();
    assert.equal(page.element('free-call-phone-error').textContent, 'Enter a valid 10-digit mobile number');
    assert.equal(page.element('free-call-name-error').textContent, '');
    assert.equal(page.element('free-call-submit').disabled, false);
    assert.deepEqual(page.visited, []);

    const used = await openPage({ '/api/lead': [409, { error: 'This number has already used its free call.' }] });
    await used.submit();
    assert.equal(used.element('free-call-error').textContent, 'This number has already used its free call.');
    assert.equal(used.element('free-call-error').hidden, false);
});

test('someone whose free call is already scheduled is told so instead of booking again', async () => {
    for (const [state, message] of [['booked', /already booked/i], ['review', /checking/i]]) {
        const page = await openPage({ '/api/lead': [200, { free: true, paymentId: 'free_1', plan: { name: 'Free Intro Call' }, [state]: true }] });
        await page.submit();
        assert.match(page.element('free-call-done').textContent, message);
        assert.equal(page.element('free-call-done').hidden, false);
        assert.equal(page.element('free-call-form').hidden, true);
        assert.equal(page.element('free-call-error').hidden, true);
        assert.deepEqual(page.visited, []);
    }
});

test('/free-call is a complete, discoverable page that never shows a price', () => {
    const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
    const html = read('free-call.html');
    for (const [, id] of read('free-call.js').matchAll(/\$\('([\w-]+)'\)/g)) assert.ok(html.includes(`id="${id}"`), id);
    for (const key of ['name', 'phone', 'email', 'currentStatus', 'website']) assert.match(html, new RegExp(`name="${key}"`));
    for (const key of ['name', 'phone', 'email']) assert.match(html, new RegExp(`id="free-call-${key}-error"`));
    assert.match(html, /<link rel="canonical" href="https:\/\/debugyourcareer\.in\/free-call">/);
    assert.match(html, /<script src="\/free-call\.js\?v=\d+" defer>/);
    assert.match(html, /href="\/privacy"/);
    assert.doesNotMatch(html, /₹|fbq\(/);
    assert.match(read('sitemap.xml'), /<loc>https:\/\/debugyourcareer\.in\/free-call<\/loc>/);
    assert.match(read('index.html').match(/<nav class="end-links"[\s\S]*?<\/nav>/)[0], /href="\/free-call"/);
    assert.match(read('llms.txt'), /\]\(https:\/\/debugyourcareer\.in\/free-call\)/);
});
