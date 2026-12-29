'use strict';

(function (root) {
    const clean = (value) => String(value == null ? '' : value).trim().replace(/\s+/g, ' ');
    const trimEnd = (value) => clean(value).replace(/[\s.!?]+$/, '');

    function buildIntroAnswer(input) {
        const f = {
            name: clean(input.name),
            degree: trimEnd(input.degree),
            college: trimEnd(input.college),
            project: trimEnd(input.project).replace(/^I\s+/i, ''),
            strength: trimEnd(input.strength),
            role: trimEnd(input.role),
            goal: trimEnd(input.goal),
            company: trimEnd(input.company),
        };
        const missing = ['name', 'degree', 'project', 'role'].filter((key) => !f[key]);
        if (missing.length) return { ok: false, missing };

        const present = `Hi, I'm ${f.name}, ${f.degree}${f.college ? ` from ${f.college}` : ''}.`;
        const past = `Recently, I ${f.project}.${f.strength ? ` That work strengthened my ${f.strength}.` : ''}`;
        const future = `I'm now looking for ${f.role} roles${f.company ? ` at ${f.company}` : ''}${f.goal ? ` where I can ${f.goal}` : ''}.`;
        const text = [present, past, future].join(' ');
        const words = text.split(/\s+/).length;
        const seconds = Math.round(words / 150 * 60);
        const warnings = [];
        if (words > 225) warnings.push(`This is about ${seconds} seconds, which is longer than 90 seconds when spoken. Trim the project sentence to its main result.`);
        if (words < 75) warnings.push(`This is about ${seconds} seconds when spoken. Aim for 45 to 90 seconds by adding a detail about what you did or learned in the project.`);
        return { ok: true, text, words, seconds, warnings };
    }

    const RESUME_CHECKS = [
        { id: 'single-column', group: 'Layout', text: 'Single-column layout with no tables, text boxes or icons holding key details', fix: 'Move key details out of tables and text boxes into plain headings and bullets.', link: '/blog/ats-resume-for-freshers' },
        { id: 'headings', group: 'Layout', text: 'Standard headings: Education, Projects, Skills, Experience', fix: 'Rename creative headings to standard ones so recruiters find sections quickly.', link: '/blog/how-to-write-a-fresher-resume' },
        { id: 'one-page', group: 'Layout', text: 'One page (two only with substantial relevant work)', fix: 'Cut weaker bullets until your strongest evidence fits on one page.', link: '/blog/resume-mistakes-freshers-make' },
        { id: 'pdf-text', group: 'Layout', text: 'Saved as a PDF where the text can be selected and copied', fix: 'Export from your editor as PDF instead of a scanned image or screenshot.', link: '/blog/ats-resume-for-freshers' },
        { id: 'contact', group: 'Basics', text: 'Professional email, phone number and a working LinkedIn or GitHub link', fix: 'Use a name-based email and test every link in your resume.', link: '/blog/how-to-write-a-fresher-resume' },
        { id: 'private-data', group: 'Basics', text: 'No ID numbers, date of birth or full home address (city is enough)', fix: 'Remove personal details that are not needed to screen you for the job.', link: '/blog/resume-mistakes-freshers-make' },
        { id: 'project-bullets', group: 'Evidence', text: 'Each project bullet shows what you did, the tools you used and the result', fix: 'Rewrite each bullet as action + tool + result, such as "Built X using Y so that Z".', link: '/blog/how-to-write-a-fresher-resume' },
        { id: 'true-numbers', group: 'Evidence', text: 'Numbers appear only where you can prove them', fix: 'Replace invented figures with facts you can show, such as users, files or test cases.', link: '/blog/resume-mistakes-freshers-make' },
        { id: 'job-match', group: 'Evidence', text: 'Skills and keywords reflect the job description, and only ones you really have', fix: 'Compare one job post with your resume and add only the skills you can discuss.', link: '/blog/ats-resume-for-freshers' },
        { id: 'summary', group: 'Evidence', text: 'A short role-specific summary instead of a generic objective', fix: 'Replace "seeking a challenging role" with one line naming your target role and strongest skills.', link: '/blog/resume-mistakes-freshers-make' },
        { id: 'explainable', group: 'Honesty', text: 'You can explain every line in an interview', fix: 'Delete or practise anything you could not explain for two minutes.', link: '/blog/why-you-keep-getting-rejected-in-interviews' },
        { id: 'proofread', group: 'Honesty', text: 'Spelling, tenses and dates are consistent and someone else has read it', fix: 'Read it aloud, fix tenses and dates, and ask a friend to proofread.', link: '/blog/resume-mistakes-freshers-make' },
    ];

    function scoreResumeChecklist(checkedIds) {
        const checked = new Set(checkedIds);
        const passed = RESUME_CHECKS.filter((check) => checked.has(check.id)).length;
        const total = RESUME_CHECKS.length;
        const level = passed >= 11 ? 'strong' : passed >= 8 ? 'close' : 'fix-first';
        return { passed, total, level, fixNext: RESUME_CHECKS.filter((check) => !checked.has(check.id)) };
    }

    const DAY = 864e5;
    const PHASES = [
        { name: 'Foundations', share: 0.3, focus: [['Aptitude and reasoning', 0.35], ['Core subject fundamentals', 0.4], ['Spoken communication', 0.25]] },
        { name: 'Projects and practice', share: 0.3, focus: [['Role-skill practice', 0.4], ['One portfolio project', 0.4], ['Aptitude revision', 0.2]] },
        { name: 'Resume and profiles', share: 0.15, focus: [['Resume rewrite', 0.4], ['LinkedIn and Naukri profiles', 0.2], ['Role-skill practice', 0.4]] },
        { name: 'Interviews and applications', share: 0.25, focus: [['Mock interviews', 0.4], ['Applications and referrals', 0.3], ['Fix weak areas', 0.3]] },
    ];
    const SPRINT = { name: 'Sprint', focus: [['Resume and profiles', 0.25], ['Mock interviews', 0.4], ['Applications and referrals', 0.2], ['Revise weak areas', 0.15]] };

    const parseDate = (value) => (/^\d{4}-\d{2}-\d{2}$/.test(value || '') ? Date.parse(value) : NaN);
    const isoDate = (ms) => new Date(ms).toISOString().slice(0, 10);

    function splitHours(focus, hoursPerWeek) {
        const items = focus.map(([area, share]) => ({ area, hours: Math.round(share * hoursPerWeek * 2) / 2 }));
        const diff = hoursPerWeek - items.reduce((sum, item) => sum + item.hours, 0);
        items.reduce((largest, item) => (item.hours > largest.hours ? item : largest)).hours += diff;
        return items;
    }

    function planPlacement({ targetDate, today, hoursPerWeek }) {
        const start = parseDate(today);
        const end = parseDate(targetDate);
        const hours = Number(hoursPerWeek);
        if (Number.isNaN(end) || Number.isNaN(start)) return { ok: false, error: 'Choose a valid date for your placement drive or job target.' };
        if (end <= start) return { ok: false, error: 'Choose a date after today.' };
        if (!(hours >= 1 && hours <= 60)) return { ok: false, error: 'Enter between 1 and 60 study hours per week.' };

        let weeks = Math.ceil((end - start) / (7 * DAY));
        let note = '';
        if (weeks > 52) {
            weeks = 52;
            note = 'Your date is more than a year away, so this plan covers the first 52 weeks. Re-run the planner later for the final stretch.';
        }
        const build = (name, startWeek, endWeek, focus) => ({
            name, startWeek, endWeek,
            startDate: isoDate(start + (startWeek - 1) * 7 * DAY),
            endDate: isoDate(Math.min(start + endWeek * 7 * DAY - DAY, end)),
            focus: splitHours(focus, hours),
        });
        if (weeks < 4) return { ok: true, weeks, note, phases: [build(SPRINT.name, 1, weeks, SPRINT.focus)] };

        let cumulative = 0;
        let previousEnd = 0;
        const phases = PHASES.map((phase, index) => {
            cumulative += phase.share;
            const endWeek = index === PHASES.length - 1 ? weeks : Math.max(previousEnd + 1, Math.round(weeks * cumulative));
            const built = build(phase.name, previousEnd + 1, endWeek, phase.focus);
            previousEnd = endWeek;
            return built;
        });
        return { ok: true, weeks, note, phases };
    }

    const REJECTION_BLOCKERS = {
        shortlisting: { title: 'Your resume and applications are not getting shortlisted', steps: ['Run the resume self-check and fix every item you could not tick.', 'Tailor the top third of your resume to each job post, using only skills you really have.', 'Apply to fewer, better-matched roles and track every application.'], link: '/blog/ats-resume-for-freshers', service: '/services/resume-review' },
        introduction: { title: 'Your first minute is not landing', steps: ['Build a 60-second answer with the Tell me about yourself builder.', 'Practise it aloud and record yourself until it sounds like speech, not reading.', 'Lead with the strengths that matter for the role, not your school history.'], link: '/blog/tell-me-about-yourself-answer-for-freshers', service: '/services/mock-interview' },
        fundamentals: { title: 'Subject or technical fundamentals are the gap', steps: ['List the ten topics your target job posts mention most.', 'Revise them in two-week cycles and explain each one aloud without notes.', 'Solve a few questions on each topic and note what you could not answer.'], link: '/blog/campus-placement-preparation-roadmap', service: '/#plans' },
        projects: { title: 'You cannot yet explain your projects with confidence', steps: ['Write four lines per project: the problem, your role, one decision and the result.', 'Prepare one trade-off or mistake you can describe honestly.', 'Remove anything from your resume that you cannot explain for two minutes.'], link: '/blog/why-you-keep-getting-rejected-in-interviews', service: '/services/mock-interview' },
        hrfit: { title: 'HR and fit answers sound generic', steps: ['Write a "why should we hire you" answer that links your projects to the role.', 'Spend ten minutes on each company: what they build and who they hire.', 'Prepare real examples for the common HR questions instead of adjectives.'], link: '/blog/why-should-we-hire-you-answer-for-freshers', service: '/services/mock-interview' },
        nerves: { title: 'Nerves and lack of spoken practice', steps: ['Practise answers aloud three times a week, not only in your head.', 'Do at least one full mock interview with a timer and honest feedback.', 'Use a pause routine: breathe, repeat the question, then answer.'], link: '/blog/common-hr-interview-questions-for-freshers', service: '/services/mock-interview' },
    };

    const option = (label, blocker) => ({ label, blocker });
    const REJECTION_QUESTIONS = [
        { id: 'after-apply', text: 'After you apply, what usually happens?', options: [option('I rarely hear back at all', 'shortlisting'), option('I get a call, but the first round ends quickly', 'introduction'), option('I clear screening but struggle in technical or subject rounds', 'fundamentals'), option('I reach the final or HR round and then get rejected', 'hrfit')] },
        { id: 'intro-style', text: 'How do you answer "Tell me about yourself"?', options: [option('I read my resume out from the beginning', 'introduction'), option('I give a short, planned answer about my present, past and goal', 'ok'), option('I go blank or ramble', 'nerves')] },
        { id: 'project-talk', text: 'When an interviewer asks about your project, you usually…', options: [option('List the technologies but not why I made each decision', 'projects'), option('Explain the problem, my role and one trade-off', 'ok'), option('Struggle to say which parts I built myself', 'projects')] },
        { id: 'apply-volume', text: 'How do you apply in a typical week?', options: [option('Fewer than five roles, with the same resume for all', 'shortlisting'), option('Five to fifteen roles, adjusting my resume to each', 'ok'), option('Thirty or more without reading the requirements', 'shortlisting')] },
        { id: 'why-hire', text: 'When asked "Why should we hire you?" or "Why this company?"', options: [option('I say I am hardworking and a quick learner', 'hrfit'), option('I connect my skills and projects to the role', 'ok'), option('I have not researched the company beforehand', 'hrfit')] },
        { id: 'before-interview', text: 'How do you feel just before an interview?', options: [option('My mind goes blank when I am nervous', 'nerves'), option('Nervous, but I settle after the first question', 'ok'), option('I have never practised answers aloud', 'nerves')] },
        { id: 'unknown-question', text: 'When you get a technical question you do not know…', options: [option('Many questions are new because I rarely revise core subjects', 'fundamentals'), option('I think aloud and explain what I do know', 'ok'), option('I freeze and stop talking', 'nerves')] },
        { id: 'resume-projects', text: 'What does the projects section of your resume look like?', options: [option('A list of tools with no result', 'shortlisting'), option('Each project says what I did, the tools and the result', 'ok'), option('It includes work I could not explain in detail', 'projects')] },
    ];

    function diagnoseRejection(answers) {
        const keys = Object.keys(REJECTION_BLOCKERS);
        const valid = (Array.isArray(answers) ? answers : []).filter((answer) => answer === 'ok' || keys.includes(answer));
        if (valid.length < REJECTION_QUESTIONS.length || answers.length !== REJECTION_QUESTIONS.length) {
            return { ok: false, missing: REJECTION_QUESTIONS.length - valid.length };
        }
        const counts = Object.fromEntries(keys.map((key) => [key, valid.filter((answer) => answer === key).length]));
        const ranked = keys.filter((key) => counts[key] > 0).sort((a, b) => counts[b] - counts[a]);
        return { ok: true, counts, primary: ranked[0] || null, secondary: ranked[1] || null };
    }

    function buildHeadlines(input) {
        const role = trimEnd(input.role);
        const status = trimEnd(input.status);
        const proof = trimEnd(input.proof);
        const seen = new Set();
        const skills = String(input.skills == null ? '' : input.skills).split(/[,\n·|]+/).map(trimEnd).filter((skill) => {
            const key = skill.toLowerCase();
            if (!skill || seen.has(key)) return false;
            seen.add(key);
            return true;
        }).slice(0, 5);
        const missing = [];
        if (!role) missing.push('role');
        if (!skills.length) missing.push('skills');
        if (missing.length) return { ok: false, missing };

        const top3 = skills.slice(0, 3).join(' · ');
        const top2 = skills.slice(0, 2);
        const texts = [
            `${status ? `${status} | ` : ''}Seeking ${role} roles | ${top3}`,
            `Aspiring ${role} | ${top3}${proof ? ` | ${proof}` : ''}`,
            proof
                ? `${proof} | ${top2.join(' · ')} | Open to ${role} roles`
                : `${top2.join(' & ')} for ${role} roles${status ? ` | ${status}` : ''}`,
        ];
        const options = texts.map((text) => ({ text, length: text.length, tooLong: text.length > 220 }));
        return { ok: true, options };
    }

    const TRACKER_COLUMNS = ['company', 'role', 'link', 'applied', 'status', 'followUp', 'notes'];
    const TRACKER_LABELS = ['Company', 'Role', 'Link', 'Date applied', 'Status', 'Follow up on', 'Notes'];
    const TRACKER_STATUSES = ['Saved', 'Applied', 'Referral asked', 'Interviewing', 'Offer', 'Rejected', 'No response'];
    const FOLLOW_UP_STATUSES = ['Applied', 'Referral asked', 'Interviewing'];

    function csvCell(value) {
        let text = String(value == null ? '' : value);
        if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
        return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    }

    function trackerToCsv(rows) {
        return [TRACKER_LABELS.join(',')]
            .concat(rows.map((row) => TRACKER_COLUMNS.map((column) => csvCell(row[column])).join(',')))
            .join('\r\n');
    }

    function parseCsvRows(text) {
        const rows = [];
        let row = [];
        let cell = '';
        let quoted = false;
        const input = String(text || '').replace(/^\ufeff/, '');
        for (let i = 0; i < input.length; i += 1) {
            const char = input[i];
            if (quoted) {
                if (char === '"' && input[i + 1] === '"') { cell += '"'; i += 1; }
                else if (char === '"') quoted = false;
                else cell += char;
            } else if (char === '"') quoted = true;
            else if (char === ',') { row.push(cell); cell = ''; }
            else if (char === '\n' || char === '\r') {
                if (char === '\r' && input[i + 1] === '\n') i += 1;
                row.push(cell); cell = '';
                rows.push(row); row = [];
            } else cell += char;
        }
        if (cell || row.length) { row.push(cell); rows.push(row); }
        return rows.filter((r) => r.some((value) => value.trim() !== ''));
    }

    function parseTrackerCsv(text) {
        const [header, ...body] = parseCsvRows(text);
        if (!header) return [];
        const indexes = TRACKER_COLUMNS.map((column, i) => header.findIndex((name) => {
            const key = name.trim().toLowerCase();
            return key === TRACKER_LABELS[i].toLowerCase() || key === column.toLowerCase();
        }));
        return body.map((cells) => {
            const row = {};
            TRACKER_COLUMNS.forEach((column, i) => {
                const raw = indexes[i] >= 0 ? (cells[indexes[i]] || '') : '';
                row[column] = raw.replace(/^'(?=[=+\-@\t\r])/, '');
            });
            row.status = TRACKER_STATUSES.find((status) => status.toLowerCase() === row.status.trim().toLowerCase()) || 'Saved';
            return row;
        });
    }

    function followUpsDue(rows, today) {
        return rows
            .filter((row) => row.followUp && row.followUp <= today && FOLLOW_UP_STATUSES.includes(row.status))
            .sort((a, b) => (a.followUp < b.followUp ? -1 : a.followUp > b.followUp ? 1 : 0));
    }

    /** The only thing the tracker ever offers to share: how many applications, by status. */
    function trackerSummary(rows) {
        const byStatus = {};
        rows.forEach((row) => {
            const key = String(row.status || '').replace(/[^A-Za-z0-9]+/g, '_').slice(0, 40);
            if (key) byStatus[key] = (byStatus[key] || 0) + 1;
        });
        return { applications: rows.length, byStatus };
    }

    const api = {
        buildIntroAnswer, RESUME_CHECKS, scoreResumeChecklist, planPlacement, REJECTION_BLOCKERS, REJECTION_QUESTIONS, diagnoseRejection, buildHeadlines,
        TRACKER_COLUMNS, TRACKER_STATUSES, trackerToCsv, parseTrackerCsv, followUpsDue, trackerSummary,
    };

    function initUi(doc, win) {
        const pageEl = doc.querySelector('[data-tool-page]');
        const pageName = pageEl ? pageEl.dataset.toolPage : 'unknown';
        const track = (name, params) => {
            if (typeof win.gtag === 'function') win.gtag('event', name, Object.assign({ tool_name: pageName }, params));
        };
        const pad = (n) => String(n).padStart(2, '0');
        const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
        const formatDate = (iso) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
        const make = (tag, text, className) => {
            const node = doc.createElement(tag);
            if (text != null) node.textContent = text;
            if (className) node.className = className;
            return node;
        };
        const out = (root, name) => root.querySelector(`[data-out="${name}"]`);
        const joinWords = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');
        const showPanel = (panel) => {
            panel.hidden = false;
            if (panel.scrollIntoView) panel.scrollIntoView({ block: 'nearest' });
        };
        const setOut = (root, name, text) => { const node = out(root, name); if (node) node.textContent = text; };
        const clear = (node) => { while (node && node.firstChild) node.removeChild(node.firstChild); };
        const link = (href, text, cta) => {
            const a = make('a', text);
            a.href = href;
            if (cta) a.setAttribute('data-tool-cta', cta);
            return a;
        };
        const showError = (root, message) => {
            const box = root.querySelector('[data-error]');
            if (!box) return;
            box.textContent = message;
            box.hidden = !message;
        };
        const copy = (text, button) => {
            const done = () => {
                const label = button.dataset.label || button.textContent;
                button.dataset.label = label;
                button.textContent = 'Copied';
                win.setTimeout(() => { button.textContent = label; }, 1800);
                track('tool_copy');
            };
            if (win.navigator.clipboard && win.navigator.clipboard.writeText) {
                win.navigator.clipboard.writeText(text).then(done, () => {});
                return;
            }
            const area = make('textarea', text);
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            doc.body.appendChild(area);
            area.select();
            try { if (doc.execCommand('copy')) done(); } catch (error) { /* clipboard unavailable */ }
            doc.body.removeChild(area);
        };
        const onFirstUse = (() => {
            let sent = false;
            return () => { if (!sent) { sent = true; track('tool_result'); } };
        })();
        // Tells the optional lead card what was produced; nothing leaves the page unless the student ticks consent and sends it.
        const share = (data) => { doc.dispatchEvent(new win.CustomEvent('dyc:tool-output', { detail: { data } })); };

        doc.addEventListener('click', (event) => {
            const target = event.target.closest ? event.target.closest('[data-tool-cta], [data-tool-download]') : null;
            if (!target) return;
            if (target.hasAttribute('data-tool-download')) {
                const file = (target.getAttribute('href') || '').split('/').pop();
                track('tool_download', { file_name: file });
                share({ downloaded: file });
            } else {
                track('tool_cta_click', { destination: target.getAttribute('href') });
            }
        });

        const binders = {
            intro(root) {
                const form = root.querySelector('form');
                const labels = { name: 'your name', degree: 'your degree', project: 'a project or experience', role: 'the role you want' };
                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const result = buildIntroAnswer(Object.fromEntries(new FormData(form)));
                    const panel = root.querySelector('[data-result]');
                    if (!result.ok) {
                        showError(root, `Please add ${joinWords(result.missing.map((key) => labels[key]))}.`);
                        panel.hidden = true;
                        form.elements[result.missing[0]].focus();
                        return;
                    }
                    showError(root, '');
                    setOut(root, 'text', result.text);
                    setOut(root, 'meta', `About ${result.words} words, roughly ${result.seconds} seconds when spoken.`);
                    const list = out(root, 'warnings');
                    clear(list);
                    result.warnings.forEach((warning) => list.appendChild(make('li', warning)));
                    showPanel(panel);
                    onFirstUse();
                    share({ inputs: Object.fromEntries(new FormData(form)), answer: result.text });
                });
                form.addEventListener('reset', () => { root.querySelector('[data-result]').hidden = true; showError(root, ''); });
                root.querySelector('[data-copy="text"]').addEventListener('click', (event) => copy(out(root, 'text').textContent, event.currentTarget));
            },

            'resume-check'(root) {
                const form = root.querySelector('form');
                const messages = {
                    strong: 'Your resume covers the basics well. Ask a person to read it, and tailor it to each job post.',
                    close: 'You are close. Fix the items below, then run the checklist again.',
                    'fix-first': 'Start with the items below. They are the quickest improvements to make.',
                };
                const update = () => {
                    const checked = Array.from(form.querySelectorAll('input[name="check"]:checked'), (input) => input.value);
                    const result = scoreResumeChecklist(checked);
                    setOut(root, 'headline', `${result.passed} of ${result.total} checks ticked`);
                    setOut(root, 'message', checked.length ? messages[result.level] : 'Tick the statements that are true to see what to fix first.');
                    const list = out(root, 'fixes');
                    clear(list);
                    if (checked.length) {
                        result.fixNext.slice(0, 3).forEach((check) => {
                            const item = make('li');
                            item.appendChild(make('strong', `${check.text}. `));
                            item.appendChild(doc.createTextNode(`${check.fix} `));
                            item.appendChild(link(check.link, 'Read the guide'));
                            list.appendChild(item);
                        });
                        onFirstUse();
                        share({ checked, passed: result.passed, total: result.total });
                    }
                };
                form.addEventListener('change', update);
            },

            planner(root) {
                const form = root.querySelector('form');
                form.elements.target.min = localToday();
                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const plan = planPlacement({ targetDate: form.elements.target.value, today: localToday(), hoursPerWeek: form.elements.hours.value });
                    const panel = root.querySelector('[data-result]');
                    if (!plan.ok) { showError(root, plan.error); panel.hidden = true; return; }
                    showError(root, '');
                    setOut(root, 'headline', `${plan.weeks} ${plan.weeks === 1 ? 'week' : 'weeks'} to go, at ${form.elements.hours.value} hours a week`);
                    setOut(root, 'note', plan.note);
                    const container = out(root, 'phases');
                    clear(container);
                    plan.phases.forEach((phase) => {
                        const card = make('div', null, 'tool-phase');
                        card.appendChild(make('h4', phase.name));
                        const weeks = phase.startWeek === phase.endWeek ? `Week ${phase.startWeek}` : `Weeks ${phase.startWeek} to ${phase.endWeek}`;
                        card.appendChild(make('p', `${weeks} · ${formatDate(phase.startDate)} to ${formatDate(phase.endDate)}`));
                        const list = make('ul');
                        phase.focus.forEach((item) => list.appendChild(make('li', `${item.area}: ${item.hours} hours a week`)));
                        card.appendChild(list);
                        container.appendChild(card);
                    });
                    showPanel(panel);
                    onFirstUse();
                    share({ targetDate: form.elements.target.value, hoursPerWeek: Number(form.elements.hours.value), weeks: plan.weeks });
                });
            },

            quiz(root) {
                const form = root.querySelector('form');
                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const answers = REJECTION_QUESTIONS.map((question) => {
                        const picked = form.querySelector(`input[name="${question.id}"]:checked`);
                        return picked ? picked.value : null;
                    });
                    const result = diagnoseRejection(answers);
                    const panel = root.querySelector('[data-result]');
                    if (!result.ok) {
                        showError(root, `Please answer every question (${result.missing} left).`);
                        panel.hidden = true;
                        return;
                    }
                    showError(root, '');
                    const steps = out(root, 'steps');
                    const links = out(root, 'links');
                    clear(steps);
                    clear(links);
                    if (!result.primary) {
                        setOut(root, 'headline', 'No single blocker stands out');
                        setOut(root, 'summary', 'Your answers describe healthy habits. The most useful next step is realistic practice under mild pressure.');
                        ['Do a full timed mock interview and ask for honest feedback.', 'Ask someone in your target field to read your resume.', 'Apply to a few well-matched roles each week and track them.'].forEach((step) => steps.appendChild(make('li', step)));
                        links.appendChild(link('/tools/job-application-tracker', 'Open the application tracker'));
                        setOut(root, 'second', '');
                    } else {
                        const blocker = REJECTION_BLOCKERS[result.primary];
                        setOut(root, 'headline', `Most likely blocker: ${blocker.title}`);
                        setOut(root, 'summary', `${result.counts[result.primary]} of ${REJECTION_QUESTIONS.length} answers pointed here. Start with these three steps.`);
                        blocker.steps.forEach((step) => steps.appendChild(make('li', step)));
                        links.appendChild(doc.createTextNode('Read: '));
                        links.appendChild(link(blocker.link, 'the guide for this blocker'));
                        links.appendChild(doc.createTextNode(' · '));
                        links.appendChild(link(blocker.service, 'see how 1:1 help works', 'result'));
                        setOut(root, 'second', result.secondary ? `Second most likely: ${REJECTION_BLOCKERS[result.secondary].title}.` : '');
                    }
                    showPanel(panel);
                    onFirstUse();
                    share({ answers, primary: result.primary, secondary: result.secondary });
                });
                form.addEventListener('reset', () => { root.querySelector('[data-result]').hidden = true; showError(root, ''); });
            },

            headline(root) {
                const form = root.querySelector('form');
                const labels = { role: 'the role you want', skills: 'at least one skill' };
                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const result = buildHeadlines(Object.fromEntries(new FormData(form)));
                    const panel = root.querySelector('[data-result]');
                    if (!result.ok) {
                        showError(root, `Please add ${joinWords(result.missing.map((key) => labels[key]))}.`);
                        panel.hidden = true;
                        form.elements[result.missing[0]].focus();
                        return;
                    }
                    showError(root, '');
                    const list = out(root, 'options');
                    clear(list);
                    result.options.forEach((option) => {
                        const item = make('li');
                        item.appendChild(make('p', option.text, 'tool-output'));
                        item.appendChild(make('p', option.tooLong ? `${option.length} characters. Too long: LinkedIn allows 220.` : `${option.length} of 220 characters`, 'tool-meta'));
                        const button = make('button', 'Copy', 'tool-btn tool-btn--ghost');
                        button.type = 'button';
                        button.addEventListener('click', () => copy(option.text, button));
                        item.appendChild(button);
                        list.appendChild(item);
                    });
                    showPanel(panel);
                    onFirstUse();
                    share({ inputs: Object.fromEntries(new FormData(form)), options: result.options.map((option) => option.text) });
                });
                form.addEventListener('reset', () => { root.querySelector('[data-result]').hidden = true; showError(root, ''); });
            },

            tracker(root) {
                const KEY = 'dyc-job-tracker-v1';
                const MAX_ROWS = 500;
                const form = root.querySelector('form');
                let rows = [];
                let persist = true;
                try { rows = JSON.parse(win.localStorage.getItem(KEY) || '[]'); } catch (error) { persist = false; }
                if (!Array.isArray(rows)) rows = [];
                const save = () => { if (persist) { try { win.localStorage.setItem(KEY, JSON.stringify(rows)); } catch (error) { persist = false; } } };
                const safeUrl = (value) => { try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch (error) { return ''; } };

                const render = () => {
                    const body = out(root, 'rows');
                    clear(body);
                    if (!rows.length) {
                        const empty = make('tr');
                        empty.setAttribute('data-empty', '');
                        const cell = make('td', 'No applications yet. Add your first one above.');
                        cell.colSpan = 7;
                        empty.appendChild(cell);
                        body.appendChild(empty);
                    }
                    rows.forEach((row, index) => {
                        const tr = make('tr');
                        const company = make('td');
                        const href = safeUrl(row.link);
                        if (href) {
                            const a = make('a', row.company);
                            a.href = href;
                            a.target = '_blank';
                            a.rel = 'noopener noreferrer';
                            company.appendChild(a);
                        } else company.textContent = row.company;
                        tr.appendChild(company);
                        tr.appendChild(make('td', row.role));
                        const statusCell = make('td');
                        const select = make('select');
                        select.setAttribute('aria-label', `Status for ${row.company}`);
                        TRACKER_STATUSES.forEach((status) => {
                            const option = make('option', status);
                            option.selected = status === row.status;
                            select.appendChild(option);
                        });
                        select.addEventListener('change', () => { row.status = select.value; save(); renderDue(); share(trackerSummary(rows)); });
                        statusCell.appendChild(select);
                        tr.appendChild(statusCell);
                        tr.appendChild(make('td', row.applied ? formatDate(row.applied) : ''));
                        tr.appendChild(make('td', row.followUp ? formatDate(row.followUp) : ''));
                        tr.appendChild(make('td', row.notes));
                        const actions = make('td');
                        const remove = make('button', 'Remove', 'tool-btn tool-btn--ghost');
                        remove.type = 'button';
                        remove.setAttribute('aria-label', `Remove ${row.company}`);
                        remove.addEventListener('click', () => { rows.splice(index, 1); save(); render(); share(trackerSummary(rows)); });
                        actions.appendChild(remove);
                        tr.appendChild(actions);
                        body.appendChild(tr);
                    });
                    renderDue();
                };
                const renderDue = () => {
                    const due = followUpsDue(rows, localToday());
                    const panel = root.querySelector('[data-due]');
                    const list = out(root, 'due');
                    clear(list);
                    due.forEach((row) => list.appendChild(make('li', `${row.company}, ${row.role}: follow-up date was ${formatDate(row.followUp)}.`)));
                    panel.hidden = !due.length;
                };
                const normalise = (row) => {
                    const trimmed = {};
                    TRACKER_COLUMNS.forEach((column) => { trimmed[column] = String(row[column] || '').slice(0, 300); });
                    return trimmed;
                };

                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const data = normalise(Object.fromEntries(new FormData(form)));
                    if (!data.company.trim() || !data.role.trim()) { showError(root, 'Please add the company and the role.'); return; }
                    if (rows.length >= MAX_ROWS) { showError(root, `The tracker holds up to ${MAX_ROWS} applications. Export and clear it first.`); return; }
                    showError(root, '');
                    rows.unshift(data);
                    save();
                    form.reset();
                    form.elements.status.value = 'Applied';
                    render();
                    onFirstUse();
                    share(trackerSummary(rows));
                });
                root.querySelector('[data-export]').addEventListener('click', () => {
                    if (!rows.length) { showError(root, 'Add an application before exporting.'); return; }
                    showError(root, '');
                    const blob = new Blob(['\ufeff', trackerToCsv(rows)], { type: 'text/csv;charset=utf-8' });
                    const url = win.URL.createObjectURL(blob);
                    const a = make('a');
                    a.href = url;
                    a.download = `job-applications-${localToday()}.csv`;
                    doc.body.appendChild(a);
                    a.click();
                    doc.body.removeChild(a);
                    win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
                    track('tool_download', { file_name: 'job-applications.csv' });
                });
                root.querySelector('[data-import]').addEventListener('change', (event) => {
                    const file = event.target.files[0];
                    if (!file) return;
                    const reader = new win.FileReader();
                    reader.onload = () => {
                        const imported = parseTrackerCsv(String(reader.result)).filter((row) => row.company.trim() && row.role.trim()).map(normalise);
                        if (!imported.length) { showError(root, 'No applications found. Use the tracker template columns: Company, Role, Status and so on.'); return; }
                        showError(root, '');
                        rows = imported.concat(rows).slice(0, MAX_ROWS);
                        save();
                        render();
                        share(trackerSummary(rows));
                    };
                    reader.readAsText(file);
                    event.target.value = '';
                });
                root.querySelector('[data-clear]').addEventListener('click', () => {
                    if (rows.length && win.confirm('Remove every application from this browser? Export a copy first if you need one.')) { rows = []; save(); render(); }
                });
                if (!persist) showError(root, 'Your browser is blocking local storage, so this list will be lost when you leave the page. Export it before you go.');
                render();
            },

            workbook(root) {
                root.querySelector('[data-print]').addEventListener('click', () => { track('tool_result', { action: 'print' }); share({ action: 'print' }); win.print(); });
            },
        };

        doc.querySelectorAll('[data-tool]').forEach((root) => {
            const bind = binders[root.dataset.tool];
            if (bind) bind(root);
        });
    }

    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initUi(document, window));
        else initUi(document, window);
    }
    api.initUi = initUi;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.DYCTools = api;
}(typeof window !== 'undefined' ? window : globalThis));
