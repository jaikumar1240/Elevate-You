'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('the story walks him home, he books on his phone, takes the call inside and walks out to the office at sunrise', () => {
    const { storyState, WORLD } = require('../../scene.js');
    const start = storyState(0);
    assert.deepEqual([start.x, start.beat, start.lamps, start.mood, start.offer, start.booked, start.call], [0, 0, 0, 0, 0, 0, 0]);

    const booking = storyState(0.42);
    assert.deepEqual([booking.x, booking.beat, booking.phone, booking.booked, booking.indoors], [WORLD.home, 2, 1, 1, 0]);

    const calling = [storyState(0.58), storyState(0.65)];
    calling.forEach((s) => { assert.equal(s.call, 1); assert.equal(s.indoors, 1); assert.equal(s.homeLight, 1); assert.equal(s.dressed, 0); });
    assert.deepEqual(calling.map((s) => s.beat), [2, 3], 'he finds the blocker, then fixes it, on the call');
    assert.ok(calling[0].talk === 1 && calling[0].mood === 0 && calling[1].mood > 0);

    const end = storyState(1);
    assert.deepEqual([end.x, end.beat, end.lamps, end.mood, end.offer, end.sky], [WORLD.door, 4, 1, 1, 1, 3]);
    assert.deepEqual([end.call, end.indoors, end.phone, end.homeLight, end.dressed], [0, 0, 0, 0, 1], 'he left the house dressed for work');

    let last = storyState(0);
    for (let p = 0; p <= 1.0001; p += 0.01) {
        const s = storyState(p);
        ['x', 'beat', 'lamps', 'mood', 'offer', 'sky', 'booked', 'dressed'].forEach((k) => assert.ok(s[k] >= last[k], `${k} never runs backwards at ${p}`));
        assert.ok(s.dressed === 0 || s.indoors === 1 || s.x > WORLD.home, 'he changes inside, never on the street');
        assert.ok(s.call === 0 || s.indoors === 1, 'the call only happens once he is home');
        last = s;
    }
    assert.deepEqual(storyState(-2), storyState(0));
    assert.deepEqual(storyState(9), storyState(1));
});

function paintedWords(state) {
    const { createPainter } = require('../../scene.js');
    const said = [];
    const ctx = new Proxy({}, {
        get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 50 }) : k === 'fillText' ? (s) => said.push(String(s))
            : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}),
        set: (t, k, v) => { t[k] = v; return true; }
    });
    const win = { devicePixelRatio: 1, document: { createElement: () => ({ getContext: () => ctx }) } };
    const painter = createPainter(win, { clientWidth: 390, clientHeight: 844, getContext: () => ctx });
    painter.resize({ headroom: 300, ground: 660 });
    painter.draw(state, { phase: 0, amp: 0, face: 1 }, 1000, { headroom: 300 });
    return said.join(' | ');
}

test('the picture tells the online version: a booking on his phone, then a video call where Jai finds the problem', () => {
    const { storyState } = require('../../scene.js');
    assert.doesNotMatch(paintedWords(storyState(0.2)), /Booked/);
    assert.match(paintedWords(storyState(0.42)), /Booked/);

    const call = paintedWords(storyState(0.6));
    assert.match(call, /\bJai\b/);
    assert.match(call, /Found it/);
    const timer = (p) => { const [, m, s] = paintedWords(storyState(p)).match(/\b(\d\d):(\d\d)\b/) || []; return Number(m) * 60 + Number(s); };
    assert.ok(timer(0.56) < timer(0.66) && timer(0.66) <= 15 * 60, 'the 15-minute call runs while you scroll');

    for (let p = 0; p <= 1.0001; p += 0.05) assert.doesNotMatch(paintedWords(storyState(p)), /chai/i);
});

