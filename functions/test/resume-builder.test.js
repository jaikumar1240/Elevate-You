'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rb = require(path.join(__dirname, '../../tools/resume-builder.js'));
const ROOT = path.join(__dirname, '../..');
const ORIGIN = 'https://debugyourcareer.in';
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

test('bullets and skills are parsed from the free text students type', () => {
    assert.deepEqual(
        rb.bulletsFromText('- Built a REST API\n• Cut load time by 30%\n\n  * Led a team of 4  \nPlain line'),
        ['Built a REST API', 'Cut load time by 30%', 'Led a team of 4', 'Plain line'],
    );
    assert.equal(rb.bulletsFromText('x'.repeat(400))[0].length, 300);
    assert.equal(rb.bulletsFromText(Array.from({ length: 15 }, (_, i) => `Point ${i}`).join('\n')).length, 10);
    assert.deepEqual(rb.bulletsFromText('ok\u0000\u0007 text'), ['ok text'], 'control characters are removed');

    assert.deepEqual(rb.skillGroupsFromText('Languages: Java, Python, java\nTools: Git; Docker\nSQL\nExcel'), [
        { label: 'Languages', items: ['Java', 'Python'] },
        { label: 'Tools', items: ['Git', 'Docker'] },
        { label: '', items: ['SQL', 'Excel'] },
    ]);
    assert.deepEqual(rb.skillGroupsFromText('Java, Python, SQL'), [{ label: '', items: ['Java', 'Python', 'SQL'] }]);
    assert.deepEqual(rb.skillGroupsFromText('Empty label:   \n  \n'), []);
});

test('validation blocks only what would make the resume unusable and warns about the rest', () => {
    const good = {
        name: 'Asha Nair', email: 'asha@example.com', skills: 'Java',
        education: [{ school: 'NIT Calicut', degree: 'B.Tech' }], projects: [{ name: 'Tracker', bullets: 'Built it' }],
    };
    assert.deepEqual(rb.validateResume(good), { errors: [], warnings: [] });
    assert.deepEqual(rb.validateResume(Object.assign({}, good, { email: '', phone: '+91 98765 43210' })).errors, []);

    const none = rb.validateResume({ name: ' ', education: [], projects: [], experience: [] });
    assert.equal(none.errors.length, 2);
    assert.match(none.errors.join(' '), /full name/);
    assert.match(none.errors.join(' '), /email or phone/);

    const bad = rb.validateResume({
        name: '', email: 'asha@', linkedin: 'javascript:alert(1)', summary: 'x'.repeat(500),
        projects: [{ name: 'P', bullets: 'y'.repeat(260) }],
    });
    assert.equal(bad.errors.length, 2);
    assert.match(bad.errors.join(' '), /valid email/);
    assert.doesNotMatch(bad.errors.join(' '), /email or phone/, 'a mistyped email is reported once');
    assert.equal(bad.warnings.length, 5);
    assert.match(bad.warnings.join('\n'), /LinkedIn link.*not a valid web address/);
    assert.match(bad.warnings.join('\n'), /summary.*shorter/);
    assert.match(bad.warnings.join('\n'), /longer than 250 characters/);
    assert.match(bad.warnings.join('\n'), /education/);
    assert.match(bad.warnings.join('\n'), /skills/);

    const fresh = rb.validateResume({ name: 'A', email: 'a@b.co', education: [{ school: 'X' }], skills: 'Excel' });
    assert.match(fresh.warnings.join(' '), /project or internship/);
});

