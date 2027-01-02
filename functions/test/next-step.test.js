'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => require(path.join(__dirname, '../../tools/next-step.js'));

test('each result leads to a free next tool and the plan that matches it', () => {
    const { nextStep } = load();
    const route = (tool, data) => {
        const step = nextStep(tool, data);
        assert.ok(step.now.length > 20, `${tool} says what to do now`);
        return [step.free?.href || '', step.plan, step.second || ''];
    };
    assert.deepEqual(route('resume-builder'), ['/tools/resume-checklist', 'resume', '']);
    assert.deepEqual(route('fresher-resume-template'), ['/tools/resume-checklist', 'resume', '']);
    assert.deepEqual(route('resume-checklist'), ['/tools/job-application-tracker', 'resume', '']);
    assert.deepEqual(route('linkedin-headline-generator'), ['/tools/resume-checklist', 'social', '']);
    assert.deepEqual(route('tell-me-about-yourself-builder'), ['/tools/interview-prep-workbook', 'mock', 'prep-pack']);
    assert.deepEqual(route('interview-prep-workbook'), ['/tools/tell-me-about-yourself-builder', 'mock', 'prep-pack']);
    assert.deepEqual(route('placement-planner', { firstTask: 'Aptitude and reasoning' }), ['', 'placement', 'prep-pack']);
    assert.match(nextStep('placement-planner', { firstTask: 'Aptitude and reasoning' }).now, /Aptitude and reasoning/);
    assert.deepEqual(route('interview-practice', { focusAreas: 'SQL, Statistics' }), ['/tools/interview-prep-workbook', 'mock', 'prep-pack']);
    assert.match(nextStep('interview-practice', { focusAreas: 'SQL, Statistics' }).now, /^Practise SQL/);
    assert.doesNotMatch(nextStep('interview-practice', { focusAreas: '' }).now, /undefined|Practise \./);
});

test('the quiz follows the blocker and the tracker follows what is happening to applications', () => {
    const { nextStep } = load();
    const route = (tool, data) => {
        const step = nextStep(tool, data);
        return [step.free.href, step.plan];
    };
    const quiz = (primary) => route('interview-rejection-quiz', { primary });
    assert.deepEqual(quiz('shortlisting'), ['/tools/resume-checklist', 'resume']);
    assert.deepEqual(quiz('introduction'), ['/tools/tell-me-about-yourself-builder', 'mock']);
    assert.deepEqual(quiz('nerves'), ['/tools/tell-me-about-yourself-builder', 'mock']);
    assert.deepEqual(quiz('projects'), ['/tools/interview-prep-workbook', 'mock']);
    assert.deepEqual(quiz('hrfit'), ['/tools/interview-prep-workbook', 'mock']);
    assert.deepEqual(quiz('fundamentals'), ['/tools/placement-planner', 'diagnosis']);
    assert.deepEqual(quiz(null), ['/tools/job-application-tracker', 'mock']);

    const tracker = (applications, byStatus) => route('job-application-tracker', { applications, byStatus });
    assert.deepEqual(tracker(6, { Applied: 4, No_response: 2 }), ['/tools/resume-checklist', 'resume']);
    assert.deepEqual(tracker(3, { Interviewing: 1, Applied: 2 }), ['/tools/tell-me-about-yourself-builder', 'mock']);
    assert.deepEqual(tracker(2, { Applied: 2 }), ['/tools/interview-rejection-quiz', 'diagnosis']);
    assert.deepEqual(tracker(7, { Saved: 6, Applied: 1 }), ['/tools/interview-rejection-quiz', 'diagnosis'], 'saved roles are not applications sent');
    assert.deepEqual(tracker(6, { Rejected: 2, Applied: 4 }), ['/tools/interview-rejection-quiz', 'diagnosis']);
});

test('a resume check with nothing flagged does not ask the student to fix anything', () => {
    const { nextStep } = load();
    assert.match(nextStep('resume-checklist', { notes: { vague: 1 } }).now, /^Fix the first item/);
    assert.doesNotMatch(nextStep('resume-checklist', { notes: {} }).now, /fix/i);
});


// A tiny DOM: enough for the panel to build elements with textContent and be read back.
function page(slug, fetchImpl) {
    class El {
        constructor(tag) { this.tag = tag; this.children = []; this.own = ''; this.attrs = {}; this.parentNode = null; }
        set textContent(value) { this.own = String(value); this.children = []; }
        get textContent() { return this.own + this.children.map((child) => child.textContent).join(' '); }
        appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
        insertBefore(child, before) {
            child.parentNode = this;
            const at = this.children.indexOf(before);
            this.children.splice(at < 0 ? this.children.length : at, 0, child);
            return child;
        }
        replaceChildren(...nodes) { this.own = ''; this.children = []; nodes.forEach((node) => this.appendChild(node)); }
        get nextSibling() { return this.parentNode?.children[this.parentNode.children.indexOf(this) + 1] || null; }
        setAttribute(name, value) { this.attrs[name] = value; }
        getAttribute(name) { return this.attrs[name] ?? null; }
        addEventListener(type, handler) { this[`on${type}`] = handler; }
        all(tag) { return this.children.flatMap((child) => [...(child.tag === tag ? [child] : []), ...child.all(tag)]); }
    }
    const main = new El('main');
    main.setAttribute('data-tool-page', slug);
    const section = main.appendChild(new El('section'));
    const article = main.appendChild(new El('article'));
    const listeners = {};
    const events = [];
    const doc = {
        createElement: (tag) => new El(tag),
        querySelector: (selector) => (selector === 'main[data-tool-page]' ? main : selector === '[data-tool]' ? section : null),
        addEventListener: (type, handler) => { listeners[type] = handler; },
    };
    const win = { fetch: fetchImpl, gtag: (...args) => events.push(args) };
    const show = async (data) => {
        listeners['dyc:tool-output']({ detail: { data } });
        await new Promise((resolve) => setImmediate(resolve));
        return main.children.filter((child) => child !== section && child !== article);
    };
    return { doc, win, main, section, article, show, events };
}

