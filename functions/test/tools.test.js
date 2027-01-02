'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const tools = require(path.join(__dirname, '../../tools/tools.js'));

test('intro builder assembles a present-past-future answer from only what the student typed', () => {
    const result = tools.buildIntroAnswer({
        name: ' Asha  Nair ',
        degree: 'B.Tech in Computer Science',
        college: 'NIT Calicut',
        project: 'built an expense tracker in React.',
        strength: 'problem solving',
        role: 'frontend developer',
        goal: 'build fast, accessible interfaces',
    });
    assert.equal(result.ok, true);
    assert.equal(result.text,
        "Hi, I'm Asha Nair, B.Tech in Computer Science from NIT Calicut. "
        + 'Recently, I built an expense tracker in React. That work strengthened my problem solving. '
        + "I'm now looking for frontend developer roles where I can build fast, accessible interfaces.");
    assert.equal(result.words, result.text.split(/\s+/).length);
    assert.equal(result.seconds, Math.round(result.words / 150 * 60));
    assert.equal(result.warnings.length, 1);
    assert.match(result.warnings[0], /about 16 seconds.*45 to 90 seconds/);

    const minimal = tools.buildIntroAnswer({ name: 'Ravi', degree: 'BBA student', project: 'ran a college fest budget', role: 'sales', company: 'a product company' });
    assert.equal(minimal.text, "Hi, I'm Ravi, BBA student. Recently, I ran a college fest budget. I'm now looking for sales roles at a product company.");

    const missing = tools.buildIntroAnswer({ name: 'Ravi', degree: '', project: '  ', role: 'sales' });
    assert.equal(missing.ok, false);
    assert.deepEqual(missing.missing, ['degree', 'project']);

    const long = tools.buildIntroAnswer({ name: 'A', degree: 'B.Com', project: 'x '.repeat(260).trim(), role: 'analyst' });
    assert.match(long.warnings.join(' '), /longer than 90 seconds/);
    const fine = tools.buildIntroAnswer({ name: 'A', degree: 'B.Com', project: 'x '.repeat(150).trim(), role: 'analyst' });
    assert.deepEqual(fine.warnings, []);
});

test('placement planner splits the weeks before a drive into phases and weekly hours', () => {
    const plan = tools.planPlacement({ targetDate: '2027-06-30', today: '2026-12-29', hoursPerWeek: 10 });
    assert.equal(plan.ok, true);
    assert.equal(plan.weeks, 27);
    assert.deepEqual(plan.phases.map((phase) => phase.name),
        ['Foundations', 'Projects and practice', 'Resume and profiles', 'Interviews and applications']);
    let expectedStart = 1;
    for (const phase of plan.phases) {
        assert.equal(phase.startWeek, expectedStart);
        assert.ok(phase.endWeek >= phase.startWeek);
        expectedStart = phase.endWeek + 1;
        assert.equal(phase.focus.reduce((sum, item) => sum + item.hours, 0), 10, phase.name);
    }
    assert.equal(expectedStart - 1, 27);
    assert.equal(plan.phases[0].startDate, '2026-12-29');
    assert.equal(plan.phases[3].endDate, '2027-06-30', 'the plan should end on the target date, not after it');
    assert.equal(plan.phases[1].startDate, new Date(Date.parse('2026-12-29') + (plan.phases[1].startWeek - 1) * 7 * 864e5).toISOString().slice(0, 10));

    const sprint = tools.planPlacement({ targetDate: '2027-01-12', today: '2026-12-29', hoursPerWeek: 14 });
    assert.deepEqual([sprint.ok, sprint.weeks, sprint.phases.length, sprint.phases[0].name], [true, 2, 1, 'Sprint']);
    assert.equal(sprint.phases[0].focus.reduce((sum, item) => sum + item.hours, 0), 14);

    const far = tools.planPlacement({ targetDate: '2029-12-29', today: '2026-12-29', hoursPerWeek: 8 });
    assert.equal(far.weeks, 52);
    assert.match(far.note, /first 52 weeks/);

    assert.equal(tools.planPlacement({ targetDate: '2026-12-01', today: '2026-12-29', hoursPerWeek: 10 }).ok, false);
    assert.equal(tools.planPlacement({ targetDate: '2027-06-30', today: '2026-12-29', hoursPerWeek: 0 }).ok, false);
    assert.equal(tools.planPlacement({ targetDate: 'soon', today: '2026-12-29', hoursPerWeek: 5 }).ok, false);
});