test('links, emails and phone numbers are accepted only in safe, clickable forms', () => {
    assert.deepEqual(rb.safeUrl('linkedin.com/in/asha-nair/'), { href: 'https://linkedin.com/in/asha-nair/', text: 'linkedin.com/in/asha-nair' });
    assert.deepEqual(rb.safeUrl(' https://www.github.com/asha '), { href: 'https://www.github.com/asha', text: 'github.com/asha' });
    assert.deepEqual(rb.safeUrl('asha.dev'), { href: 'https://asha.dev/', text: 'asha.dev' });
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'data:text/html,hi', 'mailto:a@b.co', 'ftp://x.com', 'not a url', 'localhost', 'https://user:pw@evil.com', '', '   ', `https://x.com/${'a'.repeat(250)}`]) {
        assert.equal(rb.safeUrl(bad), null, `should reject ${bad.slice(0, 30)}`);
    }

    assert.equal(rb.isEmail('asha@example.com'), true);
    for (const bad of ['asha@', 'asha@example', 'a b@example.com', '@example.com', '']) assert.equal(rb.isEmail(bad), false, bad);

    assert.equal(rb.phoneHref('+91 98765-43210'), 'tel:+919876543210');
    assert.equal(rb.phoneHref('(0484) 234 5678'), 'tel:04842345678');
    assert.equal(rb.phoneHref('12345'), null);
    assert.equal(rb.phoneHref('call me maybe'), null);
});

const FULL = {
    name: ' Asha  Nair ', headline: 'Aspiring Frontend Developer', email: 'asha@example.com', phone: '+91 98765 43210',
    location: 'Kochi, Kerala', linkedin: 'linkedin.com/in/asha', github: 'javascript:alert(1)', website: '',
    summary: ' Final-year student who builds accessible web apps. ',
    education: [
        { school: 'NIT Calicut', degree: 'B.Tech, Computer Science', dates: '2022 – 2026', score: 'CGPA 8.4/10', details: 'Coursework: DSA, DBMS' },
        { school: '', degree: '', dates: '2020' },
    ],
    projects: [{ name: 'Expense Tracker', stack: 'React, Node.js', link: 'github.com/asha/tracker', dates: '2025', bullets: '- Built a budget dashboard\n- Cut load time by 30%' }],
    experience: [{ company: 'Acme Labs', role: 'Frontend Intern', location: 'Remote', dates: 'Jun – Aug 2025', bullets: '' }],
    skills: 'Languages: JavaScript, Python',
    certifications: 'AWS Cloud Practitioner\n',
    achievements: '',
};

test('the resume model keeps only what the student entered, cleaned and in a fixed order', () => {
    const model = rb.buildResumeModel(FULL);
    assert.equal(model.name, 'Asha Nair');
    assert.equal(model.headline, 'Aspiring Frontend Developer');
    assert.deepEqual(model.contacts.map((c) => c.type), ['email', 'phone', 'location', 'linkedin'], 'an invalid GitHub link is dropped');
    assert.deepEqual(model.contacts.map((c) => c.href), ['mailto:asha@example.com', 'tel:+919876543210', null, 'https://linkedin.com/in/asha']);
    assert.equal(model.contacts[3].text, 'linkedin.com/in/asha');
    assert.deepEqual(model.sections.map((s) => s.id), ['summary', 'education', 'skills', 'projects', 'experience', 'certifications']);

    const [summary, education, skills, projects, experience, certs] = model.sections;
    assert.equal(summary.text, 'Final-year student who builds accessible web apps.');
    assert.deepEqual(education.entries, [{ title: 'NIT Calicut', subtitle: 'B.Tech, Computer Science', dates: '2022 – 2026', extra: 'CGPA 8.4/10', link: null, bullets: ['Coursework: DSA, DBMS'] }]);
    assert.deepEqual(skills.groups, [{ label: 'Languages', items: ['JavaScript', 'Python'] }]);
    assert.deepEqual(projects.entries[0], {
        title: 'Expense Tracker', subtitle: 'React, Node.js', dates: '2025', extra: '',
        link: { href: 'https://github.com/asha/tracker', text: 'github.com/asha/tracker' }, bullets: ['Built a budget dashboard', 'Cut load time by 30%'],
    });
    assert.deepEqual(experience.entries[0], { title: 'Acme Labs', subtitle: 'Frontend Intern', dates: 'Jun – Aug 2025', extra: 'Remote', link: null, bullets: [] });
    assert.deepEqual(certs.items, ['AWS Cloud Practitioner']);
    assert.equal(model.sections.find((s) => s.id === 'education').title, 'Education');

    const many = rb.buildResumeModel({ name: 'A', education: Array.from({ length: 9 }, (_, i) => ({ school: `School ${i}` })) });
    assert.equal(many.sections[0].entries.length, 5, 'entries are capped');
    assert.deepEqual(rb.buildResumeModel({ name: 'A' }).sections, []);
});

