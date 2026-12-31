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

test('a "What\'s stopping you?" chooser routes each problem to a current plan and a free tool, without prices', () => {
    const html = read('index.html');
    const hero = html.indexOf('<section class="hero"');
    const trust = html.indexOf('<section class="trust-strip"');
    const match = html.match(/<section id="problems" class="paths"[\s\S]*?<\/section>/);

    assert.ok(match, 'chooser section should exist');
    const at = html.indexOf(match[0]);
    assert.ok(at > hero && at < trust, 'chooser belongs between hero and trust strip');
    assert.match(match[0], /What['’]s stopping you\?/);
    assert.doesNotMatch(match[0], /₹/);

    const { defaultCatalog } = require('../lib/catalog');
    const planIds = new Set(defaultCatalog().plans.map((plan) => plan.id));
    const options = match[0].match(/<li class="path-option">[\s\S]*?<\/li>/g) || [];
    assert.ok(options.length >= 4, 'at least four paths');
    for (const option of options) {
        const plan = option.match(/class="[^"]*\bbook-cta\b[^"]*"[^>]*data-plan-id="([^"]+)"/)?.[1];
        assert.ok(planIds.has(plan), `path books a current plan: ${plan}`);
        const tool = option.match(/href="\/tools\/([a-z-]+)"/)?.[1];
        assert.ok(tool && fs.existsSync(path.join(root, 'tools', `${tool}.html`)), `path links an existing free tool: ${tool}`);
    }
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
            querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ top: 0, height: 800 }),
            offsetWidth: width, offsetHeight: 700
        };
        return el;
    };
    const hero = make('section');
    const problems = make('section');
    const steps = make('div');
    const rows = [make('li'), make('li')];
    problems.querySelectorAll = (sel) => (sel === '.path-option' ? rows : []);
    const fans = [make('div'), make('div')];
    const reelRow = make('ul');
    const heroScroll = make('div');
    const story = make('p');
    story.childNodes = [];
    const words = Array.from({ length: 10 }, () => make('span'));
    story.querySelectorAll = (sel) => (sel === '.w' ? words : []);
    const aboutStage = make('div');
    const listeners = {};
    const observed = [];
    const ios = [];
    const win = {
        innerWidth: width, innerHeight: 800,
        matchMedia: (q) => ({ matches: /reduce/.test(q) ? reduce : /min-width/.test(q) ? width >= 960 : false }),
        scrollY: 0,
        addEventListener(type, fn) { (listeners[type] ||= []).push(fn); }, requestAnimationFrame: (fn) => { fn(); return 0; },
        IntersectionObserver: class { constructor(cb) { this.cb = cb; this.targets = []; ios.push(this); } observe(t) { observed.push(t); this.targets.push(t); } unobserve() {} disconnect() {} },
        document: {
            createElement: make,
            querySelector: (sel) => ({ '.hero': hero, '#problems': problems, '.steps-grid': steps, '.reel-row': reelRow, '.hero-scroll': heroScroll, '.my-story__text': story, '.about-stage': aboutStage })[sel] || null,
            querySelectorAll: (sel) => ({ '.fan': fans })[sel] || []
        }
    };
    const fire = (type) => (listeners[type] || []).forEach((fn) => fn());
    return { win, hero, problems, rows, steps, observed, fans, reelRow, heroScroll, fire, ios, story, aboutStage };
}

test('motion shrinks covered path cards and animates only cards on screen', () => {
    const { init } = require('../../motion.js');
    const page = fakePage();
    page.rows[0].getBoundingClientRect = () => ({ top: 92, height: 330 });
    page.rows[1].getBoundingClientRect = () => ({ top: 257, height: 330 });

    assert.equal(init(page.win), true);

    assert.equal(page.rows[0].style['--cover'], '0.5');
    assert.equal(page.rows[1].style['--cover'], '0');
    page.rows.forEach((row) => assert.ok(page.observed.includes(row)));
    const io = page.ios.find((o) => o.targets.includes(page.rows[0]));
    io.cb([{ target: page.rows[0], isIntersecting: true }, { target: page.rows[1], isIntersecting: false }]);
    assert.ok(page.rows[0].classList.contains('is-live'));
    assert.ok(!page.rows[1].classList.contains('is-live'));
});

test('homepage loads the motion script deferred after the booking script', () => {
    const html = read('index.html');
    const booking = html.search(/<script src="script\.min\.js\?v=\d+"><\/script>/);
    const motion = html.search(/<script src="motion\.min\.js\?v=\d+" defer><\/script>/);

    assert.ok(booking > -1 && motion > booking);
});

