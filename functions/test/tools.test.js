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

test('resume self-check counts honest formatting and evidence checks, never an ATS score', () => {
    assert.equal(tools.RESUME_CHECKS.length, 12);
    const ids = tools.RESUME_CHECKS.map((check) => check.id);
    assert.equal(new Set(ids).size, 12);
    for (const check of tools.RESUME_CHECKS) {
        assert.ok(check.text && check.fix && /^\/blog\//.test(check.link), check.id);
    }

    const all = tools.scoreResumeChecklist(ids);
    assert.deepEqual([all.passed, all.total, all.level, all.fixNext.length], [12, 12, 'strong', 0]);

    const close = tools.scoreResumeChecklist(ids.slice(0, 9).concat('not-a-check'));
    assert.deepEqual([close.passed, close.level], [9, 'close']);
    assert.deepEqual(close.fixNext.map((check) => check.id), ids.slice(9));

    const none = tools.scoreResumeChecklist([]);
    assert.deepEqual([none.passed, none.level], [0, 'fix-first']);
    assert.equal(none.fixNext.length, 12);
    assert.doesNotMatch(JSON.stringify(none), /ATS score/i);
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

const fs = require('node:fs');
const ROOT = path.join(__dirname, '../..');
const ORIGIN = 'https://debugyourcareer.in';
const TOOL_SLUGS = [
    'tell-me-about-yourself-builder', 'resume-checklist', 'placement-planner', 'interview-rejection-quiz',
    'linkedin-headline-generator', 'job-application-tracker', 'interview-prep-workbook', 'fresher-resume-template', 'resume-builder',
];
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const decodeEntities = (text) => text.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
const visibleWords = (html) => html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length;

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
