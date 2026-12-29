'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('homepage loads the warm grid theme after the base stylesheet with its display and handwritten fonts', () => {
    const html = read('index.html');
    const base = html.indexOf('href="styles.min.css');
    const theme = html.search(/href="theme\.min\.css\?v=\d+"/);

    assert.ok(theme > base && base > -1, 'theme.css must load after styles.css');
    assert.match(html, /family=Inter\+Tight[^"]*family=Caveat|family=Caveat[^"]*family=Inter\+Tight/);

    const css = read('theme.css');
    assert.match(css, /--bg:\s*#ecebe7/i);
    assert.match(css, /--lime:/);
    assert.match(css, /font-family:\s*'Inter Tight'/);
    assert.match(css, /body\s*\{[^}]*linear-gradient\([^}]*background-size:\s*56px 56px/);
});

test('homepage names common student problems as chips between the hero and the trust strip', () => {
    const html = read('index.html');
    const hero = html.indexOf('<section class="hero"');
    const trust = html.indexOf('<section class="trust-strip"');
    const match = html.match(/<section id="problems" class="problems[^"]*"[\s\S]*?<\/section>/);

    assert.ok(match, 'problems section should exist');
    const at = html.indexOf(match[0]);
    assert.ok(at > hero && at < trust, 'problems section belongs between hero and trust strip');

    const chips = match[0].match(/<li>[^<]+<\/li>/g) || [];
    assert.ok(chips.length >= 6, 'at least six problem chips');
    assert.match(match[0], /<ul class="problem-chips"/);
    assert.doesNotMatch(match[0], /₹/);
});

test('hero mosaic tiles are deterministic, stay inside the grid and use only theme colours', () => {
    const { mosaicTiles, PALETTE } = require('../../motion.js');
    const first = mosaicTiles({ cols: 9, rows: 3, seed: 7 });
    const again = mosaicTiles({ cols: 9, rows: 3, seed: 7 });

    assert.deepEqual(first, again);
    assert.ok(first.length > 9 && first.length < 27, 'some cells are left empty');
    for (const tile of first) {
        assert.ok(tile.col >= 0 && tile.col < 9 && tile.row >= 0 && tile.row < 3);
        assert.ok(PALETTE.includes(tile.color));
    }
});

function fakePage({ reduce = false, width = 1280 } = {}) {
    const make = (tag) => {
        const attrs = {};
        const classes = new Set();
        const el = {
            tagName: tag, children: [], style: { setProperty(k, v) { this[k] = v; } },
            classList: { add: (...c) => c.forEach(x => classes.add(x)), remove: (...c) => c.forEach(x => classes.delete(x)), contains: c => classes.has(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
            setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: k => attrs[k],
            appendChild(child) { this.children.push(child); return child; },
            prepend(child) { this.children.unshift(child); return child; },
            querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0, height: 800 }),
            offsetWidth: width, offsetHeight: 700
        };
        return el;
    };
    const hero = make('section');
    const problems = make('section');
    const steps = make('div');
    const chips = [make('li'), make('li')];
    problems.querySelectorAll = () => chips;
    const observed = [];
    const win = {
        innerWidth: width, innerHeight: 800,
        matchMedia: (q) => ({ matches: /reduce/.test(q) ? reduce : /min-width/.test(q) ? width >= 960 : false }),
        addEventListener() {}, requestAnimationFrame: () => 0,
        IntersectionObserver: class { constructor(cb) { this.cb = cb; } observe(t) { observed.push(t); } unobserve() {} disconnect() {} },
        document: {
            createElement: make,
            querySelector: (sel) => ({ '.hero': hero, '#problems': problems, '.steps-grid': steps })[sel] || null
        }
    };
    return { win, hero, problems, steps, observed };
}

test('motion enhances the hero, problem chips and process cards when motion is allowed', () => {
    const { init } = require('../../motion.js');
    const page = fakePage();

    assert.equal(init(page.win), true);
    const mosaic = page.hero.children.find(c => c.classList.contains('hero-mosaic'));
    assert.ok(mosaic, 'hero gets a decorative mosaic');
    assert.equal(mosaic.getAttribute('aria-hidden'), 'true');
    assert.ok(mosaic.children.length > 0);
    assert.ok(page.problems.classList.contains('is-waiting'));
    assert.ok(page.observed.includes(page.problems));
    assert.ok(page.steps.classList.contains('is-stacking'));
});

test('homepage loads the motion script deferred after the booking script', () => {
    const html = read('index.html');
    const booking = html.search(/<script src="script\.min\.js\?v=\d+"><\/script>/);
    const motion = html.search(/<script src="motion\.min\.js\?v=\d+" defer><\/script>/);

    assert.ok(booking > -1 && motion > booking);
});
