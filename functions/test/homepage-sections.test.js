const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function element(tag = 'div', props = {}) {
    const attrs = {}, classes = new Set(), on = {};
    const el = {
        tag, children: [], hidden: false, textContent: '',
        style: { setProperty(k, v) { this[k] = v; } },
        classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c), toggle: (c, v) => (v ? classes.add(c) : classes.delete(c)) },
        setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => attrs[k], removeAttribute: (k) => { delete attrs[k]; },
        addEventListener: (t, fn) => { (on[t] ||= []).push(fn); },
        fire: (t, e = {}) => (on[t] || []).forEach((fn) => fn(e)),
        append(...c) { this.children.push(...c); }, replaceChildren(...c) { this.children = c; },
        ...props
    };
    return el;
}

test('the plan picker lists whatever the catalog returned, follows the swipe and moves the deck', () => {
    const { armDeck } = require('../../motion.js');
    const card = (name, left) => element('div', {
        querySelector: () => ({ textContent: name }), offsetLeft: left, offsetWidth: 300,
        getBoundingClientRect: () => ({ left: left - grid.scrollLeft, width: 300 })
    });
    const grid = element('div', { scrollLeft: 0, clientWidth: 390, getBoundingClientRect: () => ({ left: 0, width: 390 }), scrollTo(o) { this.moved = o.left; } });
    const picker = element('div', { hidden: true });
    let rendered;
    const win = {
        document: { createElement: element },
        requestAnimationFrame: (fn) => fn(), addEventListener() {},
        MutationObserver: class { constructor(cb) { rendered = cb; } observe() {} }
    };
    armDeck(win, grid, picker);
    assert.equal(picker.hidden, true, 'nothing to pick before plans load');

    grid.children = [card('Mock <b>', 45), card('Resume', 361)];
    rendered();
    assert.equal(picker.hidden, false);
    assert.deepEqual(picker.children.map((b) => b.textContent), ['Mock <b>', 'Resume']);
    assert.equal(picker.children[0].getAttribute('aria-pressed'), 'true');

    grid.scrollLeft = 316;
    grid.fire('scroll');
    assert.equal(picker.children[1].getAttribute('aria-pressed'), 'true');
    assert.equal(grid.children[1].style['--off'], '0');
    assert.equal(grid.children[0].style['--off'], '-1');

    picker.children[0].fire('click');
    assert.equal(grid.moved, 0);
});

test('each FAQ is a chat turn: a question button, then a typing cue and a reply signed by Jai', () => {
    const faq = read('index.html').match(/<section class="faq">[\s\S]*?<\/section>/)[0];
    const items = faq.split('<div class="faq-item').slice(1);
    assert.ok(items.length >= 5);
    items.forEach((item, i) => {
        const open = i === 0;
        assert.match(item, new RegExp(`aria-expanded="${open}"`));
        assert.equal(/class="faq-answer" id="[\w-]+" inert/.test(item), !open);
        assert.match(item, /<span class="faq-typing" aria-hidden="true">/);
        assert.match(item, /<div class="faq-reply">[\s\S]*<img src="assets\/jai-rajput-144\.webp" alt=""[^>]*loading="lazy"[\s\S]*<p>[^<]{40,}<\/p>/);
    });
    assert.match(faq, /href="https:\/\/wa\.me\/917827981994/);
});

test('the homepage shows no star rating or student quotes until real ones exist', () => {
    const html = read('index.html');
    assert.doesNotMatch(html, /testimonial|rating-summary|Rated 5/i);
});

test('plans sit right after the trust strip and the sticky booking bar stays off them', () => {
    const html = read('index.html');
    const at = ['<section class="trust-strip"', '<section id="plans"', '<section id="booking-success"', '<section id="about-me"', '<section id="free-tools"', '<section id="reels"']
        .map((tag) => html.indexOf(tag));
    assert.deepEqual(at, [...at].sort((a, b) => a - b));
    assert.match(html, /querySelectorAll\('\.hero, #plans, #booking-success, \.postcard, \.end-scene'\)/);
});

test('the contact form is a postcard with its labels, consent and direct contact links intact', () => {
    const contact = read('index.html').match(/<section id="contact"[\s\S]*?<\/section>/)[0];
    assert.match(contact, /<div class="postcard">/);
    assert.match(contact, /<div class="postcard__stamp" aria-hidden="true">/);
    ['Full name', 'Email', 'Phone / WhatsApp', 'How can we help'].forEach((label) => assert.match(contact, new RegExp(`<label class="lead-field">\\s*<span>${label.replace('/', '\\/')}`)));
    assert.match(contact, /By sending this message, you agree/);
    assert.match(contact, /<div class="contact-card">[\s\S]*mailto:[\s\S]*tel:/);
});
