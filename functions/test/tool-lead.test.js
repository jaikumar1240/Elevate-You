'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');

const lead = require(path.join(__dirname, '../../tools/lead.js'));
const { TOOL_SLUGS, TOOL_CONSENT_VERSION } = require(path.join(__dirname, '../lib/validate.js'));

const ROOT = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('the form needs a name, a valid Indian mobile, an email and an explicit tick before anything can be sent', () => {
    const good = { name: ' Asha Nair ', phone: '+91 98765-43210', email: ' Asha@Example.COM ', consent: true };
    const ok = lead.validateForm(good);
    assert.equal(ok.ok, true);
    assert.deepEqual(ok.values, { name: 'Asha Nair', phone: '9876543210', email: 'asha@example.com' });

    const bad = lead.validateForm({ name: 'A', phone: '12345', email: 'nope', consent: false });
    assert.equal(bad.ok, false);
    assert.deepEqual(Object.keys(bad.errors), ['name', 'phone', 'email', 'consent']);

    assert.equal(lead.validateForm({ ...good, consent: 'true' }).errors.consent, 'Tick the box if you want us to contact you.', 'only a real tick counts, never a truthy string');
    assert.equal(lead.validateForm({ ...good, phone: '0 9876543210' }).ok, true, 'a leading 0 is accepted like the booking form');
});

test('the payload carries the exact wording the student agreed to, and only the fields the server expects', () => {
    const form = lead.validateForm({ name: 'Asha Nair', phone: '9876543210', email: 'asha@example.com', consent: true });
    const payload = lead.buildPayload({
        values: form.values, tool: 'resume-builder', data: { template: 'classic', skills: ['SQL'] },
        attribution: { utm_source: 'meta', landing_page: '/tools/resume-builder' }, website: '',
    });
    assert.deepEqual(Object.keys(payload).sort(), ['attribution', 'consent', 'consentText', 'consentVersion', 'data', 'email', 'name', 'phone', 'tool', 'website']);
    assert.deepEqual([payload.consent, payload.consentVersion, payload.consentText], [true, lead.CONSENT_VERSION, lead.CONSENT_TEXT]);
    assert.match(lead.CONSENT_TEXT, /^I am 18 or older and I agree that/, 'children need a parent, which this form cannot verify, so it asks for an adult declaration');
    assert.match(lead.CONSENT_TEXT, /name, mobile number, email/);
    assert.match(lead.CONSENT_TEXT, /details I entered in this tool/);
    assert.match(lead.CONSENT_TEXT, /phone, WhatsApp or email/);
    assert.match(lead.CONSENT_TEXT, /withdraw/);
    assert.deepEqual(payload.data, { template: 'classic', skills: ['SQL'] });

    const bare = lead.buildPayload({ values: form.values, tool: 'placement-planner', data: null, attribution: null, website: '' });
    assert.deepEqual([bare.data, bare.attribution], [{}, {}], 'missing data and attribution are sent as empty objects');
});

test('attribution is the first-touch record when it is still fresh, otherwise what the current visit shows', () => {
    const now = Date.UTC(2026, 11, 29);
    const day = 24 * 60 * 60 * 1000;
    const visit = { search: '?utm_source=meta&utm_medium=paid&fbclid=abc&ignored=1', href: 'https://debugyourcareer.in/tools/resume-builder?utm_source=meta', referrer: 'https://l.facebook.com/' };

    const fresh = { savedAt: now - 3 * day, data: { utm_source: 'google', landing_page: 'https://debugyourcareer.in/', referrer: '', hacked: 'x' } };
    assert.deepEqual(lead.readAttribution({ ...visit, stored: fresh, now }), { utm_source: 'google', landing_page: 'https://debugyourcareer.in/' });

    const expected = { utm_source: 'meta', utm_medium: 'paid', fbclid: 'abc', landing_page: visit.href, referrer: visit.referrer };
    assert.deepEqual(lead.readAttribution({ ...visit, stored: { ...fresh, savedAt: now - 31 * day }, now }), expected, 'a record older than 30 days is ignored');
    assert.deepEqual(lead.readAttribution({ ...visit, stored: null, now }), expected);
    assert.deepEqual(lead.readAttribution({ ...visit, stored: 'garbage', now }), expected);
    assert.deepEqual(lead.readAttribution({ search: '', href: 'https://debugyourcareer.in/tools/', referrer: '', stored: null, now }), { landing_page: 'https://debugyourcareer.in/tools/' });
    assert.equal(lead.readAttribution({ ...visit, search: '?utm_source=' + 'x'.repeat(900), stored: null, now }).utm_source.length, 500);
});