test('rejection quiz maps every answer to a blocker and reports the most likely one', () => {
    assert.equal(tools.REJECTION_QUESTIONS.length, 8);
    const reachable = {};
    for (const question of tools.REJECTION_QUESTIONS) {
        assert.ok(question.options.length >= 3 && question.options.length <= 4, question.id);
        for (const option of question.options) {
            assert.ok(option.blocker === 'ok' || tools.REJECTION_BLOCKERS[option.blocker], `${question.id}: ${option.blocker}`);
            reachable[option.blocker] = (reachable[option.blocker] || 0) + 1;
        }
    }
    for (const [key, blocker] of Object.entries(tools.REJECTION_BLOCKERS)) {
        assert.ok(reachable[key] >= 2, `${key} should be reachable from at least two answers`);
        assert.ok(blocker.title && blocker.steps.length === 3 && /^\/blog\//.test(blocker.link) && /^\/(services\/|#plans)/.test(blocker.service), key);
    }

    const answers = ['introduction', 'introduction', 'ok', 'shortlisting', 'ok', 'nerves', 'ok', 'introduction'];
    const result = tools.diagnoseRejection(answers);
    assert.equal(result.ok, true);
    assert.deepEqual([result.primary, result.secondary], ['introduction', 'shortlisting']);
    assert.deepEqual(result.counts, { shortlisting: 1, introduction: 3, fundamentals: 0, projects: 0, hrfit: 0, nerves: 1 });

    const clear = tools.diagnoseRejection(Array(8).fill('ok'));
    assert.deepEqual([clear.ok, clear.primary, clear.secondary], [true, null, null]);

    assert.deepEqual(tools.diagnoseRejection(['ok', 'nerves']), { ok: false, missing: 6 });
    assert.equal(tools.diagnoseRejection(Array(8).fill('made-up')).ok, false);
});

test('headline generator offers honest LinkedIn headlines within the 220 character limit', () => {
    const result = tools.buildHeadlines({
        status: 'B.Tech CSE student',
        role: 'frontend developer',
        skills: 'React, JavaScript,  CSS\nreact, Accessibility',
        proof: 'Built 3 web apps',
    });
    assert.equal(result.ok, true);
    assert.deepEqual(result.options.map((o) => o.text), [
        'B.Tech CSE student | Seeking frontend developer roles | React · JavaScript · CSS',
        'Aspiring frontend developer | React · JavaScript · CSS | Built 3 web apps',
        'Built 3 web apps | React · JavaScript | Open to frontend developer roles',
    ]);
    for (const o of result.options) assert.equal(o.length, o.text.length);

    const noProof = tools.buildHeadlines({ role: 'data analyst', skills: 'SQL, Excel' });
    assert.deepEqual(noProof.options.map((o) => o.text), [
        'Seeking data analyst roles | SQL · Excel',
        'Aspiring data analyst | SQL · Excel',
        'SQL & Excel for data analyst roles',
    ]);

    const long = tools.buildHeadlines({ role: 'x'.repeat(120), skills: 'y'.repeat(120) });
    assert.ok(long.options.every((o) => o.tooLong === true));
    assert.deepEqual(tools.buildHeadlines({ role: '', skills: 'SQL' }), { ok: false, missing: ['role'] });
    assert.deepEqual(tools.buildHeadlines({ role: 'analyst', skills: ' , ' }), { ok: false, missing: ['skills'] });
});

test('"Rehearse this answer" carries the draft to the practice page, in a new tab or this one', () => {
    const run = ({ popup, blocked }) => {
        const store = new Map();
        const seen = [];
        const win = {
            sessionStorage: {
                setItem: (key, value) => { if (blocked) throw new Error('blocked'); store.set(key, value); },
                removeItem: (key) => store.delete(key),
            },
            open: (url) => { seen.push([url, store.get('dyc-practice-intro')]); return popup; },
            location: { assign: (url) => seen.push(['assign', url, store.get('dyc-practice-intro')]) },
        };
        tools.rehearseIntro(win, 'Hi, I am Asha.');
        return { seen, left: store.size };
    };

    assert.deepEqual(run({ popup: {} }), { seen: [['/tools/interview-practice', 'Hi, I am Asha.']], left: 0 });
    assert.deepEqual(run({ popup: null }).seen.at(-1), ['assign', '/tools/interview-practice', 'Hi, I am Asha.']);
    assert.equal(run({ blocked: true }).seen.at(-1)[1], '/tools/interview-practice', 'practice still opens without the draft');
});

test('workbook answers are saved on this device, come back, and are only cleared on request', () => {
    const store = {};
    const open = ({ confirm = true } = {}) => {
        const el = (extra) => Object.assign({
            listeners: {}, value: '', style: {}, scrollHeight: 90, dataset: {},
            addEventListener(type, fn) { this.listeners[type] = fn; },
        }, extra);
        const fields = [el({ dataset: { wb: 'intro' } }), el({ dataset: { wb: 'p1-role' } })];
        const print = el();
        const clear = el();
        const root = el({
            dataset: { tool: 'workbook' },
            querySelector: (selector) => ({ '[data-print]': print, '[data-clear]': clear }[selector] || null),
            querySelectorAll: () => fields,
        });
        const shared = [];
        tools.initUi({
            querySelector: () => ({ dataset: { toolPage: 'interview-prep-workbook' } }),
            querySelectorAll: () => [root],
            addEventListener() {},
            dispatchEvent: (event) => shared.push(event.detail.data),
        }, {
            CustomEvent: class { constructor(type, init) { this.detail = init.detail; } },
            confirm: () => confirm,
            print() {},
            addEventListener() {},
            localStorage: { getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = value; }, removeItem: (key) => { delete store[key]; } },
        });
        const type = (field, value) => { field.value = value; field.listeners.input(); };
        return { fields, print, clear, shared, type };
    };

    const first = open();
    first.type(first.fields[0], 'My answer');
    assert.equal(first.fields[0].style.height, '90px', 'the box grows so nothing is cut off when printed');
    first.print.listeners.click();
    assert.deepEqual(first.shared, [{ action: 'print' }], 'typed answers are never shared');

    const again = open({ confirm: false });
    assert.deepEqual(again.fields.map((f) => f.value), ['My answer', '']);
    again.clear.listeners.click();
    assert.equal(again.fields[0].value, 'My answer');

    const last = open();
    last.clear.listeners.click();
    assert.deepEqual(open().fields.map((f) => f.value), ['', '']);
});