test('an empty form is recognised so the preview can show a clearly labelled sample', () => {
    assert.equal(rb.isBlank({}), true);
    assert.equal(rb.isBlank({ name: ' ', education: [{ school: '', degree: '' }], projects: [{}], skills: '\n' }), true);
    assert.equal(rb.isBlank({ summary: 'Hello' }), false);
    assert.equal(rb.isBlank({ education: [{ degree: 'B.Com' }] }), false);
    assert.equal(rb.isBlank(FULL), false);
});

test('every template has honest metadata, a complete section order and a safe fallback', () => {
    const ids = rb.TEMPLATES.map((t) => t.id);
    assert.ok(ids.length >= 12, 'offer the popular styles: classic, harvard, plain ATS, modern, minimal, professional, compact, developer, skills-first, creative, executive, timeline, two-column');
    assert.equal(new Set(ids).size, ids.length, 'ids are unique');
    for (const id of ['classic', 'harvard', 'ats-plain', 'modern', 'minimal', 'professional', 'compact', 'developer', 'skills-first', 'creative', 'executive', 'timeline', 'sidebar']) {
        assert.ok(ids.includes(id), `${id} template`);
    }
    for (const t of rb.TEMPLATES) {
        assert.match(t.id, /^[a-z]+(-[a-z]+)*$/);
        assert.ok(t.name.length >= 3 && t.blurb.length >= 30 && t.bestFor.length >= 10, `${t.id} copy`);
        assert.ok(t.columns === 1 || t.columns === 2, `${t.id} columns`);
        assert.equal(typeof t.colour, 'boolean');
        assert.deepEqual([...t.order].sort(), [...rb.DEFAULT_ORDER].sort(), `${t.id} order lists every section once`);
        if (t.columns === 2) assert.ok(t.side.length && t.side.every((id) => t.order.includes(id)), `${t.id} side sections`);
        else assert.equal(t.side, undefined);
    }
    assert.equal(rb.TEMPLATES.filter((t) => t.columns === 2).map((t) => t.id).join(), 'sidebar', 'only the sidebar layout is two-column');
    const harvard = rb.templateById('harvard').order;
    assert.ok(harvard.indexOf('education') < harvard.indexOf('experience') && harvard.indexOf('experience') < harvard.indexOf('projects'), 'Harvard style: education, then experience, then projects');
    assert.equal(rb.templateById('skills-first').order.slice(0, 3).join(), 'summary,skills,projects');
    assert.equal(rb.templateById('does-not-exist').id, 'classic');
    assert.equal(rb.templateById(undefined).id, 'classic');
});

test('sections are arranged per template, with the sidebar layout splitting them in two', () => {
    const model = rb.buildResumeModel(FULL);
    const single = rb.arrangeSections(model, rb.templateById('skills-first'));
    assert.deepEqual(single.main.map((s) => s.id), ['summary', 'skills', 'projects', 'education', 'experience', 'certifications']);
    assert.deepEqual(single.side, []);

    const two = rb.arrangeSections(model, rb.templateById('sidebar'));
    assert.deepEqual(two.side.map((s) => s.id), ['skills', 'certifications']);
    assert.deepEqual(two.main.map((s) => s.id), ['summary', 'education', 'projects', 'experience']);
});

