const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const load = () => require(path.join(__dirname, '../../tools/interview-practice.js'));

const RESULTS = [
    { area: 'Introduction', covered: 3, total: 3, rating: 'good' },
    { area: 'Why this role', covered: 3, total: 3, rating: 'rough' },
    { area: 'Your questions for them', covered: 0, total: 3, rating: 'blank' },
    { area: 'Practical questions', covered: 1, total: 3, rating: 'good' },
];

test('the prep plan takes the weakest areas first and ends with a full run the day before', () => {
    const plan = load().prepPlan(RESULTS, { today: '2027-01-02', date: '2027-01-07' });
    assert.deepEqual(plan.weak, ['Your questions for them', 'Why this role', 'Practical questions']);
    assert.deepEqual(plan.entries.map((entry) => entry.date), ['2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06']);
    assert.deepEqual(plan.entries.slice(0, 3).map((entry) => entry.focus), [['Your questions for them'], ['Why this role'], ['Practical questions']]);
    assert.match(plan.entries.at(-1).task, /without notes/);
});

test('the prep plan squeezes into one day, goes weekly when far off, and defaults to a week', () => {
    const { prepPlan } = load();
    const tomorrow = prepPlan(RESULTS, { today: '2027-01-02', date: '2027-01-03' });
    assert.equal(tomorrow.entries.length, 1);
    assert.deepEqual(tomorrow.entries[0].focus, tomorrow.weak);
    const far = prepPlan(RESULTS, { today: '2027-01-02', date: '2027-02-13' });
    assert.deepEqual(far.entries.map((entry) => entry.week), [1, 2, 3, 4, 5, 6]);
    for (const date of ['', '2026-12-01']) assert.equal(prepPlan(RESULTS, { today: '2027-01-02', date }).entries.length, 7);
    const strong = prepPlan([RESULTS[0]], { today: '2027-01-02' });
    assert.deepEqual(strong.weak, []);
    assert.ok(strong.entries.every((entry) => entry.task && !entry.focus.length));
});

test('the AI prompt rehearses the weak areas one question at a time without inventing facts', () => {
    const text = load().aiPrompt('data', 'role', ['SQL', 'Statistics']);
    assert.match(text, /Data \/ analytics/);
    assert.match(text, /one question at a time/i);
    assert.match(text, /SQL, Statistics/);
    assert.match(text, /do not invent/i);
});

test('the shared summary carries only the round, the counts and the focus areas', () => {
    assert.deepEqual(load().practiceSummary('software', 'hr', RESULTS), {
        role: 'Software / IT', round: 'HR round', answered: 4, saidWell: 2, rough: 1, couldNotAnswer: 1,
        focusAreas: 'Your questions for them, Why this role, Practical questions',
    });
});

// A tiny DOM: the page finds its parts by data-ip and builds lists with createElement and textContent.
function page({ session = {}, nav = {}, extra = {}, store = {} } = {}) {
    class El {
        constructor(tag) { this.tag = tag; this.children = []; this.own = ''; this.attrs = {}; this.value = ''; this.hidden = false; this.checked = false; this.on = {}; this.focused = 0; }
        set textContent(value) { this.own = String(value); this.children = []; }
        get textContent() { return this.own + this.children.map((child) => child.textContent).join(' '); }
        appendChild(child) { this.children.push(child); return child; }
        replaceChildren(...nodes) { this.own = ''; this.children = []; nodes.forEach((node) => this.appendChild(node)); }
        setAttribute(name, value) { this.attrs[name] = value; }
        removeAttribute(name) { delete this.attrs[name]; if (name === 'src') delete this.src; }
        addEventListener(type, handler) { this.on[type] = handler; }
        focus() { this.focused += 1; }
        all(tag) { return this.children.flatMap((child) => [...(child.tag === tag ? [child] : []), ...child.all(tag)]); }
    }
    const parts = {};
    const root = { querySelector: (selector) => (parts[selector.match(/data-ip="([\w-]+)"/)[1]] ||= new El(selector)) };
    const part = (name) => root.querySelector(`[data-ip="${name}"]`);
    ['error', 'session', 'done', 'review', 'finish', 'result', 'draft', 'playback', 'saved', 'mic'].forEach((name) => { part(name).hidden = true; });
    part('role').value = 'software';
    part('round').value = 'hr';
    const shared = [];
    const events = [];
    const ticks = [];
    const storage = (map) => ({ getItem: (key) => (key in map ? map[key] : null), setItem: (key, value) => { map[key] = String(value); }, removeItem: (key) => { delete map[key]; } });
    const doc = { createElement: (tag) => new El(tag), querySelector: () => root, dispatchEvent: (event) => shared.push(event) };
    class CustomEvent { constructor(type, init) { this.type = type; Object.assign(this, init); } }
    const win = {
        CustomEvent, gtag: (...args) => events.push(args), localStorage: storage(store), sessionStorage: storage(session),
        navigator: nav, setInterval: (tick) => ticks.push(tick), clearInterval: () => {}, addEventListener: () => {}, print: () => {}, ...extra,
    };
    load().initUi(doc, win, { today: '2027-01-02' });
    const click = (name) => part(name).on.click({ preventDefault() {} });
    const begin = () => part('form').on.submit({ preventDefault() {} });
    return { part, click, begin, shared, events, store, ticks };
}