test('homepage headlines use an italic Instrument Serif accent loaded asynchronously with a serif fallback', () => {
    const html = read('index.html');
    const fontLinks = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"]+/g) || [];
    assert.ok(fontLinks.length >= 2);
    fontLinks.forEach((href) => assert.match(href, /family=Instrument\+Serif:ital@1/));
    assert.match(html, /<h1 class="hero-title">[\s\S]*?<em class="serif">[^<]+<\/em>[\s\S]*?<\/h1>/);
    assert.match(html, /id="problemsTitle"[^>]*>[^<]*<em class="serif">/);

    const css = read('theme.css');
    assert.match(css, /--serif:\s*'Instrument Serif',[^;]*serif;/);
    assert.match(css, /\.serif\s*\{[^}]*font-family:\s*var\(--serif\)[^}]*font-style:\s*italic/);
});

test('a swipeable phone row shows real Instagram reels with small local covers and a follow card', () => {
    const html = read('index.html');
    const section = html.match(/<section id="reels" class="reels"[\s\S]*?<\/section>/)?.[0];
    assert.ok(section, 'reels section should exist');
    assert.ok(html.indexOf(section) > html.indexOf('<section class="trust-strip"'), 'reels follow the trust strip');
    assert.doesNotMatch(section, /₹/);

    const reels = section.match(/<li class="reel">[\s\S]*?<\/li>/g) || [];
    assert.ok(reels.length >= 4, 'at least four reels');
    for (const reel of reels) {
        assert.match(reel, /href="https:\/\/www\.instagram\.com\/reel\/[\w-]+\/"[^>]*target="_blank"[^>]*rel="noopener"/);
        const img = reel.match(/<img src="\/?(assets\/reels\/[\w-]+\.webp)"[^>]*>/);
        assert.ok(img && fs.existsSync(path.join(root, img[1])), 'cover is a local webp');
        assert.match(img[0], /loading="lazy"/);
        assert.match(img[0], /width="360" height="640"/);
        assert.ok(fs.statSync(path.join(root, img[1])).size < 45000, 'cover stays small');
    }
    assert.match(section, /href="https:\/\/www\.instagram\.com\/debugyour\.career\/"/);
});

