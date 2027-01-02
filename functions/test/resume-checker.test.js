'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const load = () => require(path.join(__dirname, '../../tools/resume-checker.js'));
const ofType = (report, type) => report.findings.filter((finding) => finding.type === type);

// An invented resume with nothing to fix.
const GOOD = `Neha Example
neha.example@mail.test | +91 90000 00000 | linkedin.com/in/neha-example | github.com/neha-example

Summary
Final-year BTech student looking for a junior web developer role.

Education
BTech in Computer Science, Example Institute of Technology, 2027, CGPA 8.1

Skills
JavaScript, React, SQL, Git

Projects
Library booking app | React, Firebase
• Built a seat booking app used by 120 students in our college library
• Reduced double bookings to 0 by adding a locked time-slot check
• Wrote 30 tests for the booking rules and fixed 6 defects before release

Experience
Web intern, Example Studio, June 2026 to July 2026
• Created 5 landing pages for local shops, cutting page load time from 6 seconds to 2`;

test('it names the contact details and sections a resume is missing, without scoring it', () => {
    const { checkResume } = load();
    const good = checkResume(GOOD);
    assert.deepEqual(good.findings, []);
    assert.equal('score' in good, false);

    const bare = checkResume('Asha Example\nI am looking for a job in a good company where I can learn and grow.');
    for (const type of ['missing-email', 'missing-phone', 'missing-linkedin', 'missing-education', 'missing-skills', 'missing-work']) {
        const [finding] = ofType(bare, type);
        assert.ok(finding, type);
        assert.ok(finding.why.length > 15 && finding.fix.length > 15, `${type} says why and how to fix it`);
    }
});

test('it quotes the student’s own weak bullets, joining lines that were wrapped', () => {
    const { checkResume } = load();
    const resume = GOOD.replace('• Built a seat booking app used by 120 students in our college library', [
        '• Responsible for the frontend of the booking app',
        '• Seat booking screens for students of the college',
        '• Developed the login page for the application',
        '• Designed a dashboard that shows every booking for the day and lets the librarian filter it by seat, by floor, by student and by',
        'time slot, and then export the filtered list as a spreadsheet file that the office can print and keep for the monthly review in 2 clicks',
    ].join('\n'));
    const report = checkResume(resume);
    const lines = (type) => ofType(report, type).map((finding) => finding.line);
    assert.deepEqual(lines('vague'), ['Responsible for the frontend of the booking app']);
    assert.deepEqual(lines('no-action'), ['Seat booking screens for students of the college']);
    assert.deepEqual(lines('no-result'), ['Developed the login page for the application']);
    assert.equal(lines('long').length, 1);
    assert.match(lines('long')[0], /^Designed a dashboard .* by time slot, .* in 2 clicks$/);
    assert.equal(report.findings.length, 4, 'one note per line, and good lines are left alone');
});

test('a sentence that wrapped in a resume without bullet points is judged once, not as two lines', () => {
    const { checkResume } = load();
    const plain = GOOD.replace(/^• /gm, '').replace('Built a seat booking app used by 120 students in our college library',
        'Built a seat booking app for our college library that lets students\nbook a seat from their phone and is used by 120 students');
    assert.deepEqual(checkResume(plain).findings, []);
});

test('it flags private details, leftover template text and a resume that is too long or too thin', () => {
    const { checkResume } = load();
    const resume = `${GOOD}
Personal Details
Date of Birth: 01/01/2004
Father's Name: R Example
Marital Status: Single
[Your Project Name]`;
    const report = checkResume(resume);
    assert.deepEqual(ofType(report, 'private-data').map((finding) => finding.line),
        ['Date of Birth: 01/01/2004', "Father's Name: R Example", 'Marital Status: Single']);
    assert.deepEqual(ofType(report, 'placeholder').map((finding) => finding.line), ['[Your Project Name]']);

    assert.equal(ofType(checkResume(`${GOOD}\n${'I like building things with my friends.\n'.repeat(120)}`), 'too-long').length, 1);
    assert.equal(ofType(checkResume('Neha Example\nBTech student'), 'too-short').length, 1);
    assert.equal(ofType(report, 'too-long').length + ofType(report, 'too-short').length, 0);
});

test('against a job post it separates skills you show, skills you only list and skills that are missing', () => {
    const { checkResume } = load();
    assert.equal(checkResume(GOOD).job, null);
    const job = 'We need a junior developer who knows ReactJS, JavaScript and SQL, writes REST APIs in Node.js, and uses Git. Java is a plus. We will go through your code.';
    const resume = GOOD.replace('locked time-slot check', 'locked time-slot check written in JS');
    assert.deepEqual(checkResume(resume, job).job, {
        found: ['JavaScript', 'React'],
        unshown: ['SQL', 'Git'],
        missing: ['Java', 'Node.js', 'REST APIs'],
    });
});