test('plain text output is clean enough to paste into a job portal form', () => {
    assert.equal(rb.resumeToPlainText(rb.buildResumeModel(FULL)), [
        'ASHA NAIR',
        'Aspiring Frontend Developer',
        'asha@example.com | +91 98765 43210 | Kochi, Kerala | linkedin.com/in/asha',
        '',
        'SUMMARY',
        'Final-year student who builds accessible web apps.',
        '',
        'EDUCATION',
        'NIT Calicut - B.Tech, Computer Science (2022 – 2026) | CGPA 8.4/10',
        '- Coursework: DSA, DBMS',
        '',
        'SKILLS',
        'Languages: JavaScript, Python',
        '',
        'PROJECTS',
        'Expense Tracker - React, Node.js (2025) | github.com/asha/tracker',
        '- Built a budget dashboard',
        '- Cut load time by 30%',
        '',
        'EXPERIENCE',
        'Acme Labs - Frontend Intern (Jun – Aug 2025) | Remote',
        '',
        'CERTIFICATIONS',
        '- AWS Cloud Practitioner',
        '',
    ].join('\n'));
    assert.equal(rb.resumeToPlainText(rb.buildResumeModel({ name: 'Ravi', email: 'ravi@example.com' }), rb.templateById('developer')), 'RAVI\nravi@example.com\n');
});

function readZip(bytes) {
    const buf = Buffer.from(bytes);
    const eocd = buf.length - 22;
    assert.equal(buf.readUInt32LE(eocd), 0x06054b50, 'ends with an end-of-central-directory record');
    const count = buf.readUInt16LE(eocd + 10);
    let p = buf.readUInt32LE(eocd + 16);
    const files = {};
    for (let i = 0; i < count; i += 1) {
        assert.equal(buf.readUInt32LE(p), 0x02014b50);
        const nameLength = buf.readUInt16LE(p + 28);
        const name = buf.toString('utf8', p + 46, p + 46 + nameLength);
        const local = buf.readUInt32LE(p + 42);
        assert.equal(buf.readUInt32LE(local), 0x04034b50);
        const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
        const size = buf.readUInt32LE(p + 24);
        files[name] = { method: buf.readUInt16LE(p + 10), crc: buf.readUInt32LE(p + 16), data: buf.subarray(start, start + size) };
        p += 46 + nameLength + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    }
    return files;
}

test('the Word export is a real DOCX package with escaped text and editable bullets', () => {
    assert.equal(rb.crc32(new TextEncoder().encode('123456789')), 0xCBF43926, 'standard CRC-32 check value');

    const files = readZip(rb.buildDocx(rb.buildResumeModel(FULL), { accent: '#1f3a5f' }));
    assert.deepEqual(Object.keys(files).sort(), ['[Content_Types].xml', '_rels/.rels', 'word/_rels/document.xml.rels', 'word/document.xml', 'word/numbering.xml', 'word/styles.xml']);
    for (const [name, file] of Object.entries(files)) {
        assert.equal(file.method, 0, `${name} is stored`);
        assert.equal(rb.crc32(file.data), file.crc, `${name} CRC`);
    }
    const xml = files['word/document.xml'].data.toString('utf8');
    for (const text of ['Asha Nair', 'asha@example.com', 'Education', 'NIT Calicut', 'CGPA 8.4/10', 'Expense Tracker', 'Cut load time by 30%', 'Languages: ', 'AWS Cloud Practitioner']) {
        assert.ok(xml.includes(text), `document should contain ${text}`);
    }
    assert.ok((xml.match(/<w:numPr>/g) || []).length >= 4, 'bullets use real Word list numbering');
    assert.ok(xml.indexOf('Education') < xml.indexOf('Expense Tracker') && xml.indexOf('Skills') < xml.indexOf('Expense Tracker'), 'default section order');
    assert.match(files['word/styles.xml'].data.toString('utf8'), /w:color w:val="1F3A5F"/);

    const nasty = rb.buildResumeModel({ name: 'A & B <script>"x"\u0001', email: 'a@b.co', projects: [{ name: "O'Neil & <Co>", bullets: '1 < 2 && 3 > 2' }] });
    const nastyXml = readZip(rb.buildDocx(nasty, { accent: 'red;background:url(x)' }));
    const escaped = nastyXml['word/document.xml'].data.toString('utf8');
    assert.ok(escaped.includes('A &amp; B &lt;script&gt;&quot;x&quot;'));
    assert.ok(escaped.includes('1 &lt; 2 &amp;&amp; 3 &gt; 2'));
    assert.doesNotMatch(escaped, /<script|\u0001/);
    assert.match(nastyXml['word/styles.xml'].data.toString('utf8'), /w:color w:val="1F3A5F"/, 'an unsafe accent falls back to the default');
});