test('editing an application changes it in place and keeps a date the date box cannot show', () => {
    const element = () => ({
        children: [], listeners: {}, dataset: {}, style: {}, value: '', hidden: false,
        appendChild(child) { this.children.push(child); return child; },
        removeChild(child) { this.children.splice(this.children.indexOf(child), 1); return child; },
        get firstChild() { return this.children[0] || null; },
        setAttribute() {}, focus() {}, scrollIntoView() {},
        addEventListener(type, fn) { this.listeners[type] = fn; },
    });
    const dateInput = () => {
        let value = '';
        return Object.defineProperty(element(), 'value', { get: () => value, set: (next) => { value = /^\d{4}-\d{2}-\d{2}$/.test(next) ? next : ''; } });
    };
    const store = { 'dyc-job-tracker-v1': JSON.stringify([{ company: 'Acme', role: 'Analyst', status: 'Applied', followUp: 'next week' }]) };
    const submit = Object.assign(element(), { textContent: 'Add to my tracker' });
    const form = Object.assign(element(), {
        elements: Object.fromEntries(tools.TRACKER_COLUMNS.map((column) => [column, ['applied', 'followUp'].includes(column) ? dateInput() : element()])),
        querySelector: () => submit,
        reset() { Object.values(this.elements).forEach((field) => { field.value = ''; }); },
    });
    const nodes = { form };
    const root = Object.assign(element(), { dataset: { tool: 'tracker' }, querySelector: (selector) => (nodes[selector] ||= element()) });
    tools.initUi({
        body: element(),
        createElement: element,
        querySelector: () => ({ dataset: { toolPage: 'job-application-tracker' } }),
        querySelectorAll: () => [root],
        addEventListener() {},
        dispatchEvent() {},
    }, {
        CustomEvent: class {},
        localStorage: { getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = value; } },
    });
    const rows = () => JSON.parse(store['dyc-job-tracker-v1']);
    const edit = nodes['[data-out="rows"]'].children[0].children.at(-1).children.find((button) => button.textContent === 'Edit');

    edit.listeners.click();
    assert.equal(form.elements.company.value, 'Acme');
    assert.equal(submit.textContent, 'Save changes');
    form.elements.company.value = 'Acme Ltd';
    form.listeners.submit({ preventDefault() {} });

    assert.equal(rows().length, 1);
    assert.equal(rows()[0].company, 'Acme Ltd');
    assert.equal(rows()[0].followUp, 'next week');
    assert.equal(submit.textContent, 'Add to my tracker');
});

test('dates already saved as day-month-year are read as real dates when the tracker opens', () => {
    assert.deepEqual(tools.readSavedRows('[{"company":"A","applied":"29-12-2026","followUp":"05/01/2027"},{"company":"B","followUp":"next week"}]'), [
        { company: 'A', applied: '2026-12-29', followUp: '2027-01-05' },
        { company: 'B', applied: '', followUp: 'next week' },
    ]);
    assert.deepEqual(tools.readSavedRows('{"not":"a list"}'), []);
    assert.deepEqual(tools.readSavedRows(null), []);
});

test('every writing space in the workbook can be typed into', () => {    const html = fs.readFileSync(path.join(__dirname, '../../tools/interview-prep-workbook.html'), 'utf8');
    const areas = html.match(/<textarea[^>]*>/g) || [];
    const keys = areas.map((tag) => tag.match(/data-wb="([\w-]+)"/)?.[1]);
    assert.ok(areas.length >= 45, `found ${areas.length}`);
    assert.equal(new Set(keys).size, areas.length, 'keys are present and unique');
    assert.doesNotMatch(html, /<div class="wb-lines/);
    for (const tag of areas) {
        const labelled = /aria-label="[^"]{3,}"/.test(tag) || new RegExp(`<label>[^<]*(<strong>[^<]*</strong>[^<]*)?${tag.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(html);
        assert.ok(labelled, `${tag} needs a label`);
    }
    assert.match(html, /data-clear/);
});

test('application tracker exports a spreadsheet-safe CSV, imports it back and finds due follow-ups', () => {
    assert.deepEqual(tools.TRACKER_COLUMNS, ['company', 'role', 'link', 'applied', 'status', 'followUp', 'notes']);
    const rows = [
        { company: 'Acme, Inc.', role: 'Analyst "Grad"', link: 'https://example.com/job', applied: '2026-12-20', status: 'Applied', followUp: '2026-12-27', notes: 'Line one\nLine two' },
        { company: '=HYPERLINK("http://evil.example")', role: '+cmd', link: '', applied: '', status: 'Saved', followUp: '', notes: '@x' },
    ];
    const csv = tools.trackerToCsv(rows);
    const lines = csv.split('\r\n');
    assert.equal(lines[0], 'Company,Role,Link,Date applied,Status,Follow up on,Notes');
    assert.match(csv, /"Acme, Inc\."/);
    assert.match(csv, /"Analyst ""Grad"""/);
    assert.ok(csv.includes("\"'=HYPERLINK(\"\"http://evil.example\"\")\""), 'formula-like cells must be neutralised');
    assert.ok(!/(^|,)=HYPERLINK/m.test(csv));
    assert.deepEqual(tools.parseTrackerCsv('\ufeff' + csv.replace(/\r\n/g, '\n')), rows);

    assert.deepEqual(tools.parseTrackerCsv(''), []);
    const odd = tools.parseTrackerCsv('Company,Role,Status\nFoo,Dev,Not a status\n');
    assert.deepEqual([odd.length, odd[0].company, odd[0].status, odd[0].notes], [1, 'Foo', 'Saved', '']);

    const due = tools.followUpsDue([
        { company: 'A', status: 'Applied', followUp: '2026-12-29' },
        { company: 'B', status: 'Interviewing', followUp: '2026-12-30' },
        { company: 'C', status: 'Rejected', followUp: '2026-12-01' },
        { company: 'D', status: 'Referral asked', followUp: '2026-12-10' },
        { company: 'E', status: 'Applied', followUp: '' },
    ], '2026-12-29');
    assert.deepEqual(due.map((row) => row.company), ['D', 'A']);
});