test('the AI prompt carries only the weak lines, without contact details, and forbids invented facts', () => {
    const { checkResume, aiPrompt } = load();
    assert.equal(aiPrompt(checkResume(GOOD)), '');
    const resume = GOOD.replace('• Built a seat booking app used by 120 students in our college library',
        '• Responsible for the site at https://neha.example.test, mail neha.example@mail.test or call +91 90000 00000');
    const prompt = aiPrompt(checkResume(resume));
    assert.match(prompt, /Responsible for the site/);
    assert.match(prompt, /do not invent/i);
    assert.match(prompt, /ask me/i);
    assert.doesNotMatch(prompt, /example\.test|mail\.test|90000|Neha/);
});

test('the shared summary is only counts, never the resume or job post text', () => {
    const { checkResume, shareSummary } = load();
    const resume = GOOD.replace('• Built a seat booking app used by 120 students in our college library', '• Responsible for the frontend of the booking app');
    assert.deepEqual(shareSummary(checkResume(resume, 'Needs React and Docker')), {
        notes: { vague: 1 }, job: { found: 1, unshown: 0, missing: 1 },
    });
    assert.deepEqual(shareSummary(checkResume(GOOD)), { notes: {}, job: null });
});

test('it reads common Indian resume layouts: unspaced +91 numbers, inline and longer headings', () => {
    const { checkResume } = load();
    const resume = GOOD.replace('+91 90000 00000', '+919000000000')
        .replace('Education\n', 'ACADEMIC QUALIFICATIONS :\n')
        .replace('Skills\nJavaScript', 'Technical Skills: JavaScript')
        .replace('Experience\n', 'Internship Experience\n');
    assert.deepEqual(checkResume(resume).findings, []);
    assert.deepEqual(checkResume(resume, 'SQL').job.unshown, ['SQL']);
});

// A tiny DOM: the checker finds its parts by data-rc and builds results with textContent.
function page({ files, win: extra = {} } = {}) {
    class El {
        constructor(tag) { this.tag = tag; this.children = []; this.own = ''; this.attrs = {}; this.value = ''; this.hidden = false; this.on = {}; this.focused = 0; }
        set textContent(value) { this.own = String(value); this.children = []; }
        get textContent() { return this.own + this.children.map((child) => child.textContent).join(' '); }
        appendChild(child) { this.children.push(child); return child; }
        replaceChildren(...nodes) { this.own = ''; this.children = []; nodes.forEach((node) => this.appendChild(node)); }
        setAttribute(name, value) { this.attrs[name] = value; }
        removeAttribute(name) { delete this.attrs[name]; }
        addEventListener(type, handler) { this.on[type] = handler; }
        focus() { this.focused += 1; }
        all(tag) { return this.children.flatMap((child) => [...(child.tag === tag ? [child] : []), ...child.all(tag)]); }
    }
    const parts = {};
    const root = { querySelector: (selector) => (parts[selector.match(/data-rc="([\w-]+)"/)[1]] ||= new El(selector)) };
    const part = (name) => root.querySelector(`[data-rc="${name}"]`);
    ['error', 'result', 'ai'].forEach((name) => { part(name).hidden = true; });
    const shared = [];
    const events = [];
    const doc = {
        createElement: (tag) => new El(tag),
        querySelector: () => root,
        dispatchEvent: (event) => shared.push(event),
    };
    class CustomEvent { constructor(type, init) { this.type = type; Object.assign(this, init); } }
    const win = { CustomEvent, gtag: (...args) => events.push(args), ...extra };
    load().initUi(doc, win, files);
    const submit = () => part('form').on.submit({ preventDefault() {} });
    return { part, shared, events, submit };
}

test('checking pasted text lists what to fix with the student’s own lines, and announces only counts', () => {
    const ui = page();
    ui.submit();
    assert.equal(ui.part('result').hidden, true);
    assert.match(ui.part('error').textContent, /add your resume/i);
    assert.equal(ui.shared.length, 0);

    ui.part('text').value = GOOD.replace('• Built a seat booking app used by 120 students in our college library', '• Responsible for the frontend of the booking app');
    ui.part('job').value = 'Needs React and Docker';
    ui.submit();

    assert.equal(ui.part('result').hidden, false);
    assert.equal(ui.part('error').hidden, true);
    assert.match(ui.part('headline').textContent, /^1 thing to look at$/);
    assert.equal(ui.part('headline').focused, 1, 'keyboard and screen reader users land on the result');
    assert.match(ui.part('findings').textContent, /Vague phrases/);
    assert.match(ui.part('findings').textContent, /Responsible for the frontend of the booking app/);
    assert.match(ui.part('job-match').textContent, /React/);
    assert.match(ui.part('job-match').textContent, /only if you really have[^]*Docker/i);
    assert.equal(ui.part('ai').hidden, false);
    assert.match(ui.part('prompt').value, /do not invent/i);
    assert.deepEqual(ui.shared.map((event) => [event.type, event.detail.data]), [
        ['dyc:tool-output', { notes: { vague: 1 }, job: { found: 1, unshown: 0, missing: 1 } }],
    ]);
    assert.deepEqual(ui.events, [['event', 'tool_result', { tool_name: 'resume-checklist' }]]);
});

