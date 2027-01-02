'use strict';

(function (root) {
    const ADVICE = {
        'missing-email': ['Recruiters and application systems need an email address to reach you.', 'Add one professional email address near your name.'],
        'missing-phone': ['Many Indian recruiters call before they email.', 'Add your mobile number with +91 near your name.'],
        'missing-linkedin': ['Recruiters often open your profile before they call.', 'Add the full link to your LinkedIn profile, and GitHub or a portfolio if you have one.'],
        'missing-education': ['Freshers are usually screened on degree, college and year first.', 'Add an “Education” heading with your degree, college, year and marks.'],
        'missing-skills': ['Screening often searches the resume for the skills in the job post.', 'Add a “Skills” heading and list only what you can explain in an interview.'],
        'missing-work': ['Without projects or experience there is nothing to show you can do the work.', 'Add a “Projects” or “Experience” heading with two or three things you built or did.'],
        vague: ['This phrase says you were there, not what you did.', 'Start with what you did yourself, such as built, tested or organised, and name the thing.'],
        long: ['Reviewers skim, and the point of a very long line gets lost.', 'Cut it to one idea in about two printed lines.'],
        'no-action': ['A bullet that does not start with what you did reads like a description, not your work.', 'Start with a verb in the past tense: built, wrote, tested, organised.'],
        'no-result': ['It is not clear what changed because of this work.', 'Add what happened next: who used it, what got faster, how many. Only if it is true.'],
        'private-data': ['Employers do not need this to shortlist you, and it can be misused if the file is passed around.', 'Delete this line unless the application asks for it.'],
        placeholder: ['Leftover template text tells a recruiter the resume was not finished.', 'Replace it with your own detail, or delete the line.'],
        'too-long': ['A fresher resume that runs long hides the best parts.', 'Keep it to one page. Cut old school details and anything you cannot explain.'],
        'too-short': ['There is too little here for someone to judge your work.', 'Add what you built, what you did yourself and what happened, for two or three projects.'],
    };

    // Name, then the ways it gets written. A job post is only compared on these.
    const SKILLS = [
        ['Python', 'python'], ['Java', 'java'], ['JavaScript', 'javascript|js|es6'], ['TypeScript', 'typescript'],
        ['C++', 'c\\+\\+'], ['C', 'c programming|c language|c\\/c\\+\\+'], ['C#', 'c#'], ['.NET', '\\.net|asp\\.net|dotnet'],
        ['PHP', 'php'], ['Kotlin', 'kotlin'], ['Swift', 'swift'], ['Go', 'golang'],
        ['HTML', 'html5?'], ['CSS', 'css3?'], ['React', 'react(\\.?js)?'], ['React Native', 'react native'],
        ['Angular', 'angular(\\.?js)?'], ['Vue', 'vue(\\.?js)?'], ['Node.js', 'node(\\.?js)?'], ['Express', 'express\\.?js'],
        ['Django', 'django'], ['Flask', 'flask'], ['Spring Boot', 'spring ?boot'],
        ['Android', 'android'], ['Flutter', 'flutter'],
        ['SQL', 'sql'], ['MySQL', 'mysql'], ['PostgreSQL', 'postgres(ql)?'], ['MongoDB', 'mongo ?db'], ['Firebase', 'firebase'],
        ['REST APIs', 'rest(ful)? apis?|restful'], ['Git', 'git'], ['Linux', 'linux'], ['Docker', 'docker'], ['Kubernetes', 'kubernetes'],
        ['AWS', 'aws|amazon web services'], ['Azure', 'azure'], ['CI/CD', 'ci\\/cd'],
        ['Data structures and algorithms', 'data structures?|dsa|algorithms'], ['OOP', 'oops?|object[- ]oriented'],
        ['Machine learning', 'machine learning'], ['Data analysis', 'data analy(sis|tics)'], ['Power BI', 'power ?bi'], ['Tableau', 'tableau'],
        ['Excel', 'excel(?!\\s+(at|in|as)\\b)'], ['PowerPoint', 'power ?point'], ['Tally', 'tally'],
        ['Manual testing', 'manual testing'], ['Selenium', 'selenium'], ['Figma', 'figma'], ['Canva', 'canva'],
        ['SEO', 'seo'], ['Digital marketing', 'digital marketing'], ['Content writing', 'content writing|copywriting'],
        ['Customer support', 'customer (support|service)'], ['Sales', 'sales'],
    ].map(([name, written]) => [name, new RegExp(`(?<![a-z0-9+#.])(?:${written})(?![a-z0-9+#])`, 'i')]);

    const PRIVATE = /(^|[|,;•]\s*)((date of birth|d\.?o\.?b\.?|father[’']?s? name|mother[’']?s? name|marital status|gender|sex|religion|caste|nationality|passport( (no|number))?|aadhaa?r( (card|no|number))?|pan (card|no|number)|(permanent |present |current |residential |home )?address|pin ?code)\s*[:\-–.])|\b\d{4} \d{4} \d{4}\b/i;
    const PLACEHOLDER = /\[(your|add|insert|enter|company|project|college|name|role|x+)\b[^\]]*\]|your[._ -]?(name|email)\b|\bxx{3,}|lorem ipsum|linkedin\.com\/in\/?(your[\w-]*)?(\s|$)/i;

    const BULLET = /^[•●▪‣◦·*\-–]\s+/;
    const VAGUE = /\b(responsible for|worked on|helped (with|in|to)|involved in|duties included|hard[- ]?working|team player|quick learner|good communication skills|various tasks?)\b/i;
    const ACTION = /^([a-z]+ed|built|wrote|led|made|set|ran|won|taught|sold|cut|grew|held|sent|drew|kept|found|took|gave|drove|spoke|began|oversaw)\b/i;
    const RESULT = /\d|\b(so that|which|resulting|resulted|reduc\w*|increas\w*|improv\w*|sav(ed|ing)|used by|to (help|let|allow|make))\b/i;

    // "Web intern, Example Studio, June 2026 to July 2026" names a role, it does not describe work.
    const DATES = /\b(jan|feb|mar|apr|may|june?|july?|aug|sep|oct|nov|dec)[a-z]*\.?\s*['’]?(19|20)?\d\d\b|\b(19|20)\d\d\s*(-|–|to)\s*((19|20)\d\d|present)\b/i;

    const HEADINGS = {
        education: /\b(education(al)?|academics?|qualifications?)\b/i,
        skills: /\bskills?\b/i,
        work: /\b(experience|internships?|projects?)\b/i,
        other: /\b(summary|profile|objective|about|certifications?|achievements?|awards|activities|responsibility|languages|hobbies|interests|declaration|personal)\b/i,
    };

    const finding = (type, line) => ({ type, ...(line && { line }), why: ADVICE[type][0], fix: ADVICE[type][1] });

    // A heading is a short line of its own ("WORK EXPERIENCE"), or a label before a colon ("Skills: SQL").
    function headingOf(line) {
        const [label, ...rest] = line.split(':');
        const title = label.trim();
        if (BULLET.test(line) || title.split(/\s+/).length > 4 || /[|,.@\d\[]/.test(title)) return null;
        const name = Object.keys(HEADINGS).find((key) => HEADINGS[key].test(title));
        return name ? { name, content: rest.join(':').trim() } : null;
    }

    // Splits the resume into entries, joining wrapped lines, and notes which section each one is under.
    function entriesOf(text) {
        const entries = [];
        let section = null;
        for (const raw of String(text || '').split(/\r?\n/)) {
            const line = raw.trim();
            if (!line) continue;
            const heading = headingOf(line);
            if (heading) {
                section = heading.name;
                if (!heading.content) continue;
            }
            const content = heading ? heading.content : line;
            const previous = entries[entries.length - 1];
            const sentence = previous?.bullet || (previous?.section === 'work' && !previous.text.includes('|') && previous.text.split(/\s+/).length >= 6);
            if (sentence && previous.section === section && /^[a-z(]/.test(content) && !/[.!?]$/.test(previous.text)) {
                previous.text += ` ${content}`;
                continue;
            }
            entries.push({ text: content.replace(BULLET, ''), bullet: BULLET.test(content), section });
        }
        return entries;
    }

    function lineProblem(entry, bulleted) {
        const words = entry.text.split(/\s+/).length;
        if (VAGUE.test(entry.text)) return 'vague';
        const work = entry.section === 'work' && (bulleted ? entry.bullet
            : words >= 6 && !entry.text.includes('|') && (ACTION.test(entry.text) || !DATES.test(entry.text)));
        if (!work) return null;
        if (words > 35) return 'long';
        if (!ACTION.test(entry.text)) return 'no-action';
        return RESULT.test(entry.text) ? null : 'no-result';
    }

    function matchJob(jobPost, resume, entries) {
        const shown = entries.filter((entry) => entry.section === 'work').map((entry) => entry.text).join('\n');
        const job = { found: [], unshown: [], missing: [] };
        for (const [name, pattern] of SKILLS) {
            if (!pattern.test(jobPost)) continue;
            job[pattern.test(shown) ? 'found' : pattern.test(resume) ? 'unshown' : 'missing'].push(name);
        }
        return job;
    }

    function checkResume(text, jobPost = '') {
        const lines = String(text || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        const all = lines.join('\n');
        const headings = new Set(lines.map((line) => headingOf(line)?.name).filter(Boolean));
        const findings = [];

        if (!/[^\s@]+@[^\s@]+\.[a-z]{2,}/i.test(all)) findings.push(finding('missing-email'));
        if (!/(\+91[\s-]?|\b0?)[6-9]\d{4}[\s-]?\d{5}\b/.test(all)) findings.push(finding('missing-phone'));
        if (!/linkedin\.com\/in\//i.test(all)) findings.push(finding('missing-linkedin'));
        for (const section of ['education', 'skills', 'work']) {
            if (!headings.has(section)) findings.push(finding(`missing-${section}`));
        }

        const entries = entriesOf(text);
        const bulleted = entries.some((entry) => entry.bullet);
        for (const entry of entries) {
            const type = PRIVATE.test(entry.text) ? 'private-data'
                : PLACEHOLDER.test(entry.text) ? 'placeholder'
                    : lineProblem(entry, bulleted);
            if (type) findings.push(finding(type, entry.text));
        }

        const words = all.split(/\s+/).filter((word) => /[a-z0-9]/i.test(word)).length;
        if (words > 900) findings.push(finding('too-long'));
        if (words < 90) findings.push(finding('too-short'));
        return { findings, job: jobPost.trim() ? matchJob(jobPost, all, entries) : null };
    }

    const REWRITE = ['vague', 'long', 'no-action', 'no-result'];
    const CONTACT = /\S+@\S+|(https?:\/\/|www\.)\S+|\b[\w-]+\.(com|in|io|dev|me|app|test)\/\S*|(\+91[\s-]?|\b0?)[6-9]\d{4}[\s-]?\d{5}\b/gi;

    // Text for the student to paste into an AI tool of their own. Nothing is sent from here.
    function aiPrompt(report) {
        const lines = report.findings.filter((item) => REWRITE.includes(item.type))
            .map((item) => item.line.replace(CONTACT, '[removed]'));
        if (!lines.length) return '';
        return [
            'Help me rewrite these lines from my resume. I am a student or fresher.',
            'Rules:',
            '- Do not invent numbers, tools, results or experience. Use only what I tell you.',
            '- If a line needs a number or a detail, ask me for it before you rewrite it.',
            '- Keep each line under two printed lines, starting with what I did.',
            '',
            'My lines:',
            ...lines.map((line) => `- ${line}`),
        ].join('\n');
    }

    // The only thing that may leave the browser: how many notes of each kind.
    function shareSummary(report) {
        const notes = {};
        for (const item of report.findings) notes[item.type] = (notes[item.type] || 0) + 1;
        const job = report.job && Object.fromEntries(Object.entries(report.job).map(([key, names]) => [key, names.length]));
        return { notes, job };
    }

    const TITLES = {
        'missing-email': 'No email address found',
        'missing-phone': 'No mobile number found',
        'missing-linkedin': 'No LinkedIn link found',
        'missing-education': 'No “Education” heading found',
        'missing-skills': 'No “Skills” heading found',
        'missing-work': 'No “Projects” or “Experience” heading found',
        'private-data': 'Personal details to remove',
        placeholder: 'Template text left in',
        vague: 'Vague phrases',
        long: 'Very long bullets',
        'no-action': 'Bullets that do not start with what you did',
        'no-result': 'Bullets with no result',
        'too-long': 'Longer than a fresher resume should be',
        'too-short': 'Not enough detail yet',
    };
    const SHOWN_LINES = 5;
    const HANDOFF_KEY = 'dyc-check-resume';

    function initUi(doc, win, files = win.DYCResumeFile) {
        const app = doc.querySelector('[data-tool="resume-checker"]');
        if (!app) return;
        const part = (name) => app.querySelector(`[data-rc="${name}"]`);
        const make = (tag, text, className) => {
            const node = doc.createElement(tag);
            if (text != null) node.textContent = text;
            if (className) node.className = className;
            return node;
        };
        const track = (name) => { if (typeof win.gtag === 'function') win.gtag('event', name, { tool_name: 'resume-checklist' }); };
        let used = false;

        const showError = (message) => {
            part('error').textContent = message;
            part('error').hidden = !message;
        };

        const findingItems = (findings) => [...new Set(findings.map((item) => item.type))].map((type) => {
            const group = findings.filter((item) => item.type === type);
            const node = make('li');
            node.appendChild(make('strong', TITLES[type]));
            node.appendChild(make('p', `${group[0].why} ${group[0].fix}`));
            const lines = group.filter((item) => item.line);
            if (lines.length) {
                const quotes = make('ul', null, 'tool-quotes');
                lines.slice(0, SHOWN_LINES).forEach((item) => quotes.appendChild(make('li', item.line)));
                if (lines.length > SHOWN_LINES) quotes.appendChild(make('li', `and ${lines.length - SHOWN_LINES} more like this`, 'tool-quotes__more'));
                node.appendChild(quotes);
            }
            return node;
        });

        const jobNodes = (job) => {
            if (!job) return [];
            const lists = [
                ['Shown in your projects or experience', job.found],
                ['Listed, but not shown in any project or job. Add a line where you used it', job.unshown],
                ['Not found in your resume. Add only if you really have it', job.missing],
            ].filter(([, names]) => names.length);
            return [make('h4', 'Against the job post'), ...(lists.length
                ? lists.map(([label, names]) => make('p', `${label}: ${names.join(', ')}.`))
                : [make('p', 'This job post names no skill the checker knows. Compare its requirements with your resume yourself.')])];
        };

        const check = () => {
            const report = checkResume(part('text').value, part('job').value);
            const items = findingItems(report.findings);
            part('headline').textContent = items.length ? `${items.length} ${items.length === 1 ? 'thing' : 'things'} to look at` : 'These checks found nothing to fix';
            part('findings').replaceChildren(...items);
            part('job-match').replaceChildren(...jobNodes(report.job));
            const prompt = aiPrompt(report);
            part('prompt').value = prompt;
            part('ai').hidden = !prompt;
            part('result').hidden = false;
            part('headline').focus();
            if (!used) { used = true; track('tool_result'); }
            doc.dispatchEvent(new win.CustomEvent('dyc:tool-output', { detail: { data: shareSummary(report) } }));
        };

        let reading = 0;
        part('file').addEventListener('change', async () => {
            const file = part('file').files && part('file').files[0];
            if (!file) return;
            const turn = ++reading;
            showError('');
            part('file').removeAttribute('aria-invalid');
            part('result').hidden = true;
            part('text').value = '';
            part('status').textContent = 'Reading your file on this device…';
            const outcome = await files.readResumeFile(file);
            if (turn !== reading) return;
            if (outcome.error) {
                part('status').textContent = '';
                part('file').setAttribute('aria-invalid', 'true');
                showError(outcome.error);
                return;
            }
            part('text').value = outcome.text;
            part('status').textContent = `Done. This is the text software reads from ${file.name}. If anything is jumbled or missing, fix it in your resume.`;
            check();
        });

        part('copy').addEventListener('click', async () => {
            try {
                await win.navigator.clipboard.writeText(part('prompt').value);
            } catch (error) {
                part('copied').textContent = 'Your browser blocked copying. Select the text above and copy it yourself.';
                return;
            }
            part('copied').textContent = 'Copied. Paste it into your AI tool.';
            track('tool_copy');
        });

        part('form').addEventListener('submit', (event) => {
            event.preventDefault();
            if (!part('text').value.trim()) {
                showError('Add your resume file or paste its text first.');
                part('result').hidden = true;
                return;
            }
            showError('');
            check();
        });

        // The resume builder hands its text over in this tab; read it once and forget it.
        let handed = '';
        try {
            handed = win.sessionStorage.getItem(HANDOFF_KEY) || '';
            win.sessionStorage.removeItem(HANDOFF_KEY);
        } catch (error) { /* storage can be blocked */ }
        if (handed) {
            part('text').value = handed;
            part('status').textContent = 'Brought over from the resume builder and checked below.';
            check();
        }
    }

    const api = { checkResume, aiPrompt, shareSummary, initUi };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else {
        root.DYCResumeChecker = api;
        if (root.document) {
            if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => initUi(root.document, root));
            else initUi(root.document, root);
        }
    }
}(typeof window !== 'undefined' ? window : globalThis));