test('the follow-up message fits the application status and uses only the saved details', () => {
    const row = { company: 'Acme', role: 'Analyst', applied: '2026-12-20', status: 'Applied' };
    const applied = tools.followUpMessage(row);
    assert.match(applied, /^Subject: Following up on my Analyst application/);
    assert.match(applied, /Analyst role at Acme on 20 December 2026/);
    assert.match(applied, /\[Your name\]$/);
    assert.match(tools.followUpMessage({ ...row, applied: '' }), /Analyst role at Acme\./);
    assert.match(tools.followUpMessage({ ...row, status: 'Referral asked' }), /refer/i);
    assert.match(tools.followUpMessage({ ...row, status: 'Interviewing' }), /interview/i);
    for (const status of ['Saved', 'Offer', 'Rejected', 'No response']) assert.equal(tools.followUpMessage({ ...row, status }), '', status);
});

test('the calendar file has one all-day entry per dated item and escapes the text', () => {
    const ics = tools.buildCalendar([{ date: '2027-01-31', title: 'Follow up: Acme, Inc; Analyst', description: 'Line one\nLine two' }, { date: '', title: 'no date' }], '2027-01-02');
    assert.match(ics, /^BEGIN:VCALENDAR\r\nVERSION:2\.0\r\n/);
    assert.match(ics, /END:VEVENT\r\nEND:VCALENDAR\r\n$/);
    assert.equal(ics.match(/BEGIN:VEVENT/g).length, 1);
    assert.match(ics, /\r\nUID:\S+\r\nDTSTAMP:20270102T000000Z\r\nDTSTART;VALUE=DATE:20270131\r\nDTEND;VALUE=DATE:20270201\r\n/);
    assert.match(ics, /\r\nSUMMARY:Follow up: Acme\\, Inc\\; Analyst\r\nDESCRIPTION:Line one\\nLine two\r\n/);
});

test('long calendar lines are folded to 75 bytes and unfold back to the same text', () => {
    const title = 'Foundations: aptitude, fundamentals and ₹ rupee practice '.repeat(4).trim();
    const ics = tools.buildCalendar([{ date: '2027-01-31', title }], '2027-01-02');
    for (const line of ics.split('\r\n')) assert.ok(Buffer.byteLength(line, 'utf8') <= 75, line);
    assert.ok(ics.replace(/\r\n /g, '').includes(`SUMMARY:${title.replace(/,/g, '\\,')}`));
});

test('the tracker describes a pattern only after ten sent applications', () => {
    const rows = (status, count) => Array.from({ length: count }, () => ({ status }));
    assert.equal(tools.trackerHint(rows('Applied', 9).concat(rows('Saved', 5))), '');
    assert.match(tools.trackerHint(rows('Applied', 6).concat(rows('No response', 4))), /^10 applications sent and none is marked Interviewing or Offer\. .*resume/);
    assert.match(tools.trackerHint(rows('Applied', 8).concat(rows('Interviewing', 2))), /^2 of 10 applications are marked Interviewing or Offer\./);
});

test('CSV dates a spreadsheet rewrote as day-month-year become real dates, and other text is kept', () => {
    const [row, other] = tools.parseTrackerCsv('Company,Role,Date applied,Follow up on\r\nA,B,29-12-2026,5/1/2027\r\nC,D,next week,31/02/2027');
    assert.equal(row.applied, '2026-12-29');
    assert.equal(row.followUp, '2027-01-05');
    assert.equal(other.applied, 'next week');
    assert.equal(other.followUp, '31/02/2027');
});

test('calendar reminders cover upcoming follow-ups only, and unreadable dates are never treated as due', () => {
    const row = (company, status, followUp) => ({ company, role: 'Analyst', status, followUp });
    const rows = [
        row('Today', 'Applied', '2027-01-02'), row('Later', 'Referral asked', '2027-01-09'),
        row('Past', 'Applied', '2027-01-01'), row('Closed', 'Rejected', '2027-01-09'), row('Text', 'Applied', '15/30/2027'),
    ];
    const events = tools.followUpEvents(rows, '2027-01-02');
    assert.deepEqual(events.map((event) => [event.date, event.title]), [['2027-01-02', 'Follow up: Today, Analyst'], ['2027-01-09', 'Follow up: Later, Analyst']]);
    assert.deepEqual(tools.followUpsDue(rows, '2027-01-02').map((due) => due.company), ['Past', 'Today']);
});

test('a calendar entry keeps the same ID when the list is reordered, so a second import cannot overwrite another reminder', () => {
    const acme = { date: '2027-01-09', title: 'Follow up: Acme, Analyst' };
    const beta = { date: '2027-01-09', title: 'Follow up: Beta, Analyst' };
    const ids = (events) => tools.buildCalendar(events, '2027-01-02').match(/UID:\S+/g);
    const [first, second] = ids([acme, beta]);
    assert.notEqual(first, second);
    assert.deepEqual(ids([beta, acme]), [second, first]);
});