test('choosing a file shows the text software reads from it, and an unreadable file explains itself', async () => {
    const answers = [{ text: GOOD }, { error: 'This PDF has a password.' }];
    const ui = page({ files: { readResumeFile: async () => answers.shift() } });
    const choose = async (name) => {
        ui.part('file').files = [{ name }];
        await ui.part('file').on.change();
    };

    await choose('resume.pdf');
    assert.equal(ui.part('text').value, GOOD);
    assert.equal(ui.part('result').hidden, false);
    assert.match(ui.part('status').textContent, /this is the text .*resume\.pdf/i);

    await choose('locked.pdf');
    assert.equal(ui.part('error').textContent, 'This PDF has a password.');
    assert.equal(ui.part('file').attrs['aria-invalid'], 'true');
    assert.equal(ui.part('status').textContent, '');
    assert.equal(ui.part('result').hidden, true, 'results for the earlier file would be misleading');
    assert.equal(ui.part('text').value, '', 'so would its text');
});

test('a resume handed over by the builder is checked once and then removed from the tab', () => {
    const store = new Map([['dyc-check-resume', GOOD]]);
    const sessionStorage = { getItem: (key) => store.get(key) ?? null, removeItem: (key) => store.delete(key) };
    const ui = page({ win: { sessionStorage } });

    assert.equal(ui.part('text').value, GOOD);
    assert.equal(ui.part('result').hidden, false);
    assert.match(ui.part('status').textContent, /from the resume builder/i);
    assert.equal(ui.shared.length, 1);
    assert.equal(store.size, 0);
});

test('the AI prompt can be copied, and a blocked clipboard leaves it selectable with instructions', async () => {
    const copied = [];
    let blocked = false;
    const navigator = { clipboard: { writeText: async (text) => { if (blocked) throw new Error('denied'); copied.push(text); } } };
    const ui = page({ win: { navigator } });
    ui.part('text').value = GOOD.replace('• Built a seat booking app used by 120 students in our college library', '• Responsible for the frontend of the booking app');
    ui.submit();

    await ui.part('copy').on.click();
    assert.deepEqual(copied, [ui.part('prompt').value]);
    assert.match(ui.part('copied').textContent, /copied/i);
    assert.deepEqual(ui.events.at(-1), ['event', 'tool_copy', { tool_name: 'resume-checklist' }]);

    blocked = true;
    await ui.part('copy').on.click();
    assert.match(ui.part('copied').textContent, /select the text/i);
    assert.equal(ui.events.filter((event) => event[1] === 'tool_copy').length, 1);
});

test('the checker page ships the upload form, its result areas and the built scripts in a working order', () => {
    const root = path.join(__dirname, '../..');
    const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
    const html = read('tools/resume-checklist.html');
    const tag = (name) => html.match(new RegExp(`<[a-z]+[^>]*data-rc="${name}"[^>]*>`))?.[0] || '';
    for (const name of ['form', 'file', 'text', 'job', 'status', 'error', 'result', 'headline', 'findings', 'job-match', 'ai', 'prompt', 'copy']) {
        assert.ok(tag(name), `data-rc="${name}"`);
    }
    assert.match(tag('file'), /accept="\.pdf,\.docx"[^>]*aria-describedby=|aria-describedby=[^>]*accept="\.pdf,\.docx"/);
    assert.match(tag('status'), /role="status"/);
    assert.match(tag('error'), /role="alert"[^>]*hidden/);
    assert.match(tag('result'), /hidden/);
    assert.match(tag('headline'), /tabindex="-1"/);
    assert.equal((html.match(/data-tool="/g) || []).length, 1, 'the next-step panel and lead card attach to one tool section');
    assert.match(html, /data-tool="resume-checker"/);

    const order = [...html.matchAll(/<script src="\/tools\/([a-z-]+)\.min\.js\?v=\d+" defer>/g)].map((match) => match[1]);
    assert.deepEqual(order, ['tools', 'lead', 'next-step', 'resume-file', 'resume-checker']);

    const build = JSON.parse(read('package.json')).scripts.build;
    for (const name of ['resume-file', 'resume-checker']) {
        assert.match(build, new RegExp(`tools/${name}\\.js `));
        assert.ok(read(`tools/${name}.min.js`).length < read(`tools/${name}.js`).length, `${name}.min.js is built`);
        assert.doesNotMatch(read(`tools/${name}.js`), /innerHTML|insertAdjacentHTML|fetch\(|XMLHttpRequest|sendBeacon/, `${name} never uploads the resume`);
    }
    assert.match(read('tools/tools.css'), /\.tool-quotes\b/);
    assert.doesNotMatch(html, /12-point|12 checks/i);
});

test('the privacy notice says the checker shares counts, never the resume or job post', () => {
    const line = fs.readFileSync(path.join(__dirname, '../../privacy.html'), 'utf8').match(/<li><a href="\/tools\/resume-checklist">[^\n]*<\/li>/)[0];
    assert.match(line, />Resume checker<\/a>: [^<]*how many/i);
    assert.match(line, /never your resume or the job post/i);
});