const catalog = (overrides = {}) => async () => ({
    ok: true,
    json: async () => ({
        checkoutEnabled: true,
        buttonLabels: { plan: 'Book this session' },
        plans: [
            { id: 'mock', name: 'Mock Interview', price: 349, period: '/ session' },
            { id: 'prep-pack', name: 'Interview Prep Pack', price: 799, period: '/ pack' },
        ],
        ...overrides,
    }),
});

test('after a result, one panel shows the free tool and the plan with its live price', async () => {
    const { initUi } = load();
    const calls = [];
    const fixture = page('tell-me-about-yourself-builder', async (url) => { calls.push(url); return catalog()(); });
    initUi(fixture.doc, fixture.win);
    assert.equal(fixture.main.children.length, 2, 'nothing before the student has a result');
    assert.equal(calls.length, 0, 'the catalog is not fetched until it is needed');

    const [panel, ...others] = await fixture.show({ answer: 'private answer' });
    assert.equal(others.length, 0);
    assert.equal(fixture.main.children[1], panel, 'directly below the tool');
    assert.deepEqual(panel.all('a').map((a) => a.href), ['/tools/interview-prep-workbook', '/?book=mock', '/?book=prep-pack']);
    assert.match(panel.textContent, /Mock Interview/);
    assert.match(panel.textContent, /₹349 \/ session/);
    assert.match(panel.textContent, /Book this session/);
    assert.doesNotMatch(panel.textContent, /private answer/);

    assert.deepEqual(await fixture.show({ answer: 'changed' }), [panel], 'one panel, however often the result changes');
    assert.deepEqual(calls, ['/api/catalog']);
});

test('with no bookable plan the panel links to the plans without quoting any price', async () => {
    const { initUi } = load();
    const cases = {
        'checkout paused': catalog({ checkoutEnabled: false }),
        'plan removed': catalog({ plans: [] }),
        'catalog down': async () => { throw new TypeError('offline'); },
    };
    for (const [name, fetchImpl] of Object.entries(cases)) {
        const fixture = page('tell-me-about-yourself-builder', fetchImpl);
        initUi(fixture.doc, fixture.win);
        const [panel] = await fixture.show({});
        assert.deepEqual(panel.all('a').map((a) => a.href), ['/tools/interview-prep-workbook', '/#plans'], name);
        assert.doesNotMatch(panel.textContent, /₹/, name);
    }
});

test('analytics learns which next step was chosen, never what the student entered', async () => {
    const { initUi } = load();
    const fixture = page('tell-me-about-yourself-builder', catalog());
    initUi(fixture.doc, fixture.win);
    const [panel] = await fixture.show({ inputs: { name: 'Asha' }, answer: 'private answer' });
    for (const anchor of panel.all('a')) anchor.onclick();
    assert.deepEqual(fixture.events, [
        ['event', 'tool_next_step', { tool_name: 'tell-me-about-yourself-builder', step: 'tool' }],
        ['event', 'tool_next_step', { tool_name: 'tell-me-about-yourself-builder', step: 'plan', plan_id: 'mock' }],
        ['event', 'tool_next_step', { tool_name: 'tell-me-about-yourself-builder', step: 'second_plan', plan_id: 'prep-pack' }],
    ]);
});

test('every tool page ships the next-step panel, placed above the lead card, and the planner names its first area', () => {
    const root = path.join(__dirname, '../..');
    const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
    const slugs = fs.readdirSync(path.join(root, 'tools')).filter((file) => file.endsWith('.html') && file !== 'index.html');
    for (const file of slugs) {
        assert.ok(load().nextStep(file.replace(/\.html$/, ''), {}), `${file} has a next step`);
        assert.match(read(`tools/${file}`), /lead\.min\.js\?v=\d+" defer><\/script>\s*<script src="\/tools\/next-step\.min\.js\?v=\d+" defer>/, file);
    }
    assert.match(JSON.parse(read('package.json')).scripts.build, /tools\/next-step\.js/);
    assert.ok(read('tools/next-step.min.js').includes('tool_next_step'), 'the built file is committed with its source');
    assert.match(read('tools/tools.js'), /\{ firstTask: plan\.phases\[0\]\.focus\[0\]\.area \}/);
    assert.match(read('tools/tools.css'), /\.tool-nextstep\b/);
});