test('every week of a plan has one task per focus area, with its stage and dates', () => {
    const plan = tools.planPlacement({ targetDate: '2027-06-30', today: '2026-12-29', hoursPerWeek: 10 });
    const weeks = tools.weeklyTasks(plan);
    assert.equal(weeks.length, plan.weeks);
    assert.deepEqual([weeks[0].week, weeks[0].phase, weeks[0].startDate], [1, 'Foundations', '2026-12-29']);
    assert.equal(weeks.at(-1).endDate, '2027-06-30');
    assert.equal(weeks[0].tasks.length, plan.phases[0].focus.length);
    assert.equal(new Set(weeks[0].tasks).size, weeks[0].tasks.length);
    assert.notDeepEqual(weeks[0].tasks, weeks[1].tasks, 'tasks rotate from week to week');
});

test('the chosen field changes the subject, skill and project tasks but not the common ones', () => {
    const plan = tools.planPlacement({ targetDate: '2027-06-30', today: '2026-12-29', hoursPerWeek: 10 });
    const general = tools.weeklyTasks(plan);
    const software = tools.weeklyTasks(plan, 'software');
    const skill = (weeks) => weeks.find((w) => w.phase === 'Projects and practice').tasks.join(' ');
    assert.match(skill(software), /array|string|GitHub/i);
    assert.doesNotMatch(skill(general), /array|GitHub/i);
    assert.equal(software[0].tasks[0], general[0].tasks[0], 'aptitude is common to every field');
    assert.deepEqual(tools.weeklyTasks(plan, 'nonsense'), general);
    Object.keys(tools.FIELDS).forEach((field) => {
        assert.notDeepEqual(tools.weeklyTasks(plan, field), general, field);
    });
});

test('changing only the hours keeps the start date and ticks; a new date or field starts again', () => {
    const saved = { targetDate: '2027-06-30', hoursPerWeek: 10, field: 'software', start: '2026-12-29', done: ['1-0'] };
    const input = { targetDate: '2027-06-30', hoursPerWeek: 20, field: 'software' };
    assert.deepEqual(tools.nextPlanner(saved, input, '2027-02-01'), { ...saved, hoursPerWeek: 20 });
    assert.deepEqual(tools.nextPlanner(saved, { ...input, field: 'data' }, '2027-02-01'), { ...input, field: 'data', start: '2027-02-01', done: [] });
    assert.equal(tools.nextPlanner(saved, { ...input, targetDate: '2027-07-30' }, '2027-02-01').start, '2027-02-01');
    assert.deepEqual(tools.nextPlanner(null, input, '2027-02-01'), { ...input, start: '2027-02-01', done: [] });
});

test('a saved plan is restored only when it is complete and readable', () => {
    const saved = { targetDate: '2027-06-30', hoursPerWeek: 10, field: '', start: '2026-12-29', done: ['1-0'] };
    assert.deepEqual(tools.readPlanner(JSON.stringify(saved)), saved);
    assert.equal(tools.readPlanner(null), null);
    assert.equal(tools.readPlanner('{broken'), null);
    assert.equal(tools.readPlanner('"text"'), null);
    assert.equal(tools.readPlanner(JSON.stringify({ ...saved, start: 'soon' })), null);
    assert.equal(tools.readPlanner(JSON.stringify({ ...saved, hoursPerWeek: 900 })), null);
    assert.deepEqual(tools.readPlanner(JSON.stringify({ ...saved, done: 'all' })).done, []);
});

test('calendar entries cover the current and later weeks, never a past date', () => {
    const plan = tools.planPlacement({ targetDate: '2027-02-28', today: '2026-12-29', hoursPerWeek: 10 });
    const weeks = tools.weeklyTasks(plan);
    const events = tools.planEvents(weeks, '2027-01-07');
    assert.equal(events.length, weeks.length - 1);
    assert.equal(events[0].date, '2027-01-07', 'the week already under way is dated today');
    assert.match(events[0].title, /week 2/i);
    assert.equal(events[0].description, weeks[1].tasks.join('\n'));
    assert.equal(events[1].date, weeks[2].startDate);
});

test('a ticked weekly task is saved on the device and shown again on the next visit', () => {
    const element = () => ({
        children: [], listeners: {}, dataset: {}, style: {}, value: '', hidden: false,
        appendChild(child) { this.children.push(child); return child; },
        removeChild(child) { this.children.splice(this.children.indexOf(child), 1); return child; },
        get firstChild() { return this.children[0] || null; },
        setAttribute() {}, focus() {}, scrollIntoView() {},
        addEventListener(type, fn) { this.listeners[type] = fn; },
    });
    const store = {};
    const open = () => {
        const form = Object.assign(element(), { elements: { target: element(), hours: element(), field: element() }, reset() {} });
        form.elements.hours.value = '10';
        const nodes = { form, '[data-result]': Object.assign(element(), { hidden: true }) };
        const root = Object.assign(element(), { dataset: { tool: 'planner' }, querySelector: (selector) => (nodes[selector] ||= element()) });
        tools.initUi({
            body: element(),
            createElement: element,
            querySelector: () => ({ dataset: { toolPage: 'placement-planner' } }),
            querySelectorAll: () => [root],
            addEventListener() {},
            dispatchEvent() {},
        }, {
            CustomEvent: class {},
            localStorage: { getItem: (key) => store[key] ?? null, setItem: (key, value) => { store[key] = value; } },
        });
        return { form, nodes, firstTask: () => nodes['[data-out="tasks"]'].children[0].children[0] };
    };

    const first = open();
    assert.equal(first.nodes['[data-result]'].hidden, true, 'nothing is shown before a plan exists');
    first.form.elements.target.value = new Date(Date.now() + 100 * 864e5).toISOString().slice(0, 10);
    first.form.listeners.submit({ preventDefault() {} });
    const box = first.firstTask();
    assert.equal(box.checked, false);
    box.checked = true;
    box.listeners.change();

    const again = open();
    assert.equal(again.nodes['[data-result]'].hidden, false);
    assert.equal(again.form.elements.hours.value, 10);
    assert.equal(again.firstTask().checked, true);
    assert.match(again.nodes['[data-out="progress"]'].textContent, /^1 of \d+ tasks done/);
});