test('the walk keeps a foot on the road, swings the arms against the legs and settles when scrolling stops', () => {
    const { walkPose } = require('../../scene.js');
    for (let i = 0; i < 24; i++) {
        const pose = walkPose((i / 24) * Math.PI * 2, 1, 0.5);
        const lowest = Math.max(pose.near.foot.y, pose.far.foot.y);
        assert.ok(Math.abs(lowest) < 0.001, `a foot touches the road at step ${i}: ${lowest}`);
        assert.ok(pose.hip.y < -60, 'hips stay at a natural height');
    }
    const stride = walkPose(Math.PI / 2, 1, 1);
    assert.ok(Math.sign(stride.near.hip) !== Math.sign(stride.nearArm), 'arm opposes the leg on the same side');

    const still = walkPose(Math.PI / 2, 0, 1);
    assert.ok(Math.abs(still.near.foot.x - still.far.foot.x) < 12, 'feet come together');
    assert.ok(walkPose(0, 0, 0).lean > walkPose(0, 0, 1).lean, 'he stands taller once he has a plan');
});

test('the hero is a full-screen story: real text beats over a decorative canvas, with booking always docked', () => {
    const html = read('index.html');
    const hero = html.match(/<div class="hero-scroll">\s*<section class="hero" data-beat="0">[\s\S]*?<\/section>/)?.[0];
    assert.ok(hero, 'hero sits in a scroll stage');
    assert.doesNotMatch(html, /class="debugger|class="bug/);
    assert.match(hero, /<canvas class="hero-canvas" aria-hidden="true"><\/canvas>/);
    assert.match(hero, /<h1 class="hero-title">[\s\S]*Getting rejected[\s\S]*<em class="serif">why\?<\/em>/);
    const beats = hero.match(/<ol class="story-beats"[\s\S]*?<\/ol>/)?.[0] || '';
    assert.equal((beats.match(/<li data-beat="[1-4]">/g) || []).length, 4);
    assert.match(beats.match(/<li data-beat="2">[\s\S]*?<\/li>/)?.[0] || '', /book[\s\S]*video call/i, 'the turning point is a booked online call');
    const dock = hero.match(/<div class="hero-dock">[\s\S]*$/)?.[0] || '';
    assert.match(dock, /class="[^"]*\bbook-cta\b[^"]*"\s+data-plan-id="diagnosis"/);
    assert.match(dock, /not a job guarantee/i);
    assert.doesNotMatch(hero, /₹/);
    assert.match(html, /<script src="scene\.min\.js\?v=\d+" defer><\/script>/);
});

function fakeStage({ reduce = false, withEnd = false } = {}) {
    const ctx = new Proxy({}, {
        get: (t, k) => (k in t ? t[k] : k === 'measureText' ? () => ({ width: 50 }) : k === 'fillText' ? (s) => page.said.push(String(s))
            : k === 'setTransform' ? () => { page.paints += 1; }
            : /Gradient$/.test(String(k)) ? () => ({ addColorStop() {} }) : () => {}),
        set: (t, k, v) => { t[k] = v; return true; }
    });
    const node = (extra = {}) => {
        const classes = new Set();
        return {
            dataset: {}, clientWidth: 390, clientHeight: 844, offsetTop: 0, offsetHeight: 0,
            classList: { add: (c) => classes.add(c), contains: (c) => classes.has(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) },
            getContext: () => ctx, ...extra
        };
    };
    const canvas = node();
    const parts = { '.hero-canvas': canvas, '.hero-dock': node({ offsetTop: 700 }), '.hero-content': node({ offsetHeight: 180 }), '.hero-words': node({ offsetTop: 100 }) };
    const hero = node({ querySelector: (s) => parts[s] || null });
    const stage = node({ offsetHeight: 844 + 2700, getBoundingClientRect: () => ({ top: -page.scrollY }) });
    const endCanvas = node();
    const end = withEnd ? node({ clientHeight: 700, querySelector: (s) => (s === '.end-canvas' ? endCanvas : null), getBoundingClientRect: () => ({ top: 144, height: 700 }) }) : null;
    const page = { scrollY: 0, frames: [], observers: [], now: 0, said: [], paints: 0 };
    const win = {
        document: {
            createElement: () => node(),
            querySelector: (s) => ({ '.hero': hero, '.hero-scroll': stage, '.end-scene': end })[s] || null
        },
        innerWidth: 390, innerHeight: 844, devicePixelRatio: 1, location: { hash: '' },
        matchMedia: () => ({ matches: reduce }),
        addEventListener() {},
        requestAnimationFrame: (fn) => page.frames.push(fn),
        IntersectionObserver: class { constructor(cb) { page.observers.push(cb); } observe() {} }
    };
    page.see = (isIntersecting) => page.observers.forEach((cb) => cb([{ isIntersecting }]));
    page.run = (ms, step = 16) => { for (let t = 0; t < ms; t += step) { page.now += step; page.frames.splice(0).forEach((fn) => fn(page.now)); } };
    return { win, hero, stage, page };
}