test('the Word export sets its font on the Normal style too, for viewers that ignore document defaults', () => {
    const styles = readZip(rb.buildDocx(rb.buildResumeModel(FULL), { accent: '#1f3a5f' }))['word/styles.xml'].data.toString('utf8');
    const normal = styles.match(/<w:style [^>]*w:styleId="Normal">[\s\S]*?<\/w:style>/)[0];
    assert.match(normal, /<w:rFonts w:ascii="Arial" w:hAnsi="Arial"/, 'phone previewers and Quick Look would otherwise fall back to a serif font');
    assert.match(normal, /<w:sz w:val="20"\/>/);
});

function fakeDocument() {
    class El {
        constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.className = ''; this.textContent = ''; this.vars = {}; this.style = { setProperty: (k, v) => { this.vars[k] = v; } }; }
        appendChild(child) { this.children.push(child); return child; }
        setAttribute(key, value) { this.attrs[key] = value; }
    }
    return { createElement: (tag) => new El(tag) };
}
const walk = (el, fn) => { fn(el); el.children.forEach((child) => walk(child, fn)); };
const collect = (el, pred) => { const found = []; walk(el, (node) => { if (pred(node)) found.push(node); }); return found; };
const hasClass = (el, name) => el.className.split(/\s+/).includes(name);

test('decorative previews are hidden from assistive technology and cannot take keyboard focus', () => {
    const node = fakeDocument().createElement('div');
    rb.markDecorative(node);
    assert.equal(node.attrs['aria-hidden'], 'true');
    assert.equal(node.attrs.inert, '', 'inert stops the sample resume links in each thumbnail becoming extra Tab stops');
});

test('the renderer builds each template as safe DOM, in one or two columns', () => {
    const doc = fakeDocument();
    const model = rb.buildResumeModel(FULL);
    const root = rb.renderResume(doc, model, rb.templateById('modern'), '#0f766e');
    assert.equal(root.className, 'rb-doc rb-t-modern rb-layout-single');
    assert.equal(root.vars['--rb-accent'], '#0f766e');
    assert.equal(collect(root, (n) => n.tag === 'h1').map((n) => n.textContent).join(), 'Asha Nair');
    assert.deepEqual(collect(root, (n) => n.tag === 'h2').map((n) => n.textContent), ['Summary', 'Education', 'Skills', 'Projects', 'Experience', 'Certifications']);
    assert.equal(collect(root, (n) => hasClass(n, 'rb-entry')).length, 3);
    assert.equal(collect(root, (n) => n.tag === 'li' && hasClass(n, 'rb-bullet')).length, 4);
    assert.equal(collect(root, (n) => hasClass(n, 'rb-skill-label'))[0].textContent, 'Languages: ');

    const links = collect(root, (n) => n.tag === 'a');
    assert.deepEqual(links.map((n) => n.attrs.href), ['mailto:asha@example.com', 'tel:+919876543210', 'https://linkedin.com/in/asha', 'https://github.com/asha/tracker']);
    assert.ok(links.every((n) => n.attrs.rel === 'noopener noreferrer'));

    const unsafe = rb.renderResume(doc, rb.buildResumeModel({ name: '<img src=x onerror=alert(1)>', email: 'a@b.co', summary: '<b>bold</b>' }), rb.templateById('classic'), 'red;background:url(x)');
    assert.equal(collect(unsafe, (n) => n.tag === 'h1')[0].textContent, '<img src=x onerror=alert(1)>', 'user text is set as text, never as HTML');
    assert.equal(unsafe.vars['--rb-accent'], rb.DEFAULT_ACCENT, 'an unsafe accent is replaced');

    const two = rb.renderResume(doc, model, rb.templateById('sidebar'), rb.DEFAULT_ACCENT);
    assert.equal(two.className, 'rb-doc rb-t-sidebar rb-layout-side');
    assert.deepEqual(two.children.map((c) => c.className), ['rb-side', 'rb-main']);
    assert.deepEqual(collect(two.children[0], (n) => n.tag === 'h2').map((n) => n.textContent), ['Skills', 'Certifications']);
    assert.ok(collect(two.children[0], (n) => hasClass(n, 'rb-contacts')).length === 1, 'contact details sit in the sidebar');
    assert.equal(collect(two.children[1], (n) => n.tag === 'h1').length, 1, 'the name sits in the main column');
    assert.deepEqual(collect(two.children[1], (n) => n.tag === 'h2').map((n) => n.textContent), ['Summary', 'Education', 'Projects', 'Experience']);
});