test('the About draft is written only from the student\'s own facts', () => {
    const full = tools.buildAbout({ status: 'B.Tech CSE student', role: 'frontend developer', skills: 'React, JavaScript, CSS', work: 'built a library booking app', proof: 'Solved 200 coding problems' });
    assert.equal(full, [
        'B.Tech CSE student. I am aiming for frontend developer roles. My main skills are React, JavaScript and CSS.',
        'Built a library booking app. Solved 200 coding problems.',
        'If you are hiring or can share advice about frontend developer roles, I would be glad to connect.',
    ].join('\n\n'));

    assert.equal(tools.buildAbout({ role: 'data analyst', skills: 'SQL' }), [
        'I am aiming for data analyst roles. My main skill is SQL.',
        'If you are hiring or can share advice about data analyst roles, I would be glad to connect.',
    ].join('\n\n'));

    assert.equal(tools.buildAbout({ role: '', skills: 'SQL' }), '');
});

test('skill ideas follow the role and leave out skills already listed', () => {
    const frontend = tools.skillIdeas('frontend developer', 'React, git');
    assert.ok(frontend.includes('JavaScript'));
    assert.ok(!frontend.includes('React') && !frontend.includes('Git'), 'listed skills are not suggested again');
    assert.ok(tools.skillIdeas('Mechanical design engineer', '').includes('AutoCAD'), 'the branch wins over the word design');
    assert.ok(tools.skillIdeas('Financial analyst', '').includes('Tally'), 'finance wins over the word analyst');
    assert.ok(tools.skillIdeas('data analyst', '').includes('SQL'));
    assert.deepEqual(tools.skillIdeas('astronaut', ''), []);
});

test('the LinkedIn AI prompt carries the student\'s facts and forbids inventing more', () => {
    const prompt = tools.profilePrompt({ status: 'BBA student', role: 'marketing intern', skills: 'Canva, SEO', work: 'ran the college fest page', proof: '' });
    for (const fact of ['marketing intern', 'BBA student', 'Canva, SEO', 'ran the college fest page']) assert.ok(prompt.includes(fact), fact);
    assert.match(prompt, /use only these facts/i);
    assert.match(prompt, /do not invent/i);
    assert.ok(!prompt.includes('Proof'), 'empty fields are left out');
});

test('submitting the headline form also shows an About draft, skill ideas and an AI prompt', () => {
    const element = () => ({
        children: [], listeners: {}, dataset: {}, style: {}, value: '', hidden: false,
        appendChild(child) { this.children.push(child); return child; },
        removeChild(child) { this.children.splice(this.children.indexOf(child), 1); return child; },
        get firstChild() { return this.children[0] || null; },
        setAttribute() {}, focus() {}, scrollIntoView() {},
        addEventListener(type, fn) { this.listeners[type] = fn; },
    });
    const form = Object.assign(element(), { elements: {}, values: { role: 'data analyst', skills: 'SQL', work: '', proof: '', status: '' } });
    const nodes = { form, '[data-result]': Object.assign(element(), { hidden: true }) };
    const root = Object.assign(element(), { dataset: { tool: 'headline' }, querySelector: (selector) => (nodes[selector] ||= element()) });
    const realFormData = global.FormData;
    global.FormData = class { constructor(source) { return Object.entries(source.values); } };
    try {
        tools.initUi({
            body: element(),
            createElement: element,
            querySelector: () => ({ dataset: { toolPage: 'linkedin-headline-generator' } }),
            querySelectorAll: () => [root],
            addEventListener() {},
            dispatchEvent() {},
        }, { CustomEvent: class {} });
        form.listeners.submit({ preventDefault() {} });
        assert.match(nodes['[data-out="about"]'].textContent, /^I am aiming for data analyst roles/);
        assert.match(nodes['[data-out="about-tip"]'].textContent, /project|task/i);
        assert.ok(nodes['[data-out="skills"]'].children.some((item) => item.textContent === 'Excel'));
        assert.equal(nodes['[data-skills]'].hidden, false);
        assert.match(nodes['[data-out="prompt"]'].value, /data analyst/);

        form.values = { role: 'astronaut', skills: 'SQL', work: 'built a rover', proof: '', status: '' };
        form.listeners.submit({ preventDefault() {} });
        assert.equal(nodes['[data-skills]'].hidden, true);
        assert.equal(nodes['[data-out="about-tip"]'].textContent, '');
    } finally {
        global.FormData = realFormData;
    }
});

const fs = require('node:fs');
const ROOT = path.join(__dirname, '../..');
const ORIGIN = 'https://debugyourcareer.in';
const TOOL_SLUGS = [
    'tell-me-about-yourself-builder', 'resume-checklist', 'placement-planner', 'interview-rejection-quiz',
    'linkedin-headline-generator', 'job-application-tracker', 'interview-prep-workbook', 'fresher-resume-template', 'resume-builder',
    'interview-practice',
];
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const decodeEntities = (text) => text.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
const visibleWords = (html) => html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