test('a practice round ends in a saved, dated plan and announces only counts', () => {
    const ui = page();
    ui.part('date').value = '2027-01-05';
    ui.begin();
    assert.equal(ui.part('session').hidden, false);
    assert.equal(ui.part('question').textContent, 'Tell me about yourself.');
    assert.equal(ui.part('progress').textContent, 'Question 1 of 7');
    assert.equal(ui.part('review').hidden, true, 'the points to cover stay hidden until the answer is done');

    ui.click('start');
    for (let second = 0; second < 65; second += 1) ui.ticks.at(-1)();
    assert.match(ui.part('timer').textContent, /1:05/);
    ui.click('done');
    assert.equal(ui.part('review').hidden, false);
    const boxes = ui.part('covers').all('input');
    assert.equal(boxes.length, 3);
    boxes.forEach((box) => { box.checked = true; });
    ui.click('rate-good');

    assert.equal(ui.part('progress').textContent, 'Question 2 of 7');
    assert.equal(ui.part('review').hidden, true);
    assert.equal(ui.part('finish').hidden, false);
    ui.click('start');
    ui.click('done');
    ui.click('rate-blank');
    ui.click('finish');

    assert.equal(ui.part('session').hidden, true);
    assert.equal(ui.part('result').hidden, false);
    assert.match(ui.part('headline').textContent, /2 answers: 1 said well, 0 rough, 1 could not answer/);
    assert.equal(ui.part('headline').focused, 1);
    assert.equal(ui.part('plan').all('li').length, 3);
    assert.match(ui.part('plan').textContent, /2 Jan[^]*Why this role[^]*without notes/);
    assert.match(ui.part('prompt').value, /Why this role/);
    assert.match(ui.store['dyc-interview-plan-v1'], /Why this role/);
    assert.deepEqual(ui.shared.map((event) => [event.type, event.detail.data.answered, event.detail.data.focusAreas]), [['dyc:tool-output', 2, 'Why this role']]);
    assert.deepEqual(ui.events.map((event) => [event[1], event[2].action]), [['tool_result', 'start'], ['tool_result', 'finish']]);
});

test('a blocked or missing microphone says so and the practice carries on', async () => {
    const blocked = { mediaDevices: { getUserMedia: async () => { throw new Error('NotAllowedError'); } } };
    for (const nav of [{}, blocked]) {
        const ui = page({ nav, extra: { MediaRecorder: class {} } });
        ui.part('record').checked = true;
        ui.begin();
        await ui.click('start');
        assert.equal(ui.part('mic').hidden, false);
        assert.match(ui.part('mic').textContent, /not recorded/i);
        ui.click('done');
        assert.equal(ui.part('review').hidden, false);
    }
});