test('scrolling glides the story through its beats, and it stops painting off screen', () => {
    const { init } = require('../../scene.js');
    const { win, hero, stage, page } = fakeStage();

    assert.equal(init(win), true);
    assert.ok(stage.classList.contains('is-playing'));
    page.see(true);
    page.run(100);
    assert.equal(hero.dataset.beat, '0');

    page.scrollY = 2700 * 0.5;
    page.run(48);
    assert.notEqual(hero.dataset.beat, '2', 'it glides rather than jumping');
    page.run(1500);
    assert.equal(hero.dataset.beat, '2');

    page.see(false);
    page.run(48);
    assert.equal(page.frames.length, 0);
});

test('while nobody scrolls the story keeps breathing at a calm pace, and scrolling gets every frame', () => {
    const { init } = require('../../scene.js');
    const { win, page } = fakeStage();
    const display = 1000 / 60;
    init(win);
    page.see(true);
    page.run(2000, display);

    page.paints = 0;
    page.run(1000, display);
    assert.ok(page.paints >= 12 && page.paints <= 21, `idle paints per second: ${page.paints}`);

    page.scrollY = 2700 * 0.3;
    page.paints = 0;
    page.run(160, display);
    assert.equal(page.paints, 10, 'every frame is painted while the story moves');
});

test('the ending returns to his street at night: lamps come on behind him and his lit window says the call is waiting', () => {
    const { endState, WORLD, init } = require('../../scene.js');
    const start = endState(0);
    const end = endState(1);
    assert.equal(start.lamps, 0);
    assert.equal(end.lamps, 1);
    assert.equal(end.trail, 1, 'lamps behind him are lit too');
    assert.ok(start.x < WORLD.home - 200);
    assert.equal(end.x, WORLD.home);
    [start, end].forEach((s) => {
        assert.ok(s.sky >= 0.8 && s.sky <= 1.2);
        assert.deepEqual([s.offer, s.call, s.phone, s.indoors, s.homeLight], [0, 0, 0, 0, 1]);
    });

    const { win, page } = fakeStage({ withEnd: true });
    init(win);
    page.see(true);
    page.run(2000);
    const said = page.said.join(' | ');
    assert.match(said, /Your call's waiting\./);
    assert.doesNotMatch(said, /chai/i);

    const html = read('index.html');
    const footer = html.match(/<footer class="footer site-end">[\s\S]*?<\/footer>/)?.[0] || '';
    assert.match(footer, /<canvas class="end-canvas" aria-hidden="true"><\/canvas>/);
    assert.match(footer, /class="[^"]*\bbook-cta\b[^"]*" data-plan-id="diagnosis"/);
    assert.equal((footer.match(/<nav class="end-links"[\s\S]*?<\/nav>/)?.[0].match(/<h3>/g) || []).length, 3);
    assert.match(footer, /href="\/privacy"/);
});

test('the road is measured again when late fonts change the height of the booking dock', () => {
    const { init } = require('../../scene.js');
    const { win, hero } = fakeStage();
    let sized = 0;
    Object.defineProperty(hero.querySelector('.hero-canvas'), 'width', { set() { sized++; } });
    let resized;
    win.ResizeObserver = class { constructor(cb) { resized = cb; } observe() {} };
    init(win);
    resized();
    assert.equal(sized, 1, 'no work when nothing moved');
    hero.querySelector('.hero-dock').offsetTop = 660;
    resized();
    assert.equal(sized, 2);
});