test('submitting sends one JSON POST to the lead endpoint and reports a plain result', async () => {
    const calls = [];
    const reply = (status, body) => async (url, init) => { calls.push({ url, init }); return { status, ok: status >= 200 && status < 300, json: async () => body }; };
    const payload = lead.buildPayload({ values: { name: 'Asha', phone: '9876543210', email: 'a@b.co' }, tool: 'resume-builder', data: {}, attribution: {}, website: '' });

    assert.deepEqual(await lead.submitLead(reply(201, { received: true }), payload), { ok: true });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, '/api/tool-lead');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers['Content-Type'], 'application/json');
    assert.deepEqual(JSON.parse(calls[0].init.body), payload);
    assert.equal(calls[0].init.credentials, 'omit', 'no cookies are sent with a lead');

    assert.deepEqual(await lead.submitLead(reply(400, { error: 'Enter a valid email address' }), payload), { ok: false, error: 'Enter a valid email address' });
    assert.match((await lead.submitLead(reply(429, { error: 'Too many requests. Please try again in a minute.' }), payload)).error, /try again in a minute/);
    assert.match((await lead.submitLead(reply(500, null), payload)).error, /could not send/i);
    assert.match((await lead.submitLead(async () => { throw new TypeError('offline'); }, payload)).error, /could not send.*connection/i);
});

test('the preview shows what will be sent, without the hidden spam-trap field', () => {
    const payload = lead.buildPayload({
        values: { name: 'Asha', phone: '9876543210', email: 'a@b.co' }, tool: 'placement-planner',
        data: { hoursPerWeek: 10 }, attribution: { utm_source: 'meta' }, website: 'bot',
    });
    const preview = JSON.parse(lead.previewText(payload));
    assert.deepEqual(Object.keys(preview), ['name', 'phone', 'email', 'tool', 'data', 'attribution']);
    assert.deepEqual(preview.data, { hoursPerWeek: 10 });
    assert.match(lead.previewText(payload), /\n  "name": "Asha"/, 'readable, indented text');
});