test('each tool offers its own plan as the first button in the closing box', () => {
    const plans = {
        'resume-builder': 'resume', 'resume-checklist': 'resume', 'fresher-resume-template': 'resume',
        'interview-practice': 'mock', 'tell-me-about-yourself-builder': 'mock', 'interview-prep-workbook': 'mock',
        'interview-rejection-quiz': 'diagnosis', 'job-application-tracker': 'diagnosis',
        'linkedin-headline-generator': 'social', 'placement-planner': 'placement', index: 'diagnosis'
    };
    for (const [slug, plan] of Object.entries(plans)) {
        const cta = read(`tools/${slug}.html`).match(/<div class="blog-cta[^"]*">[\s\S]*?<\/div>/)[0];
        assert.match(cta.match(/<a\b[^>]*>/)[0], new RegExp(`href="/\\?book=${plan}" data-tool-cta="book"`), slug);
    }
});

test('the tools hub and every tool page are complete, honest and search-ready', () => {
    const pages = [{ file: 'tools/index.html', url: `${ORIGIN}/tools/`, hub: true }]
        .concat(TOOL_SLUGS.map((slug) => ({ file: `tools/${slug}.html`, url: `${ORIGIN}/tools/${slug}` })));
    const titles = new Set();
    for (const page of pages) {
        assert.ok(fs.existsSync(path.join(ROOT, page.file)), `${page.file} should exist`);
        const html = read(page.file);
        const title = decodeEntities(html.match(/<title>([^<]*)<\/title>/)?.[1] || '');
        const description = decodeEntities(html.match(/<meta name="description" content="([^"]*)"/)?.[1] || '');
        assert.ok(title.endsWith(' | DebugYourCareer') && title.length <= 70, `${page.file} title: ${title}`);
        assert.ok(!titles.has(title), `${page.file} title should be unique`);
        titles.add(title);
        assert.ok(description.length >= 70 && description.length <= 160, `${page.file} description is ${description.length} characters`);
        assert.ok(html.includes(`<link rel="canonical" href="${page.url}">`), `${page.file} canonical`);
        assert.ok(html.includes(`<meta property="og:url" content="${page.url}">`), `${page.file} og:url`);
        assert.match(html, /<meta name="robots" content="index, follow/);
        assert.equal((html.match(/<h1\b/g) || []).length, 1, `${page.file} should have one h1`);
        assert.match(html, /\/\* canonical-host \*\//);
        assert.doesNotMatch(html, /₹\s*[\d,]+/, `${page.file} should not duplicate admin-managed prices`);
        assert.ok(html.includes('href="/#plans"'), `${page.file} should link to the plans`);
        assert.match(html, /data-tool-cta/, `${page.file} should have a tracked booking call to action`);
        assert.match(html, /href="\/services\/(resume-review|mock-interview)"/, `${page.file} should link a service page`);
        assert.ok((html.match(/href="\/blog\/[a-z0-9-]+"/g) || []).length >= 2, `${page.file} should link related guides`);
        assert.ok(visibleWords(html) >= (page.hub ? 250 : 400), `${page.file} has only ${visibleWords(html)} visible words`);
        assert.match(html, /href="\/tools\/tools\.min\.css\?v=\d+"/);
        assert.match(html, /src="\/tools\/tools\.min\.js\?v=\d+" defer/);
        assert.match(html, /<aside class="author-box"[\s\S]*Jai Rajput[\s\S]*<\/aside>/, `${page.file} should show who is behind the tool`);

        const data = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => JSON.parse(m[1]));
        const webPage = data.find((item) => ['WebPage', 'CollectionPage'].includes(item['@type']));
        assert.equal(webPage?.url, page.url, `${page.file} WebPage url`);
        assert.equal(webPage.isAccessibleForFree, true);
        assert.equal(webPage.publisher?.['@id'], `${ORIGIN}/#business`);
        const crumbs = data.find((item) => item['@type'] === 'BreadcrumbList');
        assert.equal(crumbs?.itemListElement[0].item, `${ORIGIN}/`, `${page.file} breadcrumbs`);
        assert.ok(!data.some((item) => /SoftwareApplication|WebApplication/.test(item['@type'])), 'no app markup without ratings or offers');
        if (!page.hub) assert.match(html, /<main[^>]* data-tool-page="[a-z-]+"/);
    }
});

test('tool assets are built to minified files, load safely and print cleanly', () => {
    for (const [source, minified] of [['tools/tools.css', 'tools/tools.min.css'], ['tools/tools.js', 'tools/tools.min.js']]) {
        assert.ok(fs.existsSync(path.join(ROOT, source)), `${source} should exist`);
        assert.ok(fs.existsSync(path.join(ROOT, minified)), `${minified} should be built`);
        const src = read(source);
        const min = read(minified);
        assert.ok(min.length < src.length * 0.9, `${minified} should be smaller than ${source}`);
        assert.ok(min.split('\n').length < 20, `${minified} should not keep line-by-line formatting`);
    }
    assert.match(JSON.parse(read('package.json')).scripts.build, /tools\/tools\.css tools\/tools\.js/);

    const js = read('tools/tools.js');
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/, 'render user text with textContent only');
    assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon/, 'tools must not send what students type anywhere');

    const css = read('tools/tools.css');
    assert.match(css, /@media print/);
    assert.match(css, /\.no-print[^{]*\{[^}]*display:\s*none/);
    assert.match(css, /\.visually-hidden/);
    assert.match(css, /\.tool-btn[^{]*\{[^}]*min-height:\s*44px/);
    assert.match(css, /\[hidden\][^{]*\{[^}]*display:\s*none\s*!important/);
    assert.match(css, /\.tool-table-wrap\s*\{[^}]*position:\s*relative/, 'the table wrapper must contain the absolutely positioned visually-hidden header');
    assert.match(css, /\.tool-table \.tool-btn[^{]*\{[^}]*white-space:\s*nowrap/, 'row buttons must not wrap mid-word in the narrow actions column');
});

test('downloadable tracker template and resume template are real, usable files', () => {
    const csv = fs.readFileSync(path.join(ROOT, 'downloads/job-application-tracker-template.csv'), 'utf8');
    assert.ok(csv.startsWith('Company,Role,Link,Date applied,Status,Follow up on,Notes'));
    const rows = tools.parseTrackerCsv(csv);
    assert.ok(rows.length >= 1 && rows.length <= 2, 'the template should hold at most an obvious example row');
    assert.match(rows[0].company, /^Example/);
    assert.ok(tools.TRACKER_STATUSES.includes(rows[0].status));

    const docx = path.join(ROOT, 'downloads/fresher-resume-template.docx');
    assert.ok(fs.existsSync(docx), 'the DOCX template should be published');
    const { execFileSync } = require('node:child_process');
    const entries = execFileSync('unzip', ['-Z1', docx], { encoding: 'utf8' }).split('\n');
    assert.ok(entries.includes('word/document.xml') && entries.includes('[Content_Types].xml'), 'DOCX should be a valid Word package');
    const xml = execFileSync('unzip', ['-p', docx, 'word/document.xml'], { encoding: 'utf8', maxBuffer: 5e6 });
    const text = xml.replace(/<w:p[ >]/g, '\n<w:p ').replace(/<[^>]+>/g, '');
    for (const heading of ['SUMMARY', 'EDUCATION', 'PROJECTS', 'SKILLS', 'EXPERIENCE', 'ACHIEVEMENTS']) {
        assert.ok(text.includes(heading), `template should include a ${heading} heading`);
    }
    assert.match(text, /\[Your Name\]/);
    assert.doesNotMatch(xml, /<w:tbl>|<w:drawing>|<w:pict>/, 'no tables, images or text boxes');
    assert.ok(fs.statSync(docx).size < 60 * 1024, 'keep the download small');
    assert.ok(read('tools/fresher-resume-template.html').includes('/downloads/fresher-resume-template.docx'));
    assert.ok(read('tools/job-application-tracker.html').includes('/downloads/job-application-tracker-template.csv'));
});

test('tools are discoverable: sitemap, navigation, homepage, hub and the guides they extend', () => {
    const sitemap = read('sitemap.xml');
    const homepage = read('index.html');
    const hub = read('tools/index.html');
    const blogArticles = fs.readdirSync(path.join(ROOT, 'blog')).filter((f) => f.endsWith('.html') && f !== 'index.html');
    assert.ok(sitemap.includes(`<loc>${ORIGIN}/tools/</loc>`));
    for (const slug of TOOL_SLUGS) {
        const href = `/tools/${slug}`;
        assert.ok(sitemap.includes(`<loc>${ORIGIN}${href}</loc>`), `${slug} in sitemap`);
        assert.ok(homepage.includes(`href="${href}"`), `${slug} linked from homepage`);
        assert.ok(hub.includes(`href="${href}"`), `${slug} linked from the hub`);
        const guides = blogArticles.filter((file) => read(`blog/${file}`).includes(`href="${href}"`));
        assert.ok(guides.length >= 1, `${slug} should be linked from a related guide`);
        const tool = read(`tools/${slug}.html`);
        assert.ok(tool.includes('href="/tools/"'), `${slug} links back to the hub`);
    }
    assert.ok(homepage.includes('href="/tools/"') && read('blog/index.html').includes('href="/tools/"'));

    const navPages = ['index.html', 'blog/index.html', 'services/resume-review.html', 'services/mock-interview.html']
        .concat(blogArticles.map((file) => `blog/${file}`), fs.readdirSync(path.join(ROOT, 'tools')).filter((f) => f.endsWith('.html')).map((f) => `tools/${f}`));
    for (const page of navPages) {
        const nav = read(page).match(/<nav[\s\S]*?<\/nav>/)?.[0] || '';
        assert.match(nav, /href="\/tools\/"[^>]*>Free tools</, `${page} nav should link to the free tools`);
    }
    for (const service of ['services/resume-review.html', 'services/mock-interview.html']) {
        assert.match(read(service), /href="\/tools\/[a-z-]+"/, `${service} should link to a relevant tool`);
    }

    for (const file of blogArticles.filter((f) => /href="\/tools\/[a-z-]+"/.test(read(`blog/${f}`)))) {
        const html = read(`blog/${file}`);
        const modified = html.match(/"dateModified":\s*"(\d{4}-\d{2}-\d{2})"/)?.[1];
        assert.ok(modified >= '2026-12-29', `${file} dateModified should reflect the tool link`);
        assert.ok(sitemap.includes(`<loc>${ORIGIN}/blog/${file.replace(/\.html$/, '')}</loc><lastmod>${modified}</lastmod>`), `${file} sitemap lastmod`);
        const visible = html.match(/<p class="blog-meta">[^<]*Updated (\d+ \w+ \d{4})/)?.[1];
        if (visible) assert.equal(visible, new Date(modified).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }), `${file} visible date`);
    }
});