test('free tools are shown as fanned page previews whose cover opens an existing tool', () => {
    const html = read('index.html');
    const section = html.match(/<section id="free-tools"[\s\S]*?<\/section>/)?.[0] || '';
    const fans = section.match(/<article class="tool-fan">[\s\S]*?<\/article>/g) || [];
    assert.ok(fans.length >= 3, 'at least three fanned tools');
    for (const fan of fans) {
        const stack = fan.match(/<div class="fan" aria-hidden="true">([\s\S]*?)<\/div>\s*<div class="tool-fan__copy">/)?.[1] || '';
        assert.ok((stack.match(/class="fan__sheet/g) || []).length >= 4, 'cover plus at least three pages behind it');
        const tool = fan.match(/<a class="tool-fan__cta" href="\/tools\/([a-z-]+)"/)?.[1];
        assert.ok(tool && fs.existsSync(path.join(root, 'tools', `${tool}.html`)), `fan opens an existing tool: ${tool}`);
    }
});

test('dark story cards lead into existing blog guides with one bold line each', () => {
    const html = read('index.html');
    const section = html.match(/<section id="guides" class="guides"[\s\S]*?<\/section>/)?.[0];
    assert.ok(section, 'guides section should exist');
    assert.ok(html.indexOf(section) > html.indexOf('id="free-tools"'), 'guides follow the free tools');
    assert.doesNotMatch(section, /₹/);

    const cards = section.match(/<article class="story story--[a-z]+">[\s\S]*?<\/article>/g) || [];
    assert.ok(cards.length >= 4, 'at least four story cards');
    for (const card of cards) {
        assert.match(card, /<h3 class="story__line">[\s\S]+?<\/h3>/);
        const slug = card.match(/href="\/blog\/([a-z-]+)"/)?.[1];
        assert.ok(slug && fs.existsSync(path.join(root, 'blog', `${slug}.html`)), `card links an existing guide: ${slug}`);
    }
});

test('fan spread follows scroll: closed below the fold, fully open by mid-screen, clamped', () => {
    const { fanSpread } = require('../../motion.js');
    assert.equal(fanSpread(900, 400, 800), 0);
    assert.equal(fanSpread(100, 400, 800), 1);
    const mid = fanSpread(500, 400, 800);
    assert.ok(mid > 0 && mid < 1, `partial spread while entering: ${mid}`);
    assert.equal(fanSpread(-2000, 400, 800), 1);
});

test('motion scrubs the tool fans with scroll and arms the reel row when motion is allowed', () => {
    const { init } = require('../../motion.js');
    const page = fakePage();
    init(page.win);

    page.fans.forEach((fan) => {
        assert.ok(fan.classList.contains('is-scrubbed'));
        assert.equal(typeof fan.style['--spread'], 'string');
    });
    assert.ok(page.reelRow.classList.contains('is-armed'));
    assert.ok(page.observed.includes(page.reelRow));
});

test('new motion is progressive: fans default open, words and cards visible under reduced motion', () => {
    const css = read('theme.css');
    assert.match(css, /\.fan\s*\{[^}]*--spread:\s*1/);
    assert.match(css, /\.fan__sheet\s*\{[^}]*rotate\(calc\([^}]*var\(--spread\)/);
    assert.match(css, /\.reel-row\s*\{[^}]*scroll-snap-type:\s*x mandatory/);
    assert.match(css, /\.visually-hidden\s*\{/);

    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
    assert.match(reduced, /\.is-split \.w[^{]*\{[^}]*opacity:\s*1/);
    assert.match(reduced, /\.fan[^{]*\{[^}]*--spread:\s*1/);
    assert.match(reduced, /\.reel-row[^{]*\{[^}]*animation:\s*none/);
});

test('homepage drops the repetitive process and why sections, and nothing links to them', () => {
    const html = read('index.html');
    assert.doesNotMatch(html, /id="how-it-works"|href="#how-it-works"|getElementById\('how-it-works'\)/);
    assert.doesNotMatch(html, /<section id="why"|href="#why"/);
    assert.doesNotMatch(read('motion.js'), /steps-grid|is-stacking/);
    assert.doesNotMatch(read('theme.css'), /steps-grid\.is-stacking/);
});

test('stack cover measures how far the next path card has slid over the current one', () => {
    const { stackCover } = require('../../motion.js');
    assert.equal(stackCover(100, 600, 400), 0);
    assert.equal(stackCover(100, 300, 400), 0.5);
    assert.equal(stackCover(100, 100, 400), 1);
    assert.equal(stackCover(100, 50, 400), 1);
    assert.equal(stackCover(100, 900, 0), 0);
});

test('chooser paths are colour cards that stick and stack, each with a decorative mini illustration', () => {
    const html = read('index.html');
    const section = html.match(/<section id="problems" class="paths"[\s\S]*?<\/section>/)?.[0] || '';
    const options = section.match(/<li class="path-option">[\s\S]*?<\/li>/g) || [];
    const arts = options.map((o) => o.match(/<div class="path-option__art path-art--([a-z]+)" aria-hidden="true">/)?.[1]);
    assert.deepEqual(arts, ['resume', 'interview', 'profile', 'compass']);

    const css = read('theme.css');
    assert.match(css, /\.path-option\s*\{[^}]*position:\s*sticky[^}]*top:/);
    assert.match(css, /\.path-option:nth-child\(2\)\s*\{[^}]*background:\s*var\(--/);
    assert.match(css, /\.path-option::after\s*\{[^}]*opacity:\s*calc\(var\(--cover/);
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
    assert.match(reduced, /\.path-option__art[^{]*\{[^}]*animation:\s*none/);
});

test('story glow lights the founder story as it moves up the screen, clamped', () => {
    const { storyGlow } = require('../../motion.js');
    assert.equal(storyGlow(800, 200, 800), 0);
    assert.equal(storyGlow(680, 200, 800), 0);
    assert.equal(storyGlow(420, 200, 800), 0.5);
    assert.equal(storyGlow(160, 200, 800), 1);
    assert.equal(storyGlow(-900, 200, 800), 1);
});

test('About shows Jai on an ID badge with floating chips, fact tiles and a story that lights up word by word', () => {
    const html = read('index.html');
    const about = html.match(/<section id="about-me" class="about-me"[\s\S]*?<\/section>/)?.[0] || '';
    assert.match(about, /<h2 class="section-title">[^<]*<em class="serif">/);
    const badge = about.match(/<figure class="about-badge">[\s\S]*?<\/figure>/)?.[0] || '';
    assert.match(badge, /src="assets\/jai-rajput-about\.jpg"/);
    assert.match(badge, /<figcaption[\s\S]*Jai Rajput[\s\S]*Senior Software Engineer/);
    assert.match(about, /<ul class="about-chips" aria-hidden="true">(\s*<li[^>]*>[\s\S]*?<\/li>){3,}\s*<\/ul>/);
    assert.equal((about.match(/class="achievement-item"/g) || []).length, 4);
    assert.match(about, /<p class="my-story__text">[^<]{80,}<\/p>/);
    assert.match(about, /not affiliated with or endorsed by Adobe/);

    const css = read('theme.css');
    assert.match(css, /\.my-story__text \.w\s*\{[^}]*opacity:\s*clamp\([^}]*var\(--lit[^}]*var\(--wi/);
    assert.match(css, /\.about-chips li\s*\{[^}]*var\(--ab/);
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] || '';
    assert.match(reduced, /\.my-story__text \.w[^{]*\{[^}]*opacity:\s*1/);
});

test('motion lights the founder story word by word and drifts the About badge with scroll', () => {
    const { init } = require('../../motion.js');
    const page = fakePage();
    page.story.getBoundingClientRect = () => ({ top: 420, height: 200 });
    page.aboutStage.getBoundingClientRect = () => ({ top: 420, height: 200 });
    init(page.win);
    assert.ok(page.story.classList.contains('is-split'));
    assert.equal(page.story.style['--lit'], '5');
    assert.equal(page.aboutStage.style['--ab'], '0.5');

    page.story.getBoundingClientRect = () => ({ top: -900, height: 200 });
    page.fire('scroll');
    assert.equal(page.story.style['--lit'], '10');
});