test('the lead card only ever sends what the student chose to send, and renders text safely', () => {
    const js = fs.readFileSync(path.join(__dirname, '../../tools/lead.js'), 'utf8');
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/, 'render user text with textContent only');
    assert.doesNotMatch(js, /sendBeacon|XMLHttpRequest|WebSocket|localStorage\.setItem|document\.cookie/, 'no background sending and nothing stored in the browser');
    assert.equal(js.match(/\/api\/tool-lead/g).length, 1, 'one endpoint, used in one place');
    assert.equal(js.match(/submitLead\(/g).length, 2, 'defined once, called once (from the form submit handler)');
    assert.match(js, /addEventListener\('dyc:tool-output'/, 'the card only appears after a tool has produced something');
    assert.match(js, /addEventListener\('submit'/);
    assert.doesNotMatch(js, /\.checked\s*=\s*true|setAttribute\('checked'|\bchecked\b[^\n]*=\s*"?checked/, 'the consent box starts unticked');
    assert.match(js, /className = 'tool-lead no-print'/, 'the card is never printed with a resume');
    assert.match(js, /gtag\('event', 'tool_lead_submit', \{ tool_name: slug \}\)/, 'analytics learns that a lead was sent, never who it was');
});

test('every tool page loads the built lead card, and the server accepts exactly those tools', () => {
    const pages = fs.readdirSync(path.join(ROOT, 'tools')).filter((file) => file.endsWith('.html') && file !== 'index.html');
    const slugs = pages.map((file) => file.replace(/\.html$/, ''));
    assert.deepEqual([...slugs].sort(), [...TOOL_SLUGS].sort(), 'tools/*.html and TOOL_SLUGS in functions/lib/validate.js must list the same tools');
    for (const slug of slugs) {
        const html = read(`tools/${slug}.html`);
        assert.match(html, new RegExp(`<main[^>]* data-tool-page="${slug}"`), `${slug} reports its own slug to the lead card`);
        assert.match(html, /<script src="\/tools\/lead\.min\.js\?v=\d+" defer><\/script>/, `${slug} loads the lead card`);
        assert.match(html, /<script src="\/tools\/tools\.min\.js\?v=\d+" defer><\/script>[\s\S]*lead\.min\.js/, `${slug} loads the tool before the lead card`);
    }
    assert.doesNotMatch(read('tools/index.html'), /lead\.min\.js/, 'the hub has no tool output to share');
    assert.ok(fs.existsSync(path.join(ROOT, 'tools/lead.min.js')), 'tools/lead.min.js should be built');
    assert.match(JSON.parse(read('package.json')).scripts.build, /tools\/lead\.js/);
    assert.ok(read('tools/lead.min.js').includes(`"${TOOL_CONSENT_VERSION}"`), 'the shipped file asks for the notice version the server requires');
    assert.ok(read('tools/lead.js').includes(`CONSENT_VERSION = '${TOOL_CONSENT_VERSION}'`), 'tools/lead.js and functions/lib/validate.js must change their consent version together');
});

test('only the signed-in admin can read what students shared, and nobody can write it from a browser', () => {
    const rules = read('firestore.rules');
    const block = rules.match(/match \/toolSubmissions\/\{[^}]+\} \{([\s\S]*?)\n    \}/)[1];
    assert.match(block, /allow read: if isAdmin\(\);/);
    assert.doesNotMatch(block, /allow (write|create|update|delete)/);
    assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/, 'everything else stays denied by default');
});

test('the application tracker shares only counts, never company names, links or notes', () => {
    const tools = require(path.join(__dirname, '../../tools/tools.js'));
    const rows = [
        { company: 'Acme Pvt Ltd', role: 'Analyst', link: 'https://acme.example/job', status: 'Applied', notes: 'knows the manager' },
        { company: 'Globex', role: 'Intern', link: '', status: 'Referral asked', notes: '' },
        { company: 'Initech', role: 'SDE', link: '', status: 'Applied', notes: '' },
    ];
    const summary = tools.trackerSummary(rows);
    assert.deepEqual(summary, { applications: 3, byStatus: { Applied: 2, Referral_asked: 1 } });
    assert.doesNotMatch(JSON.stringify(summary), /Acme|Globex|Initech|manager|example/);
    assert.deepEqual(tools.trackerSummary([]), { applications: 0, byStatus: {} });
    assert.ok(Object.keys(summary.byStatus).every((key) => /^[A-Za-z0-9_-]{1,40}$/.test(key)), 'keys the server will keep');
});

test('every tool announces its output to the lead card, with minimal data and only after the student acts', () => {
    const tools = read('tools/tools.js');
    assert.equal(tools.match(/new win\.CustomEvent\('dyc:tool-output'/g).length, 1, 'one announcement helper');
    for (const expected of [
        /share\(\{ inputs: Object\.fromEntries\(new FormData\(form\)\), answer: result\.text \}\)/, // intro
        /share\(\{ checked, passed: result\.passed, total: result\.total \}\)/, // checklist
        /share\(\{ targetDate: form\.elements\.target\.value, hoursPerWeek: Number\(form\.elements\.hours\.value\), weeks: plan\.weeks \}\)/, // planner
        /share\(\{ answers, primary: result\.primary, secondary: result\.secondary \}\)/, // quiz
        /share\(\{ inputs: Object\.fromEntries\(new FormData\(form\)\), options: result\.options\.map/, // headlines
        /share\(trackerSummary\(rows\)\)/, // tracker
        /share\(\{ action: 'print' \}\)/, // workbook
        /share\(\{ downloaded: /, // downloadable templates
    ]) assert.match(tools, expected);
    assert.ok(tools.match(/share\(trackerSummary\(rows\)\)/g).length >= 4, 'tracker shares on add, import, status change and remove, never on page load');

    const builder = read('tools/resume-builder.js');
    assert.equal(builder.match(/new win\.CustomEvent\('dyc:tool-output'/g).length, 1);
    assert.equal(builder.match(/share\('(print|docx|copy)'\)/g).length, 3, 'a resume is offered for sharing only once it has been printed, downloaded or copied');
});

test('the privacy notice is a standalone page that itemises the data, purposes, rights and complaint route', () => {
    assert.ok(fs.existsSync(path.join(ROOT, 'privacy.html')), 'privacy.html should exist so /privacy resolves');
    const html = read('privacy.html');
    assert.match(html, /<link rel="canonical" href="https:\/\/debugyourcareer\.in\/privacy">/);
    assert.match(html, /<meta name="robots" content="index, follow/);
    assert.ok(read('sitemap.xml').includes('<loc>https://debugyourcareer.in/privacy</loc>'), 'privacy is in the sitemap');
    assert.ok(html.includes(`Notice version ${TOOL_CONSENT_VERSION}`), 'the page names the version the consent record refers to');

    const text = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
    for (const slug of TOOL_SLUGS) assert.ok(html.includes(`href="/tools/${slug}"`), `${slug} is listed with what it shares`);
    for (const required of [
        /name, mobile number and email/i, /Razorpay/, /Calendly/, /Google Analytics/, /Meta/, /Firebase/,
        /withdraw/i, /jaikumar1240@gmail\.com/, /\+91 78279 81994/, /Data Protection Board of India/,
        /not sold/i, /18 or older/, /until you ask us to delete/i,
    ]) assert.match(text, required);
    assert.match(text, /never sent to Meta|not sent to Meta/i, 'states plainly that shared tool details do not go to ad platforms');
    assert.match(text, /(do|does) not check/i, 'is honest that the mobile number and email are not verified');
    assert.doesNotMatch(text, /nothing you type leaves|never leaves your browser/i, 'no blanket promise that the opt-in contradicts');
});
