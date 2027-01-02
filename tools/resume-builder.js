'use strict';

(function (root) {
    const LIMITS = {
        name: 80, headline: 100, field: 120, summary: 600, bullet: 300, bullets: 10, listItems: 10,
        skillGroups: 12, skillItems: 30, entries: { education: 5, projects: 6, experience: 6 },
    };
    const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
    const clean = (value) => String(value == null ? '' : value).replace(CONTROL, '').trim().replace(/\s+/g, ' ');
    const unique = (list) => list.filter((item, index) => list.findIndex((other) => other.toLowerCase() === item.toLowerCase()) === index);
    const BULLET_PREFIX = /^[\s\-–—•*·▪●◦>]+/;
    const lines = (text) => String(text == null ? '' : text).split(/\r?\n/);

    function bulletsFromText(text, max = LIMITS.bullets) {
        return lines(text).map((line) => clean(line.replace(BULLET_PREFIX, ''))).filter(Boolean).slice(0, max).map((line) => line.slice(0, LIMITS.bullet));
    }

    function skillGroupsFromText(text) {
        const items = (value) => unique(value.split(/[,;|]/).map(clean).filter(Boolean)).slice(0, LIMITS.skillItems);
        const groups = [];
        let loose = null;
        for (const raw of lines(text)) {
            const line = clean(raw.replace(BULLET_PREFIX, ''));
            if (!line) continue;
            const labelled = line.match(/^([^:,;|]{1,40}):\s*(.*)$/);
            if (labelled) {
                const list = items(labelled[2]);
                if (list.length) groups.push({ label: clean(labelled[1]), items: list });
                loose = null;
            } else {
                const list = items(line);
                if (!list.length) continue;
                if (!loose) { loose = { label: '', items: [] }; groups.push(loose); }
                loose.items = unique(loose.items.concat(list)).slice(0, LIMITS.skillItems);
            }
        }
        return groups.slice(0, LIMITS.skillGroups);
    }

    function safeUrl(value) {
        const raw = clean(value);
        if (!raw || raw.length > 200 || /\s/.test(raw)) return null;
        const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
        if (hasScheme && !/^https?:\/\//i.test(raw)) return null;
        let url;
        try { url = new URL(hasScheme ? raw : `https://${raw}`); } catch (error) { return null; }
        if (!/^https?:$/.test(url.protocol) || url.username || url.password || !/\.[a-z]{2,}$/i.test(url.hostname)) return null;
        const path = url.pathname === '/' ? '' : url.pathname.replace(/\/$/, '');
        return { href: url.href, text: url.hostname.replace(/^www\./, '') + path };
    }

    const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean(value)) && clean(value).length <= LIMITS.field;

    function phoneHref(value) {
        const digits = clean(value).replace(/[^\d+]/g, '');
        const count = digits.replace(/\D/g, '').length;
        if (!/^\+?\d+$/.test(digits) || count < 7 || count > 15) return null;
        return `tel:${digits}`;
    }

    const LINK_FIELDS = [['linkedin', 'LinkedIn'], ['github', 'GitHub or portfolio'], ['website', 'website']];
    const entryList = (value, max) => (Array.isArray(value) ? value : []).filter((entry) => entry && typeof entry === 'object').slice(0, max);

    function validateResume(data) {
        const d = data || {};
        const errors = [];
        const warnings = [];
        const email = clean(d.email);
        const phone = clean(d.phone);
        if (!clean(d.name)) errors.push('Add your full name.');
        if (email && !isEmail(email)) errors.push('Enter a valid email address, for example name@example.com.');
        else if (!email && !phone) errors.push('Add an email or phone number so recruiters can reach you.');
        for (const [key, label] of LINK_FIELDS) {
            if (clean(d[key]) && !safeUrl(d[key])) warnings.push(`The ${label} link is not a valid web address, so it was left off.`);
        }
        const education = entryList(d.education, LIMITS.entries.education).filter((e) => clean(e.school) || clean(e.degree));
        const projects = entryList(d.projects, LIMITS.entries.projects).filter((e) => clean(e.name));
        const experience = entryList(d.experience, LIMITS.entries.experience).filter((e) => clean(e.company) || clean(e.role));
        if (!education.length) warnings.push('Add your education. Freshers are judged on it first.');
        if (!projects.length && !experience.length) warnings.push('Add at least one project or internship. It is the main evidence a fresher can show.');
        if (!skillGroupsFromText(d.skills).length) warnings.push('Add your skills so recruiters can match you to the role.');
        if (clean(d.summary).length > 450) warnings.push('Your summary is long. Keep it to two or three lines by making it shorter.');
        const rawBullets = [].concat(...[education, projects, experience].map((list) => list.map((e) => lines(e.bullets || e.details)))).flat();
        if (rawBullets.some((line) => clean(line).length > 250)) warnings.push('One of your bullet points is longer than 250 characters. Split it so it is easy to scan.');
        return { errors, warnings };
    }

    const SECTION_TITLES = {
        summary: 'Summary', education: 'Education', skills: 'Skills', projects: 'Projects',
        experience: 'Experience', certifications: 'Certifications', achievements: 'Achievements',
    };
    const DEFAULT_ORDER = ['summary', 'education', 'skills', 'projects', 'experience', 'certifications', 'achievements'];
    const field = (value) => clean(value).slice(0, LIMITS.field);

    function buildResumeModel(data) {
        const d = data || {};
        const contacts = [];
        if (isEmail(d.email)) contacts.push({ type: 'email', text: clean(d.email), href: `mailto:${clean(d.email)}` });
        if (clean(d.phone)) contacts.push({ type: 'phone', text: field(d.phone), href: phoneHref(d.phone) });
        if (clean(d.location)) contacts.push({ type: 'location', text: field(d.location), href: null });
        for (const [key] of LINK_FIELDS) {
            const link = safeUrl(d[key]);
            if (link) contacts.push({ type: key, text: link.text, href: link.href });
        }

        const entries = (list, max, build, keep) => entryList(list, max).map(build).filter(keep);
        const sections = {
            summary: () => ({ kind: 'text', text: clean(d.summary).slice(0, LIMITS.summary) }),
            education: () => ({
                kind: 'entries',
                entries: entries(d.education, LIMITS.entries.education, (e) => ({
                    title: field(e.school), subtitle: field(e.degree), dates: field(e.dates), extra: field(e.score), link: null, bullets: bulletsFromText(e.details),
                }), (e) => e.title || e.subtitle),
            }),
            skills: () => ({ kind: 'skills', groups: skillGroupsFromText(d.skills) }),
            projects: () => ({
                kind: 'entries',
                entries: entries(d.projects, LIMITS.entries.projects, (e) => ({
                    title: field(e.name), subtitle: field(e.stack), dates: field(e.dates), extra: '', link: safeUrl(e.link), bullets: bulletsFromText(e.bullets),
                }), (e) => e.title),
            }),
            experience: () => ({
                kind: 'entries',
                entries: entries(d.experience, LIMITS.entries.experience, (e) => ({
                    title: field(e.company), subtitle: field(e.role), dates: field(e.dates), extra: field(e.location), link: null, bullets: bulletsFromText(e.bullets),
                }), (e) => e.title || e.subtitle),
            }),
            certifications: () => ({ kind: 'list', items: bulletsFromText(d.certifications, LIMITS.listItems) }),
            achievements: () => ({ kind: 'list', items: bulletsFromText(d.achievements, LIMITS.listItems) }),
        };
        const filled = (section) => (section.text || (section.entries && section.entries.length) || (section.groups && section.groups.length) || (section.items && section.items.length));
        return {
            name: clean(d.name).slice(0, LIMITS.name),
            headline: clean(d.headline).slice(0, LIMITS.headline),
            contacts,
            sections: DEFAULT_ORDER.map((id) => Object.assign({ id, title: SECTION_TITLES[id] }, sections[id]())).filter(filled),
        };
    }

    function isBlank(data) {
        const model = buildResumeModel(data);
        return !model.name && !model.headline && !model.contacts.length && !model.sections.length;
    }

    const TEMPLATE_DEFS = [
        ['classic', 'Classic', 'Centred name, serif type and thin rules under each heading. The traditional format every recruiter recognises.', 'Any fresher; finance, commerce and government roles', 1, true],
        ['harvard', 'Harvard style', 'Left-aligned serif resume with small-caps headings and right-aligned dates. Black and white, no decoration.', 'MBA, consulting and drives that ask for a strict format', 1, false, ['summary', 'education', 'experience', 'projects', 'skills', 'achievements', 'certifications']],
        ['ats-plain', 'Plain ATS', 'Arial, black text, bold uppercase headings and nothing else. The safest layout for online application portals.', 'Job portals and applicant tracking systems', 1, false],
        ['modern', 'Modern', 'Clean sans-serif with a coloured name and accent underlines on the headings.', 'IT services, startups and product companies', 1, true],
        ['minimal', 'Minimal', 'Generous white space and light headings with no rules. Lets your content do the talking.', 'Students with short, strong content', 1, false],
        ['professional', 'Professional', 'A coloured header band with your name in white, then a clear single-column body.', 'Corporate, banking, BPO and sales roles', 1, true],
        ['compact', 'Compact', 'Smaller type and tighter spacing to fit more on one page without looking cramped.', 'Students with many projects or certificates', 1, true],
        ['developer', 'Developer', 'Skills and projects first, monospaced tech stacks and accent markers on the headings.', 'Software, data and engineering roles', 1, true, ['summary', 'skills', 'projects', 'experience', 'education', 'certifications', 'achievements']],
        ['skills-first', 'Skills-first', 'Leads with a summary, skills and projects, then education. Useful when you have no work experience yet.', 'Freshers with no internship', 1, true, ['summary', 'skills', 'projects', 'education', 'experience', 'certifications', 'achievements']],
        ['creative', 'Creative', 'Large name, filled heading tags and bolder colour. Still one column, so text reads in order.', 'Design, marketing and media roles', 1, true],
        ['executive', 'Executive', 'Elegant centred header with a letter-spaced name, double rule and serif headings.', 'Management trainee and finance roles', 1, true],
        ['timeline', 'Timeline', 'A thin vertical line with markers beside your education, projects and experience.', 'Showing progress across school, projects and internships', 1, true],
        ['sidebar', 'Two-column', 'A tinted sidebar for skills and certificates, with your story in the wider column.', 'Printed copies and design-minded readers; some online portals misread columns', 2, true, null, ['skills', 'certifications']],
    ];
    const TEMPLATES = TEMPLATE_DEFS.map(([id, name, blurb, bestFor, columns, colour, order, side]) => {
        const template = { id, name, blurb, bestFor, columns, colour, order: order || DEFAULT_ORDER.slice() };
        if (side) template.side = side;
        return template;
    });
    const templateById = (id) => TEMPLATES.find((template) => template.id === id) || TEMPLATES[0];

    function arrangeSections(model, template) {
        const byId = {};
        model.sections.forEach((section) => { byId[section.id] = section; });
        const side = template.columns === 2 ? template.side : [];
        const pick = (wantSide) => template.order.filter((id) => side.includes(id) === wantSide && byId[id]).map((id) => byId[id]);
        return { main: pick(false), side: pick(true) };
    }

    function entryLine(entry) {
        let line = entry.title && entry.subtitle ? `${entry.title} - ${entry.subtitle}` : (entry.title || entry.subtitle);
        if (entry.dates) line += ` (${entry.dates})`;
        if (entry.extra) line += ` | ${entry.extra}`;
        if (entry.link) line += ` | ${entry.link.text}`;
        return line;
    }

    function resumeToPlainText(model, template) {
        const order = (template || TEMPLATES[0]).order;
        const out = [];
        if (model.name) out.push(model.name.toUpperCase());
        if (model.headline) out.push(model.headline);
        if (model.contacts.length) out.push(model.contacts.map((c) => c.text).join(' | '));
        order.map((id) => model.sections.find((section) => section.id === id)).filter(Boolean).forEach((section) => {
            out.push('', section.title.toUpperCase());
            if (section.kind === 'text') out.push(section.text);
            else if (section.kind === 'skills') section.groups.forEach((g) => out.push(g.label ? `${g.label}: ${g.items.join(', ')}` : g.items.join(', ')));
            else if (section.kind === 'list') section.items.forEach((item) => out.push(`- ${item}`));
            else section.entries.forEach((entry) => { out.push(entryLine(entry)); entry.bullets.forEach((b) => out.push(`- ${b}`)); });
        });
        return `${out.join('\n')}\n`;
    }

    const ACCENTS = [
        { hex: '#1f3a5f', name: 'Navy' }, { hex: '#0f766e', name: 'Teal' }, { hex: '#1d4ed8', name: 'Blue' }, { hex: '#5b21b6', name: 'Purple' },
        { hex: '#9f1239', name: 'Maroon' }, { hex: '#c2410c', name: 'Orange' }, { hex: '#3f6212', name: 'Green' }, { hex: '#27272a', name: 'Charcoal' },
    ];
    const DEFAULT_ACCENT = ACCENTS[0].hex;
    const normalizeAccent = (value) => (/^#[0-9a-f]{6}$/i.test(String(value || '')) ? String(value).toLowerCase() : DEFAULT_ACCENT);

    const CRC_TABLE = (() => {
        const table = new Uint32Array(256);
        for (let n = 0; n < 256; n += 1) {
            let c = n;
            for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
        return table;
    })();

    function crc32(bytes) {
        let c = 0xFFFFFFFF;
        for (let i = 0; i < bytes.length; i += 1) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }

    function zipStore(files) {
        const encoder = new TextEncoder();
        const u16 = (v) => [v & 255, (v >>> 8) & 255];
        const u32 = (v) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
        const DOS_TIME = 0;
        const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
        const chunks = [];
        const central = [];
        let offset = 0;
        for (const file of files) {
            const name = encoder.encode(file.name);
            const crc = crc32(file.data);
            const size = file.data.length;
            const local = Uint8Array.from([...u32(0x04034b50), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(DOS_TIME), ...u16(DOS_DATE), ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0)]);
            chunks.push(local, name, file.data);
            central.push(Uint8Array.from([
                ...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(DOS_TIME), ...u16(DOS_DATE), ...u32(crc), ...u32(size), ...u32(size),
                ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset),
            ]), name);
            offset += local.length + name.length + size;
        }
        const centralSize = central.reduce((sum, part) => sum + part.length, 0);
        const end = Uint8Array.from([...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(centralSize), ...u32(offset), ...u16(0)]);
        const parts = chunks.concat(central, [end]);
        const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
        let at = 0;
        parts.forEach((part) => { out.set(part, at); at += part.length; });
        return out;
    }

    const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
    const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    const TEXT_WIDTH = 10206;
    const esc = (text) => String(text).replace(CONTROL, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    function buildDocx(model, options) {
        const opts = options || {};
        const accent = normalizeAccent(opts.accent).slice(1).toUpperCase();
        const order = (opts.template || TEMPLATES[0]).order;
        const run = (text, o) => {
            const p = o || {};
            const props = `${p.b ? '<w:b/>' : ''}${p.i ? '<w:i/>' : ''}${p.size ? `<w:sz w:val="${p.size}"/><w:szCs w:val="${p.size}"/>` : ''}`;
            return `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
        };
        const tab = '<w:r><w:tab/></w:r>';
        const para = (inner, o) => {
            const p = o || {};
            const props = `${p.style ? `<w:pStyle w:val="${p.style}"/>` : ''}${p.keepNext ? '<w:keepNext/>' : ''}${p.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ''}`
                + `${p.tabs ? `<w:tabs><w:tab w:val="right" w:pos="${TEXT_WIDTH}"/></w:tabs>` : ''}${p.jc ? `<w:jc w:val="${p.jc}"/>` : ''}`;
            return `<w:p>${props ? `<w:pPr>${props}</w:pPr>` : ''}${inner}</w:p>`;
        };

        const body = [];
        if (model.name) body.push(para(run(model.name), { style: 'Title' }));
        if (model.headline) body.push(para(run(model.headline, { i: true }), { jc: 'center' }));
        if (model.contacts.length) body.push(para(run(model.contacts.map((c) => c.text).join('  |  ')), { jc: 'center' }));
        order.map((id) => model.sections.find((section) => section.id === id)).filter(Boolean).forEach((section) => {
            body.push(para(run(section.title), { style: 'Heading1', keepNext: true }));
            if (section.kind === 'text') body.push(para(run(section.text)));
            else if (section.kind === 'skills') section.groups.forEach((g) => body.push(para((g.label ? run(`${g.label}: `, { b: true }) : '') + run(g.items.join(', ')))));
            else if (section.kind === 'list') section.items.forEach((item) => body.push(para(run(item), { bullet: true })));
            else {
                section.entries.forEach((entry) => {
                    const head = entry.title || entry.subtitle;
                    body.push(para(run(head, { b: true }) + (entry.dates ? tab + run(entry.dates) : ''), { tabs: true, keepNext: true }));
                    const detail = [entry.title ? entry.subtitle : '', entry.extra, entry.link ? entry.link.text : ''].filter(Boolean);
                    if (detail.length) body.push(para(run(detail.join(' | '), { i: true }), { keepNext: entry.bullets.length > 0 }));
                    entry.bullets.forEach((bullet) => body.push(para(run(bullet), { bullet: true })));
                });
            }
        });

        const documentXml = `${XML_HEAD}<w:document ${W_NS}><w:body>${body.join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="720" w:right="850" w:bottom="720" w:left="850" w:header="400" w:footer="400" w:gutter="0"/></w:sectPr></w:body></w:document>`;
        const stylesXml = `${XML_HEAD}<w:styles ${W_NS}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/><w:lang w:val="en-IN"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="40" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
            + '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:eastAsia="Arial" w:cs="Arial"/><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr></w:style>'
            + '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr></w:style>'
            + `<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="${accent}"/></w:pBdr><w:spacing w:before="200" w:after="80"/></w:pPr><w:rPr><w:b/><w:caps/><w:color w:val="${accent}"/><w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:style></w:styles>`;
        const numberingXml = `${XML_HEAD}<w:numbering ${W_NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="220"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:hint="default"/></w:rPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`;
        const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
        const encoder = new TextEncoder();
        return zipStore([
            { name: '[Content_Types].xml', data: encoder.encode(`${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>`) },
            { name: '_rels/.rels', data: encoder.encode(`${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`) },
            { name: 'word/document.xml', data: encoder.encode(documentXml) },
            { name: 'word/styles.xml', data: encoder.encode(stylesXml) },
            { name: 'word/numbering.xml', data: encoder.encode(numberingXml) },
            { name: 'word/_rels/document.xml.rels', data: encoder.encode(`${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/numbering" Target="numbering.xml"/></Relationships>`) },
        ]);
    }

    function renderResume(doc, model, template, accent) {
        const make = (tag, className, text) => {
            const node = doc.createElement(tag);
            if (className) node.className = className;
            if (text != null) node.textContent = text;
            return node;
        };
        const anchor = (href, text, className) => {
            const node = make('a', className, text);
            node.setAttribute('href', href);
            node.setAttribute('target', '_blank');
            node.setAttribute('rel', 'noopener noreferrer');
            return node;
        };
        const two = template.columns === 2;
        const root = make('div', `rb-doc rb-t-${template.id} rb-layout-${two ? 'side' : 'single'}`);
        root.style.setProperty('--rb-accent', normalizeAccent(accent));

        const contacts = () => {
            if (!model.contacts.length) return null;
            const list = make('ul', 'rb-contacts');
            model.contacts.forEach((c) => {
                const item = make('li', `rb-contact rb-contact--${c.type}`);
                item.appendChild(c.href ? anchor(c.href, c.text) : make('span', '', c.text));
                list.appendChild(item);
            });
            return list;
        };
        const heading = () => {
            const head = make('header', 'rb-head');
            if (model.name) head.appendChild(make('h1', 'rb-name', model.name));
            if (model.headline) head.appendChild(make('p', 'rb-headline', model.headline));
            return head;
        };
        const bullets = (items) => {
            const list = make('ul', 'rb-bullets');
            items.forEach((item) => list.appendChild(make('li', 'rb-bullet', item)));
            return list;
        };
        const renderSection = (section) => {
            const node = make('section', `rb-sec rb-sec--${section.id}`);
            node.appendChild(make('h2', 'rb-sec-title', section.title));
            if (section.kind === 'text') node.appendChild(make('p', 'rb-summary', section.text));
            else if (section.kind === 'list') node.appendChild(bullets(section.items));
            else if (section.kind === 'skills') {
                const box = make('div', 'rb-skills');
                section.groups.forEach((g) => {
                    const row = make('p', 'rb-skill-row');
                    if (g.label) row.appendChild(make('strong', 'rb-skill-label', `${g.label}: `));
                    row.appendChild(make('span', 'rb-skill-items', g.items.join(', ')));
                    box.appendChild(row);
                });
                node.appendChild(box);
            } else {
                section.entries.forEach((entry) => {
                    const box = make('div', 'rb-entry');
                    const head = make('div', 'rb-entry-head');
                    head.appendChild(make('span', 'rb-entry-title', entry.title || entry.subtitle));
                    if (entry.dates) head.appendChild(make('span', 'rb-entry-dates', entry.dates));
                    box.appendChild(head);
                    const sub = make('div', 'rb-entry-sub');
                    if (entry.title && entry.subtitle) sub.appendChild(make('span', 'rb-entry-subtitle', entry.subtitle));
                    if (entry.extra) sub.appendChild(make('span', 'rb-entry-extra', entry.extra));
                    if (entry.link) sub.appendChild(anchor(entry.link.href, entry.link.text, 'rb-entry-link'));
                    if (sub.children.length) box.appendChild(sub);
                    if (entry.bullets.length) box.appendChild(bullets(entry.bullets));
                    node.appendChild(box);
                });
            }
            return node;
        };

        const arranged = arrangeSections(model, template);
        if (two) {
            const side = make('aside', 'rb-side');
            const list = contacts();
            if (list) side.appendChild(list);
            arranged.side.forEach((section) => side.appendChild(renderSection(section)));
            const main = make('div', 'rb-main');
            main.appendChild(heading());
            arranged.main.forEach((section) => main.appendChild(renderSection(section)));
            root.appendChild(side);
            root.appendChild(main);
        } else {
            const head = heading();
            const list = contacts();
            if (list) head.appendChild(list);
            root.appendChild(head);
            arranged.main.forEach((section) => root.appendChild(renderSection(section)));
        }
        return root;
    }

    const TEXT_KEYS = ['name', 'headline', 'email', 'phone', 'location', 'linkedin', 'github', 'website', 'summary', 'skills', 'certifications', 'achievements'];
    const TEXT_CAPS = { summary: 1000, skills: 1500, certifications: 2000, achievements: 2000 };
    const ENTRY_KEYS = {
        education: ['school', 'degree', 'dates', 'score', 'details'],
        projects: ['name', 'stack', 'link', 'dates', 'bullets'],
        experience: ['company', 'role', 'location', 'dates', 'bullets'],
    };
    const MULTILINE_KEYS = ['details', 'bullets'];
    const MULTILINE_TEXT = ['skills', 'certifications', 'achievements'];
    const blankEntry = (list) => Object.fromEntries(ENTRY_KEYS[list].map((key) => [key, '']));

    function emptyData() {
        const data = Object.fromEntries(TEXT_KEYS.map((key) => [key, '']));
        data.education = [blankEntry('education')];
        data.projects = [blankEntry('projects')];
        data.experience = [];
        return data;
    }

    function sanitizeData(raw) {
        if (!raw || typeof raw !== 'object') return emptyData();
        const text = (value, cap, multiline) => {
            if (typeof value !== 'string') return '';
            const stripped = value.replace(CONTROL, '').replace(/\r\n?/g, '\n');
            return (multiline ? stripped : stripped.replace(/\n+/g, ' ')).slice(0, cap);
        };
        const data = {};
        TEXT_KEYS.forEach((key) => { data[key] = text(raw[key], TEXT_CAPS[key] || 200, MULTILINE_TEXT.includes(key)); });
        Object.keys(ENTRY_KEYS).forEach((list) => {
            data[list] = (Array.isArray(raw[list]) ? raw[list] : []).slice(0, LIMITS.entries[list])
                .filter((entry) => entry && typeof entry === 'object' && !Array.isArray(entry))
                .map((entry) => Object.fromEntries(ENTRY_KEYS[list].map((key) => [key, text(entry[key], MULTILINE_KEYS.includes(key) ? 3000 : 200, MULTILINE_KEYS.includes(key))])));
        });
        return data;
    }

    function fileBase(name) {
        const base = clean(name).replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
        return base ? `${base}-Resume` : 'Resume';
    }

    const SAMPLE_DATA = {
        name: 'Aarav Sharma', headline: 'Computer Science graduate | Aspiring Web Developer', email: 'aarav.sharma@example.com', phone: '+91 90000 00000',
        location: 'Pune, Maharashtra', linkedin: 'linkedin.com/in/your-name', github: 'github.com/your-name', website: '',
        summary: 'Final-year B.Tech student who builds responsive web apps with React and Node.js. Shipped a campus events app used by student clubs and completed a three-month web development internship.',
        skills: 'Languages: JavaScript, Python, Java, SQL\nFrameworks: React, Node.js, Express\nTools: Git, GitHub, Postman, VS Code',
        certifications: 'Responsive Web Design certification, freeCodeCamp (2024)\nSQL for Data Analysis, online course (2025)',
        achievements: 'Finalist, inter-college hackathon 2025 (team of four)\nCoordinator, college coding club (2024 – 2025)',
        education: [
            { school: 'Sample Institute of Technology, Pune', degree: 'B.Tech, Computer Science and Engineering', dates: '2022 – 2026', score: 'CGPA 8.2/10', details: 'Coursework: Data Structures, DBMS, Operating Systems, Web Technologies' },
            { school: 'Sample Junior College, Pune', degree: 'Class XII, Science (PCM)', dates: '2020 – 2022', score: '88%', details: '' },
        ],
        projects: [
            { name: 'Campus Events App', stack: 'React, Node.js, Firebase', link: 'github.com/your-name/campus-events', dates: '2025', bullets: 'Built a web app where student clubs publish events and students RSVP online\nAdded sign-in, event search and reminder emails to replace paper sign-up sheets' },
            { name: 'Expense Tracker', stack: 'JavaScript, Chart.js', link: '', dates: '2024', bullets: 'Created a budgeting dashboard with monthly charts and CSV export' },
        ],
        experience: [
            { company: 'Sample Labs Pvt Ltd', role: 'Web Development Intern', location: 'Remote', dates: 'Jun – Aug 2025', bullets: 'Fixed 14 UI bugs and improved form validation in a React dashboard\nWrote unit tests for three reusable components' },
        ],
    };

    const markDecorative = (node) => {
        node.setAttribute('aria-hidden', 'true');
        node.setAttribute('inert', '');
        return node;
    };

    // The checker page reads this once. A new tab starts with a copy of this tab's session storage.
    function openInChecker(win, text) {
        const key = 'dyc-check-resume';
        const url = '/tools/resume-checklist';
        try { win.sessionStorage.setItem(key, text); } catch (error) { return false; }
        if (win.open(url, '_blank')) win.sessionStorage.removeItem(key);
        else win.location.assign(url);
        return true;
    }

    const api = {
        LIMITS, SECTION_TITLES, DEFAULT_ORDER, TEMPLATES, ACCENTS, DEFAULT_ACCENT, ENTRY_KEYS, TEXT_CAPS, SAMPLE_DATA,
        bulletsFromText, skillGroupsFromText, safeUrl, isEmail, phoneHref, validateResume, buildResumeModel, isBlank, templateById, arrangeSections,
        resumeToPlainText, normalizeAccent, crc32, buildDocx, renderResume, emptyData, sanitizeData, fileBase, blankEntry, markDecorative,
        openInChecker,
    };

    const PERSONAL_FIELDS = [
        ['name', 'Full name', { autocomplete: 'name', placeholder: 'e.g. Aarav Sharma' }],
        ['headline', 'Headline or target role', { optional: true, placeholder: 'e.g. Computer Science graduate | Aspiring web developer' }],
        ['email', 'Email', { type: 'email', autocomplete: 'email', placeholder: 'name@example.com', hint: 'Use a simple, professional address.' }],
        ['phone', 'Phone', { type: 'tel', autocomplete: 'tel', placeholder: '+91 90000 00000' }],
        ['location', 'City and state', { optional: true, autocomplete: 'address-level2', placeholder: 'e.g. Pune, Maharashtra', hint: 'A full home address is not needed.' }],
        ['linkedin', 'LinkedIn link', { optional: true, placeholder: 'linkedin.com/in/your-name' }],
        ['github', 'GitHub or portfolio link', { optional: true, placeholder: 'github.com/your-name' }],
        ['website', 'Another link', { optional: true, placeholder: 'your-website.com' }],
    ];
    const ENTRY_UI = {
        education: {
            label: 'Education', add: 'Add education',
            fields: [
                ['school', 'Institution', { placeholder: 'e.g. Sample Institute of Technology, Pune' }],
                ['degree', 'Degree or course', { placeholder: 'e.g. B.Tech, Computer Science' }],
                ['dates', 'Years', { placeholder: 'e.g. 2022 – 2026 or Expected 2027' }],
                ['score', 'CGPA or percentage', { optional: true, placeholder: 'e.g. CGPA 8.2/10' }],
                ['details', 'Coursework or highlights', { optional: true, textarea: true, wide: true, hint: 'One point per line.' }],
            ],
        },
        projects: {
            label: 'Project', add: 'Add a project',
            fields: [
                ['name', 'Project name', { placeholder: 'e.g. Campus Events App' }],
                ['stack', 'Tools and technologies', { optional: true, placeholder: 'e.g. React, Node.js, Firebase' }],
                ['link', 'Link', { optional: true, placeholder: 'GitHub or live demo' }],
                ['dates', 'Year or duration', { optional: true, placeholder: 'e.g. 2025' }],
                ['bullets', 'What you did and the result', { textarea: true, wide: true, hint: 'One point per line. Start with a verb and add a number when you can.' }],
            ],
        },
        experience: {
            label: 'Internship or experience', add: 'Add an internship or job',
            fields: [
                ['company', 'Company or organisation', { placeholder: 'e.g. Sample Labs Pvt Ltd' }],
                ['role', 'Role', { placeholder: 'e.g. Web Development Intern' }],
                ['location', 'Location', { optional: true, placeholder: 'e.g. Remote' }],
                ['dates', 'Dates', { placeholder: 'e.g. Jun – Aug 2025' }],
                ['bullets', 'What you did', { textarea: true, wide: true, hint: 'One point per line. Say what you did and what changed because of it.' }],
            ],
        },
    };
    const STORAGE_KEY = 'dyc-resume-builder-v1';
    const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    const PAGE_CONTENT_PX = (297 - 20) * 96 / 25.4;

    function initUi(doc, win) {
        const app = doc.querySelector('[data-tool="resume-builder"]');
        if (!app) return;
        const $ = (name) => app.querySelector(`[data-rb="${name}"]`);
        const pageEl = doc.querySelector('[data-tool-page]');
        const track = (name, params) => {
            if (typeof win.gtag === 'function') win.gtag('event', name, Object.assign({ tool_name: pageEl ? pageEl.dataset.toolPage : 'resume-builder' }, params));
        };
        const make = (tag, className, text) => {
            const node = doc.createElement(tag);
            if (className) node.className = className;
            if (text != null) node.textContent = text;
            return node;
        };
        const clear = (node) => { while (node.firstChild) node.removeChild(node.firstChild); };

        let storage = null;
        try { storage = win.localStorage; storage.getItem(STORAGE_KEY); } catch (error) { storage = null; }
        const state = { template: TEMPLATES[0].id, accent: DEFAULT_ACCENT, data: emptyData() };
        // Tells the optional lead card what was produced; nothing leaves the page unless the student ticks consent and sends it.
        const share = (action) => {
            doc.dispatchEvent(new win.CustomEvent('dyc:tool-output', { detail: { data: { action, template: state.template, accent: state.accent, resume: state.data } } }));
        };
        try {
            const saved = storage && JSON.parse(storage.getItem(STORAGE_KEY) || 'null');
            if (saved && typeof saved === 'object') {
                state.template = templateById(saved.template).id;
                state.accent = normalizeAccent(saved.accent);
                state.data = sanitizeData(saved.data);
            }
        } catch (error) { /* ignore a corrupt draft */ }

        const rememberBox = $('remember');
        const statusBox = $('status');
        const setStatus = (text, isError) => {
            statusBox.textContent = text || '';
            statusBox.className = `rb-status${isError ? ' rb-status--error' : ''}`;
            statusBox.hidden = !text;
        };
        const persist = () => {
            if (!storage) return;
            try {
                if (rememberBox.checked && !isBlank(state.data)) storage.setItem(STORAGE_KEY, JSON.stringify({ template: state.template, accent: state.accent, data: state.data }));
                else if (!rememberBox.checked) storage.removeItem(STORAGE_KEY);
            } catch (error) { /* storage full or blocked */ }
        };

        const paper = $('paper');
        const wrap = $('paper-wrap');
        const stage = $('stage');
        const fit = () => {
            const width = stage.clientWidth;
            if (!width || !paper.offsetWidth) return;
            const scale = Math.min(1, width / paper.offsetWidth);
            paper.style.transform = `scale(${scale})`;
            wrap.style.width = `${Math.round(paper.offsetWidth * scale)}px`;
            wrap.style.height = `${Math.round(paper.offsetHeight * scale)}px`;
        };

        let started = false;
        const refresh = () => {
            const blank = isBlank(state.data);
            const template = templateById(state.template);
            const model = buildResumeModel(blank ? SAMPLE_DATA : state.data);
            clear(paper);
            paper.appendChild(renderResume(doc, model, template, state.accent));
            $('sample-note').hidden = !blank;
            app.dataset.blank = String(blank);

            const issues = $('issues');
            clear(issues);
            if (!blank) {
                const result = validateResume(state.data);
                result.errors.forEach((text) => issues.appendChild(make('li', 'rb-issue rb-issue--error', text)));
                result.warnings.forEach((text) => issues.appendChild(make('li', 'rb-issue rb-issue--tip', text)));
            }
            issues.hidden = !issues.childNodes.length;

            fit();
            const height = paper.firstElementChild ? paper.firstElementChild.offsetHeight : 0;
            const pages = Math.max(1, Math.ceil((height - 4) / PAGE_CONTENT_PX));
            const pageNote = $('pages');
            if (blank) pageNote.textContent = 'Sample preview. Your details replace it as you type.';
            else if (pages === 1) pageNote.textContent = 'Fits on one A4 page.';
            else pageNote.textContent = `About ${pages} pages. One page works best for a fresher: shorten bullets, remove older items or try the Compact template.`;
            if (!started && !blank) { started = true; track('tool_result', { action: 'start' }); }
        };
        let timer = 0;
        const schedule = () => {
            win.clearTimeout(timer);
            timer = win.setTimeout(() => { refresh(); persist(); }, 120);
        };

        const buildField = (id, spec, value, onInput) => {
            const [key, label, opts] = spec;
            const box = make('div', `tool-field${opts.wide ? ' tool-field--wide' : ''}`);
            const labelNode = make('label', '', label);
            labelNode.setAttribute('for', id);
            if (opts.optional) labelNode.appendChild(make('span', 'tool-optional', ' (optional)'));
            const input = make(opts.textarea ? 'textarea' : 'input');
            input.id = id;
            if (opts.textarea) input.rows = 3; else input.type = opts.type || 'text';
            if (opts.autocomplete) input.setAttribute('autocomplete', opts.autocomplete);
            if (opts.placeholder) input.placeholder = opts.placeholder;
            input.maxLength = opts.textarea ? (TEXT_CAPS[key] || 3000) : (TEXT_CAPS[key] || (key === 'name' ? LIMITS.name : 200));
            input.value = value;
            input.addEventListener('input', () => onInput(input.value));
            box.appendChild(labelNode);
            box.appendChild(input);
            if (opts.hint) box.appendChild(make('p', 'tool-hint', opts.hint));
            return box;
        };
        const block = (title, open) => {
            const node = make('details', 'rb-block');
            node.open = open;
            node.appendChild(make('summary', 'rb-block-title', title));
            const body = make('div', 'rb-block-body');
            node.appendChild(body);
            return { node, body };
        };
        const textBlock = (title, key, spec, open) => {
            const part = block(title, open);
            part.body.appendChild(buildField(`rb-${key}`, [key, spec.label, spec], state.data[key], (value) => { state.data[key] = value; schedule(); }));
            return part.node;
        };

        const renderRepeater = (container, list) => {
            const ui = ENTRY_UI[list];
            clear(container);
            const entries = state.data[list];
            entries.forEach((entry, index) => {
                const card = make('div', 'rb-card');
                const head = make('div', 'rb-card-head');
                head.appendChild(make('h4', '', `${ui.label} ${index + 1}`));
                const tools = make('div', 'rb-card-tools');
                const action = (label, text, handler, disabled) => {
                    const button = make('button', 'tool-btn tool-btn--ghost rb-mini', text);
                    button.type = 'button';
                    button.setAttribute('aria-label', `${label} ${ui.label.toLowerCase()} ${index + 1}`);
                    button.disabled = !!disabled;
                    button.addEventListener('click', handler);
                    tools.appendChild(button);
                };
                const move = (to) => () => { entries.splice(to, 0, entries.splice(index, 1)[0]); renderRepeater(container, list); schedule(); };
                action('Move up', '↑', move(index - 1), index === 0);
                action('Move down', '↓', move(index + 1), index === entries.length - 1);
                action('Remove', 'Remove', () => { entries.splice(index, 1); renderRepeater(container, list); schedule(); });
                head.appendChild(tools);
                card.appendChild(head);
                const grid = make('div', 'tool-form');
                ui.fields.forEach((spec) => grid.appendChild(buildField(`rb-${list}-${index}-${spec[0]}`, spec, entry[spec[0]], (value) => { entry[spec[0]] = value; schedule(); })));
                card.appendChild(grid);
                container.appendChild(card);
            });
            if (entries.length < LIMITS.entries[list]) {
                const add = make('button', 'tool-btn tool-btn--ghost rb-add', `+ ${ui.add}`);
                add.type = 'button';
                add.addEventListener('click', () => {
                    entries.push(blankEntry(list));
                    renderRepeater(container, list);
                    const fields = container.querySelectorAll('.rb-card');
                    const first = fields[fields.length - 1].querySelector('input, textarea');
                    if (first) first.focus();
                    schedule();
                });
                container.appendChild(add);
            }
        };

        const buildForm = () => {
            const form = $('form');
            clear(form);
            const personal = block('Contact details', true);
            const grid = make('div', 'tool-form');
            PERSONAL_FIELDS.forEach((spec) => grid.appendChild(buildField(`rb-${spec[0]}`, spec, state.data[spec[0]], (value) => { state.data[spec[0]] = value; schedule(); })));
            personal.body.appendChild(grid);
            form.appendChild(personal.node);
            form.appendChild(textBlock('Summary (optional)', 'summary', { label: 'Two or three lines about you', optional: false, textarea: true, wide: true, placeholder: 'Final-year student who builds … and is looking for … roles.', hint: 'Skip it if you have nothing specific to say. Never copy a generic objective.' }, false));
            [['education', 'Education', true], ['projects', 'Projects', true], ['experience', 'Internships and experience', false]].forEach(([list, title, open]) => {
                const part = block(title, open);
                const holder = make('div', 'rb-repeater');
                part.body.appendChild(holder);
                renderRepeater(holder, list);
                form.appendChild(part.node);
            });
            form.appendChild(textBlock('Skills', 'skills', { label: 'Your skills', textarea: true, wide: true, placeholder: 'Languages: Java, Python, SQL\nTools: Git, Excel', hint: 'Group them like "Languages: Java, Python" on separate lines, or list them with commas.' }, true));
            form.appendChild(textBlock('Certifications (optional)', 'certifications', { label: 'Certifications and courses', optional: false, textarea: true, wide: true, hint: 'One per line.' }, false));
            form.appendChild(textBlock('Achievements (optional)', 'achievements', { label: 'Achievements and activities', optional: false, textarea: true, wide: true, hint: 'One per line: hackathons, clubs, leadership, awards.' }, false));
        };

        const gallery = $('gallery');
        const swatches = $('accent');
        const info = $('template-info');
        const sampleModel = buildResumeModel(SAMPLE_DATA);
        const buildGallery = () => {
            clear(gallery);
            TEMPLATES.forEach((template) => {
                const card = make('div', 'rb-thumb');
                card.dataset.template = template.id;
                const frame = markDecorative(make('div', 'rb-thumb-frame'));
                const mini = make('div', 'rb-paper rb-paper--thumb');
                mini.appendChild(renderResume(doc, sampleModel, template, state.accent));
                frame.appendChild(mini);
                const button = make('button', 'rb-thumb-btn');
                button.type = 'button';
                button.appendChild(make('span', 'rb-thumb-name', template.name));
                button.appendChild(make('span', 'rb-thumb-tag', template.columns === 1 ? 'One column' : 'Two columns'));
                const choose = () => selectTemplate(template.id);
                button.addEventListener('click', choose);
                card.addEventListener('click', (event) => { if (event.target !== button && !button.contains(event.target)) { choose(); button.focus(); } });
                card.appendChild(frame);
                card.appendChild(button);
                gallery.appendChild(card);
            });
            markGallery();
        };
        const markGallery = () => {
            gallery.querySelectorAll('.rb-thumb').forEach((card) => {
                const active = card.dataset.template === state.template;
                card.classList.toggle('is-active', active);
                card.querySelector('.rb-thumb-btn').setAttribute('aria-pressed', String(active));
            });
            const template = templateById(state.template);
            clear(info);
            info.appendChild(make('strong', '', `${template.name}. `));
            info.appendChild(make('span', '', `${template.blurb} Best for: ${template.bestFor}. `));
            info.appendChild(make('span', template.columns === 1 ? 'rb-note rb-note--ok' : 'rb-note rb-note--warn',
                template.columns === 1 ? 'One column, so text reads in order.' : 'Two columns: fine for people, but some job portals read columns out of order. Use a one-column template for portal uploads.'));
            swatches.querySelectorAll('button').forEach((button) => {
                button.disabled = !template.colour;
                button.setAttribute('aria-pressed', String(button.dataset.hex === state.accent));
            });
            $('accent-note').textContent = template.colour ? '' : 'This template is black and white by design.';
        };
        const buildSwatches = () => {
            ACCENTS.forEach((accent) => {
                const button = make('button', 'rb-swatch');
                button.type = 'button';
                button.dataset.hex = accent.hex;
                button.style.background = accent.hex;
                button.setAttribute('aria-label', `${accent.name} accent colour`);
                button.addEventListener('click', () => { state.accent = accent.hex; buildGallery(); refresh(); persist(); track('tool_result', { action: 'accent' }); });
                swatches.appendChild(button);
            });
        };
        const selectTemplate = (id) => {
            state.template = id;
            markGallery();
            refresh();
            persist();
            track('tool_result', { action: 'template', template: id });
        };

        const tabs = Array.from(app.querySelectorAll('[data-rb-tab]'));
        const showTab = (name) => {
            app.dataset.tab = name;
            tabs.forEach((tab) => tab.setAttribute('aria-pressed', String(tab.dataset.rbTab === name)));
            win.requestAnimationFrame(fit);
        };
        tabs.forEach((tab) => tab.addEventListener('click', () => showTab(tab.dataset.rbTab)));

        const ready = () => {
            const result = validateResume(state.data);
            if (isBlank(state.data) || result.errors.length) {
                setStatus(isBlank(state.data) ? 'Add your details first, or choose "Use sample details" to try it out.' : result.errors.join(' '), true);
                if (app.dataset.tab === 'preview') showTab('details');
                return null;
            }
            setStatus('');
            return buildResumeModel(state.data);
        };
        const templateNow = () => templateById(state.template);

        app.querySelector('[data-rb-action="print"]').addEventListener('click', () => {
            const model = ready();
            if (!model) return;
            const previous = doc.title;
            doc.title = fileBase(model.name);
            const restore = () => { doc.title = previous; win.removeEventListener('afterprint', restore); };
            win.addEventListener('afterprint', restore);
            track('tool_download', { file_name: 'resume.pdf', template: state.template });
            share('print');
            fit();
            win.print();
        });
        app.querySelector('[data-rb-action="docx"]').addEventListener('click', () => {
            const model = ready();
            if (!model) return;
            const template = templateNow();
            const bytes = buildDocx(model, { accent: template.colour ? state.accent : '#111111', template });
            const url = win.URL.createObjectURL(new win.Blob([bytes], { type: DOCX_MIME }));
            const link = make('a');
            link.href = url;
            link.download = `${fileBase(model.name)}.docx`;
            doc.body.appendChild(link);
            link.click();
            doc.body.removeChild(link);
            win.setTimeout(() => win.URL.revokeObjectURL(url), 1500);
            setStatus('Downloaded a Word version with a simple one-column layout, ready to edit.');
            track('tool_download', { file_name: 'resume.docx', template: state.template });
            share('docx');
        });
        app.querySelector('[data-rb-action="copy"]').addEventListener('click', () => {
            const model = ready();
            if (!model) return;
            const text = resumeToPlainText(model, templateNow());
            const done = () => { setStatus('Copied your resume as plain text.'); track('tool_copy', { template: state.template }); share('copy'); };
            if (win.navigator.clipboard && win.navigator.clipboard.writeText) {
                win.navigator.clipboard.writeText(text).then(done, () => setStatus('Your browser blocked copying. Use the Word download instead.', true));
                return;
            }
            const area = make('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            doc.body.appendChild(area);
            area.select();
            try { if (doc.execCommand('copy')) done(); else setStatus('Your browser blocked copying. Use the Word download instead.', true); } catch (error) { setStatus('Your browser blocked copying. Use the Word download instead.', true); }
            doc.body.removeChild(area);
        });
        app.querySelector('[data-rb-action="check"]').addEventListener('click', () => {
            const model = ready();
            if (!model) return;
            if (!openInChecker(win, resumeToPlainText(model, templateNow()))) {
                setStatus('Could not open the checker. Use "Copy as text" and paste it there.', true);
                return;
            }
            track('tool_check', { template: state.template });
        });
        app.querySelector('[data-rb-action="sample"]').addEventListener('click', () => {
            if (!isBlank(state.data) && !win.confirm('Replace what you have typed with the sample details?')) return;
            state.data = sanitizeData(JSON.parse(JSON.stringify(SAMPLE_DATA)));
            buildForm();
            refresh();
            persist();
            setStatus('Sample details loaded. Replace them with your own.');
        });
        app.querySelector('[data-rb-action="clear"]').addEventListener('click', () => {
            if (!isBlank(state.data) && !win.confirm('Delete everything you have entered, including the draft saved in this browser?')) return;
            state.data = emptyData();
            if (storage) { try { storage.removeItem(STORAGE_KEY); } catch (error) { /* ignore */ } }
            buildForm();
            refresh();
            setStatus('Your details were cleared from this page and this browser.');
        });
        rememberBox.addEventListener('change', () => {
            persist();
            setStatus(rememberBox.checked ? 'Your draft is saved in this browser only.' : 'Draft saving is off, and any saved draft was deleted.');
        });

        if (!storage) {
            rememberBox.checked = false;
            rememberBox.disabled = true;
            setStatus('Your browser is blocking local storage, so your draft cannot be saved. Download your resume before you leave.', true);
        }
        buildSwatches();
        buildGallery();
        buildForm();
        showTab('template');
        refresh();
        if (win.ResizeObserver) new win.ResizeObserver(fit).observe(stage);
        else win.addEventListener('resize', fit);
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initUi(document, window));
        else initUi(document, window);
    }
    api.initUi = initUi;

    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.DYCResumeBuilder = api;
}(typeof window !== 'undefined' ? window : globalThis));