test('"Check this resume" hands the text to the checker in a new tab, or this one if pop-ups are blocked', () => {
    const run = ({ popup, blocked }) => {
        const store = new Map();
        const seen = [];
        const win = {
            sessionStorage: {
                setItem: (key, value) => { if (blocked) throw new Error('blocked'); store.set(key, value); },
                removeItem: (key) => store.delete(key),
            },
            open: (url, target) => { seen.push(['open', url, target, store.get('dyc-check-resume')]); return popup; },
            location: { assign: (url) => seen.push(['assign', url, store.get('dyc-check-resume')]) },
        };
        return { opened: rb.openInChecker(win, 'My resume'), seen, left: store.size };
    };

    assert.deepEqual(run({ popup: {} }), { opened: true, seen: [['open', '/tools/resume-checklist', '_blank', 'My resume']], left: 0 });
    assert.deepEqual(run({ popup: null }).seen.at(-1), ['assign', '/tools/resume-checklist', 'My resume'], 'the text stays for this tab to read');
    assert.deepEqual(run({ blocked: true }), { opened: false, seen: [], left: 0 });
    assert.match(read('tools/resume-builder.html'), /data-rb-action="check"/);
});

test('saved drafts and download names are sanitised, and the sample works in every template', () => {
    assert.equal(rb.fileBase('  Asha  Nair '), 'Asha-Nair-Resume');
    assert.equal(rb.fileBase('../../etc/passwd'), 'etc-passwd-Resume');
    assert.equal(rb.fileBase('Zoë Ñ'), 'Zoë-Ñ-Resume');
    assert.equal(rb.fileBase('   '), 'Resume');
    assert.ok(rb.fileBase('x'.repeat(200)).length <= 60);

    const dirty = rb.sanitizeData({
        name: 42, email: `a@b.co${'x'.repeat(5000)}`, skills: 'Java\u0000\nSQL', extra: 'dropped',
        education: 'nope', projects: [null, 'x', { name: 'P', bullets: 5, evil: 'dropped' }],
        experience: Array.from({ length: 20 }, (_, i) => ({ company: `C${i}` })),
    });
    assert.equal(dirty.name, '');
    assert.equal(dirty.email.length, 200);
    assert.equal(dirty.skills, 'Java\nSQL');
    assert.equal('extra' in dirty, false);
    assert.deepEqual(dirty.education, []);
    assert.deepEqual(dirty.projects, [{ name: 'P', stack: '', link: '', dates: '', bullets: '' }]);
    assert.equal(dirty.experience.length, 6, 'entry counts are capped');
    assert.deepEqual(rb.sanitizeData(null), rb.emptyData());
    assert.deepEqual(rb.sanitizeData(JSON.parse(JSON.stringify(rb.SAMPLE_DATA))), rb.SAMPLE_DATA, 'a clean draft survives a round trip');

    assert.deepEqual(rb.validateResume(rb.SAMPLE_DATA), { errors: [], warnings: [] });
    const model = rb.buildResumeModel(rb.SAMPLE_DATA);
    assert.equal(model.sections.length, 7, 'the sample exercises every section');
    assert.equal(rb.isBlank(rb.emptyData()), true);
    const doc = fakeDocument();
    for (const template of rb.TEMPLATES) {
        const root = rb.renderResume(doc, model, template, rb.DEFAULT_ACCENT);
        assert.equal(collect(root, (n) => n.tag === 'h2').length, 7, `${template.id} shows all sections`);
        assert.equal(collect(root, (n) => n.tag === 'h1')[0].textContent, model.name);
    }
});