test('with the microphone allowed the answer plays back, and the microphone is released after every answer', async () => {
    const stopped = [];
    const revoked = [];
    const made = [];
    const stream = { getTracks: () => [{ stop: () => stopped.push('track') }] };
    class MediaRecorder {
        static isTypeSupported(type) { return type === 'audio/mp4'; }
        constructor(input, settings) { this.settings = settings; this.state = 'inactive'; made.push(this); }
        start() { this.state = 'recording'; }
        stop() { this.state = 'inactive'; this.ondataavailable({ data: { size: 5 } }); this.onstop(); }
    }
    const extra = { MediaRecorder, Blob: class {}, URL: { createObjectURL: () => 'blob:answer', revokeObjectURL: (url) => revoked.push(url) } };

    const ui = page({ nav: { mediaDevices: { getUserMedia: async () => stream } }, extra });
    ui.part('record').checked = true;
    ui.begin();
    await ui.click('start');
    assert.equal(made[0].settings.mimeType, 'audio/mp4');
    assert.match(ui.part('mic').textContent, /recording/i);
    ui.click('done');
    assert.equal(ui.part('playback').src, 'blob:answer');
    assert.equal(ui.part('playback').hidden, false);
    assert.equal(stopped.length, 1);
    ui.click('rate-good');
    assert.equal(ui.part('playback').hidden, true);
    assert.deepEqual(revoked, ['blob:answer']);

    let allow;
    const slow = page({ nav: { mediaDevices: { getUserMedia: () => new Promise((resolve) => { allow = resolve; }) } }, extra });
    slow.part('record').checked = true;
    slow.begin();
    const pending = slow.click('start');
    slow.click('done');
    allow(stream);
    await pending;
    assert.equal(stopped.length, 2, 'permission granted after the answer ended still releases the microphone');
    assert.equal(made.length, 1);
});

test('a draft sent from the intro builder waits under the first question and leaves session storage', () => {
    const session = { 'dyc-practice-intro': 'Hi, I am Asha.' };
    const ui = page({ session });
    assert.deepEqual(session, {});
    ui.begin();
    assert.equal(ui.part('draft').hidden, false);
    assert.equal(ui.part('draft-text').textContent, 'Hi, I am Asha.');
    ui.click('start');
    ui.click('done');
    ui.click('rate-good');
    assert.equal(ui.part('draft').hidden, true);
});

test('a saved plan can be reopened later, and a round can be left part-way', () => {
    const saved = JSON.stringify({ role: 'software', round: 'hr', date: '2027-01-05', results: [RESULTS[1]] });
    const ui = page({ store: { 'dyc-interview-plan-v1': saved } });
    assert.equal(ui.part('saved').hidden, false);
    ui.click('show-saved');
    assert.equal(ui.part('result').hidden, false);
    assert.match(ui.part('plan').textContent, /Why this role/);
    assert.equal(ui.shared.length, 0, 'reopening is not a new result');
    ui.click('restart');
    ui.begin();
    ui.click('quit');
    assert.equal(ui.part('session').hidden, true);
    assert.equal(ui.part('form').hidden, false);
    assert.equal(page({ store: { 'dyc-interview-plan-v1': '{broken' } }).part('saved').hidden, true);
});

test('questions follow the chosen round, and the role round changes with the role', () => {
    const { questionsFor } = load();
    const hr = questionsFor('software', 'hr');
    assert.match(hr[0].q, /tell me about yourself/i);
    assert.deepEqual(questionsFor('business', 'hr'), hr);
    const software = questionsFor('software', 'role');
    const data = questionsFor('data', 'role');
    assert.ok(software.length >= 4 && data.length >= 4);
    assert.ok(!software.some((item) => data.some((other) => other.id === item.id)), 'role questions differ by role');
    for (const role of ['software', 'data', 'business', 'general']) {
        for (const round of ['hr', 'project', 'role']) {
            const list = questionsFor(role, round);
            assert.ok(list.length >= 4, `${role} ${round}`);
            list.forEach((item) => assert.ok(item.q && item.area && item.covers.length >= 3, item.id));
        }
    }
});