test('the resume builder page is search-ready, honest and wired to its own assets', () => {
    const file = 'tools/resume-builder.html';
    assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} should exist`);
    const html = read(file);
    assert.match(html, /<h1 class="blog-title">[^<]*Resume Builder[^<]*<\/h1>/);
    assert.match(html, /<main[^>]* data-tool-page="resume-builder"/);
    assert.match(html, /data-tool="resume-builder"/);
    assert.match(html, /href="\/tools\/resume-builder\.min\.css\?v=\d+"/);
    assert.match(html, /src="\/tools\/resume-builder\.min\.js\?v=\d+" defer/);
    assert.match(html, /<noscript>[\s\S]*JavaScript[\s\S]*<\/noscript>/, 'explain what happens without JavaScript');
    assert.match(html, /data-rb="gallery"/);
    assert.match(html, /data-rb="paper"/);
    assert.match(html, /data-rb-action="print"/);
    assert.match(html, /data-rb-action="docx"/);
    assert.match(html, /data-rb-action="copy"/);

    const text = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ');
    assert.ok(text.split(/\s+/).filter(Boolean).length >= 1100, 'the page should carry real guidance around the tool, not just a form');
    for (const claim of [/no sign-?up/i, /watermark/i, /stays? in your browser/i, /one page/i, /photo/i, /two-column|sidebar/i, /Save as PDF/i, /shared computer/i]) {
        assert.match(text, claim, `the page should explain ${claim}`);
    }
    assert.ok((html.match(/<h3[^>]*>[^<]*\?<\/h3>/g) || []).length >= 6, 'visible FAQ with at least six questions');
    assert.doesNotMatch(text, /ATS score|guaranteed|100% ATS|beats? the ATS/i, 'no inflated promises');
    const printable = html.match(/data-rb="paper"/).index;
    assert.ok(html.slice(0, printable).includes('no-print'), 'everything around the resume paper is hidden when printing');
});

test('resume builder assets are built, safe, privacy-preserving and print one A4 page', () => {
    for (const [source, minified] of [['tools/resume-builder.css', 'tools/resume-builder.min.css'], ['tools/resume-builder.js', 'tools/resume-builder.min.js']]) {
        assert.ok(fs.existsSync(path.join(ROOT, source)), `${source} should exist`);
        assert.ok(fs.existsSync(path.join(ROOT, minified)), `${minified} should be built with npm run build`);
        assert.ok(read(minified).length < read(source).length * 0.9, `${minified} should be smaller than ${source}`);
    }
    assert.match(JSON.parse(read('package.json')).scripts.build, /tools\/resume-builder\.css tools\/resume-builder\.js/);

    const js = read('tools/resume-builder.js');
    assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(|new Function/, 'render user text with textContent only');
    assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket/, 'a resume must never leave the browser');
    const trackCalls = js.match(/\btrack\([^;]*\);/g) || [];
    assert.ok(trackCalls.length >= 4, 'tool usage is measured');
    assert.ok(trackCalls.every((call) => !/state\.data|model\b|\.name\b|email|phone/i.test(call)), 'analytics events never include what the student typed');

    const css = read('tools/resume-builder.css');
    for (const template of rb.TEMPLATES) assert.ok(css.includes(`.rb-t-${template.id}`), `CSS for the ${template.id} template`);
    assert.match(css, /@page\s*\{[^}]*size:\s*A4/);
    assert.match(css, /\.rb-paper\s*\{[^}]*width:\s*210mm/);
    assert.match(css, /@media print[\s\S]*\.no-print[^{]*\{[^}]*display:\s*none\s*!important/);
    assert.match(css, /@media print[\s\S]*\.rb-paper[^{]*\{[^}]*transform:\s*none\s*!important/);
    assert.match(css, /@media print[\s\S]*print-color-adjust:\s*exact/, 'coloured bands and sidebars should print');
    assert.match(css, /\.rb-entry\s*\{[^}]*break-inside:\s*avoid/);
    assert.match(css, /@media screen and \(max-width: \d+px\)[\s\S]*data-tab/, 'phones show one pane at a time, on screen only, so printing always shows the resume');
    assert.doesNotMatch(css, /@import|url\(\s*['"]?https?:/, 'no third-party requests when the resume is rendered');
});

test('the resume paper is isolated from the site-wide section padding and heading font', () => {
    const css = read('tools/resume-builder.css');
    const declarations = (selectorPattern) => css.split('}').filter((block) => selectorPattern.test(block.split('{')[0])).map((block) => block.split('{')[1] || '').join(';');
    assert.match(declarations(/\.rb-doc \.rb-sec\b(?!-)/), /padding:\s*0\b/, 'the site styles every <section> with 64px+ of vertical padding, which would stretch each resume section');
    assert.match(declarations(/\.rb-doc \.rb-name/), /font-family:\s*inherit/, 'the theme gives h1 its own font, which would override the template font');
    assert.match(declarations(/\.rb-doc \.rb-sec-title/), /font-family:\s*inherit/, 'the theme gives h2 its own font, which would override the template font');
    assert.match(declarations(/\.rb-pane\b/), /padding:\s*0\b/, 'the builder panes are <section>s too, so the same site padding would open a large gap above the form');
});

test('the resume builder is discoverable from the hub, sitemap, llms.txt, homepage, guides and README', () => {
    const url = `${ORIGIN}/tools/resume-builder`;
    assert.ok(read('sitemap.xml').includes(`<loc>${url}</loc><lastmod>2026-12-29</lastmod>`));
    assert.ok(read('llms.txt').includes(`](${url})`));
    assert.ok(read('index.html').includes('href="/tools/resume-builder"'));
    assert.ok(read('README.md').includes('resume-builder'));
    assert.match(read('services/resume-review.html'), /href="\/tools\/resume-builder"/);

    const hub = read('tools/index.html');
    assert.ok(hub.includes('href="/tools/resume-builder"'));
    const list = Array.from(hub.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (m) => JSON.parse(m[1])).find((item) => item['@type'] === 'CollectionPage' || item.mainEntity);
    const items = (list.mainEntity || list).itemListElement;
    assert.ok(items.some((item) => (item.url || item.item) === url), 'hub ItemList includes the builder');
    assert.deepEqual(items.map((item) => item.position), items.map((_, i) => i + 1), 'positions stay contiguous');

    const guides = fs.readdirSync(path.join(ROOT, 'blog')).filter((f) => f.endsWith('.html') && f !== 'index.html' && read(`blog/${f}`).includes('href="/tools/resume-builder"'));
    assert.ok(guides.length >= 2, 'link the builder from the resume guides');
    for (const guide of guides) {
        const modified = read(`blog/${guide}`).match(/"dateModified":\s*"(\d{4}-\d{2}-\d{2})"/)?.[1];
        assert.ok(modified >= '2026-12-29', `${guide} dateModified`);
    }
});
