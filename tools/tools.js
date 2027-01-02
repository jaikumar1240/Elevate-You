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
    const isRealDate = (value) => !Number.isNaN(parseDate(value)) && isoDate(parseDate(value)) === value;
    const formatDate = (iso, month = 'short') => (isRealDate(iso)
        ? new Intl.DateTimeFormat('en-IN', { day: 'numeric', month, year: 'numeric', timeZone: 'UTC' }).format(parseDate(iso))
        : iso);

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

    const WEAK_TASKS = ['Pick your weakest topic from recent practice and revise it twice', 'Write better answers for the three questions you handled worst'];
    const AREA_TASKS = {
        'Aptitude and reasoning': ['Solve 20 percentage, ratio and average questions against a timer', 'Solve 20 time, work and speed questions and redo the ones you missed', 'Practise series, coding-decoding and seating puzzles', 'Take one timed aptitude section and list your two weakest topics'],
        'Core subject fundamentals': ['List the topics your target job posts mention most and revise two', 'Revise two more topics and explain each aloud without notes', 'Answer ten questions on the topics you have revised so far'],
        'Spoken communication': ['Record a one-minute introduction, listen back and fix one habit', 'Explain one topic you studied aloud for two minutes without notes', 'Read one article aloud and summarise it in five spoken sentences'],
        'Role-skill practice': ['Read three real job posts and practise the skill that appears most', 'Do one timed practice task for your target role', 'Redo a task you struggled with and note what changed'],
        'Aptitude revision': ['Take one timed aptitude mock and review every wrong answer', 'Redo the questions you got wrong in earlier practice'],
        'Resume rewrite': ['List your projects, roles and results that are true, with numbers where you have them', 'Rewrite your bullets to say what you did, the tool and the result', 'Run the free resume checker and fix what it finds', 'Match the top of your resume to one real job post, using only skills you have'],
        'LinkedIn and Naukri profiles': ['Write your LinkedIn headline and About section', 'Complete your Naukri profile: key skills, projects and resume headline', 'Ask a classmate or senior what is unclear in your profiles'],
        'Mock interviews': ['Answer five common HR questions aloud with a timer', 'Practise "Tell me about yourself" until it sounds like speech', 'Explain your main project to someone and answer their follow-up questions', 'Do one full mock interview and write down what you could not answer'],
        'Applications and referrals': ['Apply to five roles that match your skills and log them in the tracker', 'Send a short, specific referral request to two seniors or alumni', 'Follow up on older applications and note what changed'],
        'Fix weak areas': WEAK_TASKS,
        'Revise weak areas': WEAK_TASKS,
        'Resume and profiles': ['Run the free resume checker, fix what it finds and update your profiles', 'Check your resume and profiles show the same dates, titles and skills'],
    };
    const PROJECT_STEPS = ['Pick one small project your target job would care about and write the problem in two lines', 'Build the smallest version that works', 'Improve one thing and note why you chose it', 'Write it up: the problem, your role, one decision and the result'];
    // Fields replace only the tasks that differ by branch; the rest stay common.
    const FIELDS = {
        software: {
            label: 'Software and IT',
            'Core subject fundamentals': ['Revise OOP and explain each idea with your own example', 'Revise databases: keys, normalisation and joins', 'Revise operating systems: processes, threads and memory', 'Revise networks: what happens when a browser requests a page'],
            'Role-skill practice': ['Solve five array and string problems and note the pattern in each', 'Solve five problems on hashing and two pointers', 'Solve four problems on stacks, queues and linked lists', 'Solve four problems on trees and recursion'],
            project: ['Pick a small app idea and list its three core features', 'Build the smallest working version and push it to GitHub', 'Add error handling and a short README', 'Record a demo and practise explaining one trade-off'],
        },
        data: {
            label: 'Data and analytics',
            'Core subject fundamentals': ['Revise averages, median, spread and percentages on real numbers', 'Revise probability basics and what a correlation does not prove', 'Revise SQL joins, grouping and subqueries'],
            'Role-skill practice': ['Write ten SQL queries on a public dataset', 'Build one Excel pivot table and chart and explain what it shows', 'Clean a messy dataset and write down each decision', 'Build a one-page dashboard that answers one question'],
            project: ['Pick one question and a public dataset that can answer it', 'Clean and explore the data', 'Chart the findings and write what they do and do not show', 'Write a short summary and practise explaining it'],
        },
        core: {
            label: 'Core engineering',
            'Core subject fundamentals': ['Revise two core subjects of your branch from your syllabus', 'Explain three principles of your branch aloud with an example each', 'Solve exam-style questions for one core subject'],
            'Role-skill practice': ['Practise the design or analysis software your target job posts name', 'Work one problem from your branch end to end and note your assumptions', 'Read how one plant or product in your target industry works'],
            project: ['Pick one problem from your branch and write it in two lines', 'Do the design, calculation or simulation', 'Check the result and note its limits', 'Write it up and practise explaining it'],
        },
        commerce: {
            label: 'Commerce and finance',
            'Core subject fundamentals': ['Revise journal entries and the three financial statements', 'Revise ratio analysis and what each ratio tells you', 'Revise the GST and tax basics your target roles mention'],
            'Role-skill practice': ['Practise Excel lookups, pivot tables and conditional sums', 'Read one company annual report summary and note three observations', 'Work one business case: what you would check first and why'],
            project: ['Pick a company and one question about its performance', 'Collect three years of its numbers in a sheet', 'Analyse the trend and write what may explain it', 'Make a one-page summary and practise presenting it'],
        },
        marketing: {
            label: 'Marketing and sales',
            'Core subject fundamentals': ['Revise audience, positioning and the sales funnel', 'Take one brand campaign and write what it tried to change'],
            'Role-skill practice': ['Practise a two-minute sales pitch and answer three objections', 'Draft three posts or ads for one product and say who each is for', 'Work out reach, click and conversion rates from sample numbers'],
            project: ['Pick a small business or college event and set one goal', 'Write the plan: audience, message and channel', 'Run a small version or mock it up', 'Write what happened, using real numbers only'],
        },
    };

    function weeklyTasks(plan, field) {
        const bank = Object.assign({ project: PROJECT_STEPS }, AREA_TASKS, Object.prototype.hasOwnProperty.call(FIELDS, field) ? FIELDS[field] : null);
        const end = plan.phases[plan.phases.length - 1].endDate;
        return plan.phases.flatMap((phase) => {
            const length = phase.endWeek - phase.startWeek + 1;
            return Array.from({ length }, (unused, i) => {
                const startDate = isoDate(parseDate(phase.startDate) + i * 7 * DAY);
                const weekEnd = isoDate(parseDate(startDate) + 6 * DAY);
                const tasks = phase.focus.map(({ area }) => {
                    if (area !== 'One portfolio project') return `${area}: ${bank[area][i % bank[area].length]}`;
                    // Spread the project steps over the stage, combining steps when it is short.
                    const from = Math.floor((i * bank.project.length) / length);
                    const to = Math.max(from + 1, Math.floor(((i + 1) * bank.project.length) / length));
                    return `${area}: ${bank.project.slice(from, to).join('; then ')}`;
                });
                return { week: phase.startWeek + i, phase: phase.name, startDate, endDate: weekEnd < end ? weekEnd : end, tasks };
            });
        });
    }

    function nextPlanner(saved, input, today) {
        const same = Boolean(saved) && saved.targetDate === input.targetDate && saved.field === input.field;
        return { ...input, start: same ? saved.start : today, done: same ? saved.done : [] };
    }

    function readPlanner(text) {
        let saved;
        try { saved = JSON.parse(text); } catch (error) { return null; }
        if (!saved || !isRealDate(saved.start) || typeof saved.field !== 'string') return null;
        if (!planPlacement({ targetDate: saved.targetDate, today: saved.start, hoursPerWeek: saved.hoursPerWeek }).ok) return null;
        return { ...saved, done: Array.isArray(saved.done) ? saved.done : [] };
    }

    const planEvents = (weeks, today) => weeks.filter((week) => week.endDate >= today).map((week) => ({
        date: week.startDate < today ? today : week.startDate,
        title: `Placement prep week ${week.week}: ${week.phase}`,
        description: week.tasks.join('\n'),
    }));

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

    function parseSkills(value) {
        const seen = new Set();
        return String(value == null ? '' : value).split(/[,\n·|]+/).map(trimEnd).filter((skill) => {
            const key = skill.toLowerCase();
            if (!skill || seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    const sentence = (text) => (text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : '');
    const listWords = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : list[0] || '');

    function buildAbout(input) {
        const role = trimEnd(input.role);
        const skills = parseSkills(input.skills).slice(0, 5);
        if (!role || !skills.length) return '';
        const intro = [
            sentence(trimEnd(input.status)),
            `I am aiming for ${role} roles.`,
            `My main ${skills.length === 1 ? 'skill is' : 'skills are'} ${listWords(skills)}.`,
        ].filter(Boolean).join(' ');
        const done = [trimEnd(input.work), trimEnd(input.proof)].map(sentence).filter(Boolean).join(' ');
        return [intro, done, `If you are hiring or can share advice about ${role} roles, I would be glad to connect.`].filter(Boolean).join('\n\n');
    }

    // Order matters: a branch or finance word beats the more general "design" or "analyst".
    const SKILL_IDEAS = [
        [/mechanic|automobile|production/i, ['AutoCAD', 'SolidWorks', 'Engineering drawing', 'Manufacturing processes', 'Quality control', 'Excel']],
        [/civil|construction|site engineer/i, ['AutoCAD', 'STAAD.Pro', 'Quantity estimation', 'Site supervision', 'Surveying', 'Excel']],
        [/electric|electronic|embedded/i, ['Circuit analysis', 'MATLAB', 'PCB design', 'PLC basics', 'Embedded C', 'Testing and debugging']],
        [/\bhr\b|human resource|recruit|talent/i, ['Recruitment', 'Resume screening', 'Interview scheduling', 'Excel', 'Employee onboarding', 'Communication']],
        [/sales|business development|\bbd[ea]\b/i, ['Lead generation', 'CRM basics', 'Cold calling', 'Negotiation', 'Product demos', 'Excel']],
        [/market|\bseo\b|content|social media/i, ['SEO', 'Google Analytics', 'Content writing', 'Social media marketing', 'Canva', 'Email campaigns']],
        [/account|financ|audit|bank|\btax/i, ['Advanced Excel', 'Tally', 'GST basics', 'Financial statements', 'Bank reconciliation', 'Financial modelling']],
        [/data|analy|business intelligence/i, ['Excel', 'SQL', 'Python', 'Power BI', 'Statistics', 'Data cleaning']],
        [/design|\bui\b|\bux\b/i, ['Figma', 'Wireframing', 'Prototyping', 'User research', 'Visual design', 'Design systems']],
        [/front.?end|react|angular|\bweb\b/i, ['JavaScript', 'HTML', 'CSS', 'React', 'Git', 'Responsive design', 'REST APIs']],
        [/develop|software|program|back.?end|full.?stack|java|python|android|\bios\b|cloud|devops|test|\bqa\b/i, ['Data structures and algorithms', 'Git', 'SQL', 'REST APIs', 'Object-oriented programming', 'Unit testing']],
    ];

    function skillIdeas(role, listed) {
        const match = SKILL_IDEAS.find(([pattern]) => pattern.test(String(role || '')));
        if (!match) return [];
        const have = new Set(parseSkills(listed).map((skill) => skill.toLowerCase()));
        return match[1].filter((skill) => !have.has(skill.toLowerCase())).slice(0, 6);
    }

    function profilePrompt(input) {
        const facts = [
            ['Current status', input.status],
            ['Role I want', input.role],
            ['Skills', input.skills],
            ['A project or task I did', input.work],
            ['Proof', input.proof],
        ].filter(([, value]) => clean(value)).map(([label, value]) => `- ${label}: ${clean(value)}`);
        return [
            'Help me improve my LinkedIn profile. I am a student or fresher in India.',
            'Use only these facts about me:',
            ...facts,
            '',
            'Write 3 headline options under 220 characters, and an About section under 1,500 characters whose first two lines are the strongest.',
            'Do not invent experience, numbers, tools or achievements. If something important is missing, ask me before writing.',
            'Write in plain, simple English. Do not use words like "passionate", "expert" or "guru".',
        ].join('\n');
    }

    function buildHeadlines(input) {
        const role = trimEnd(input.role);
        const status = trimEnd(input.status);
        const proof = trimEnd(input.proof);
        const skills = parseSkills(input.skills).slice(0, 5);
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

    // Spreadsheets in India often save 2027-01-05 back as 05-01-2027.
    const readDate = (value) => {
        const match = /^\s*(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})\s*$/.exec(value || '');
        const iso = match && `${match[3]}-${match[2].padStart(2, '0')}-${match[1].padStart(2, '0')}`;
        return iso && isRealDate(iso) ? iso : value;
    };

    /** Saved rows may hold day-month-year dates from a spreadsheet import made before dates were converted. */
    function readSavedRows(raw) {
        const rows = JSON.parse(raw || '[]');
        if (!Array.isArray(rows)) return [];
        return rows.filter((row) => row && typeof row === 'object')
            .map((row) => ({ ...row, applied: readDate(row.applied || ''), followUp: readDate(row.followUp || '') }));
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
            row.applied = readDate(row.applied);
            row.followUp = readDate(row.followUp);
            return row;
        });
    }

    function followUpsDue(rows, today) {
        return rows
            .filter((row) => isRealDate(row.followUp) && row.followUp <= today && FOLLOW_UP_STATUSES.includes(row.status))
            .sort((a, b) => (a.followUp < b.followUp ? -1 : a.followUp > b.followUp ? 1 : 0));
    }

    function followUpEvents(rows, today) {
        return rows
            .filter((row) => isRealDate(row.followUp) && row.followUp >= today && FOLLOW_UP_STATUSES.includes(row.status))
            .map((row) => ({
                date: row.followUp,
                title: `Follow up: ${row.company}, ${row.role}`,
                description: 'Open your tracker: https://debugyourcareer.in/tools/job-application-tracker',
            }));
    }

    function followUpMessage({ company, role, applied, status }) {
        const write = (subject, greeting, body) => `Subject: ${subject}\n\n${greeting}\n\n${body}\n\nThank you,\n[Your name]`;
        if (status === 'Applied') {
            const when = Number.isNaN(parseDate(applied)) ? '' : ` on ${formatDate(applied, 'long')}`;
            return write(`Following up on my ${role} application`, 'Hello,', `I applied for the ${role} role at ${company}${when}. I am still interested and can share anything else that helps. Could you tell me the current status of my application?`);
        }
        if (status === 'Referral asked') {
            return write(`Following up on my referral request for the ${role} role`, 'Hi [their name],', `I wanted to check whether you could look at my request to refer me for the ${role} role at ${company}. It is completely fine if that is not possible. I can send my resume and the job link again if that helps.`);
        }
        if (status === 'Interviewing') {
            return write(`Following up on my ${role} interview`, 'Hello,', `Thank you for considering me for the ${role} role at ${company}. I am still interested. Could you tell me about the next step and when I can expect to hear from you?`);
        }
        return '';
    }

    function buildCalendar(events, today) {
        const compact = (iso) => iso.replace(/-/g, '');
        const escape = (value) => String(value == null ? '' : value).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
        const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DebugYourCareer//Free tools//EN'];
        // The ID comes from the entry itself: calendars overwrite events that share one.
        const uid = (title) => [...String(title)].reduce((hash, char) => Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0, 2166136261).toString(16);
        events.filter((item) => !Number.isNaN(parseDate(item.date))).forEach((item) => {
            lines.push(
                'BEGIN:VEVENT',
                `UID:${compact(item.date)}-${uid(item.title)}@debugyourcareer.in`,
                `DTSTAMP:${compact(today)}T000000Z`,
                `DTSTART;VALUE=DATE:${compact(item.date)}`,
                `DTEND;VALUE=DATE:${compact(isoDate(parseDate(item.date) + DAY))}`,
                `SUMMARY:${escape(item.title)}`,
                `DESCRIPTION:${escape(item.description)}`,
                'END:VEVENT',
            );
        });
        const fold = (line) => {
            let folded = '';
            let size = 0;
            for (const char of line) {
                const code = char.codePointAt(0);
                const bytes = code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
                if (size + bytes > 75) { folded += '\r\n '; size = 1; }
                folded += char;
                size += bytes;
            }
            return folded;
        };
        return lines.concat('END:VCALENDAR').map(fold).concat('').join('\r\n');
    }

    function trackerHint(rows) {
        const sent = rows.filter((row) => row.status !== 'Saved');
        if (sent.length < 10) return '';
        const reached = sent.filter((row) => row.status === 'Interviewing' || row.status === 'Offer').length;
        if (!reached) return `${sent.length} applications sent and none is marked Interviewing or Offer. That often points to the resume or the fit: tailor the top of your resume to one job post and compare the replies.`;
        return `${reached} of ${sent.length} applications are marked Interviewing or Offer. Check what those had in common, such as the role, the source or a referral, and do more of that.`;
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

    // The practice page reads this once. A new tab starts with a copy of this tab's session storage.
    function rehearseIntro(win, text) {
        const key = 'dyc-practice-intro';
        const url = '/tools/interview-practice';
        try { win.sessionStorage.setItem(key, text); } catch (error) { /* practice still opens without the draft */ }
        if (!win.open(url, '_blank')) { win.location.assign(url); return; }
        try { win.sessionStorage.removeItem(key); } catch (error) { /* storage blocked */ }
    }

    const api = {
        rehearseIntro,
        buildIntroAnswer, planPlacement, weeklyTasks, nextPlanner, readPlanner, planEvents, FIELDS, REJECTION_BLOCKERS, REJECTION_QUESTIONS, diagnoseRejection, buildHeadlines, buildAbout, skillIdeas, profilePrompt,
        TRACKER_COLUMNS, TRACKER_STATUSES, trackerToCsv, parseTrackerCsv, followUpsDue, trackerSummary, followUpMessage, buildCalendar, trackerHint, followUpEvents, readSavedRows,
    };

    function initUi(doc, win) {
        const pageEl = doc.querySelector('[data-tool-page]');
        const pageName = pageEl ? pageEl.dataset.toolPage : 'unknown';
        const track = (name, params) => {
            if (typeof win.gtag === 'function') win.gtag('event', name, Object.assign({ tool_name: pageName }, params));
        };
        const pad = (n) => String(n).padStart(2, '0');
        const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
        const make = (tag, text, className) => {
            const node = doc.createElement(tag);
            if (text != null) node.textContent = text;
            if (className) node.className = className;
            return node;
        };
        const out = (root, name) => root.querySelector(`[data-out="${name}"]`);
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
        const download = (name, parts, type) => {
            const url = win.URL.createObjectURL(new Blob(parts, { type }));
            const a = make('a');
            a.href = url;
            a.download = name;
            doc.body.appendChild(a);
            a.click();
            doc.body.removeChild(a);
            win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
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
        // `hint` only steers the on-page next step; the lead card sends `data` alone.
        const share = (data, hint) => { doc.dispatchEvent(new win.CustomEvent('dyc:tool-output', { detail: { data, hint } })); };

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
                        showError(root, `Please add ${listWords(result.missing.map((key) => labels[key]))}.`);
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
                root.querySelector('[data-rehearse]').addEventListener('click', () => {
                    track('tool_next_step', { step: 'rehearse' });
                    rehearseIntro(win, out(root, 'text').textContent);
                });
            },

            planner(root) {
                const KEY = 'dyc-placement-plan-v1';
                const form = root.querySelector('form');
                const panel = root.querySelector('[data-result]');
                let saved = null;
                let persist = true;
                let viewing = 1;
                let weeks = [];
                try { saved = readPlanner(win.localStorage.getItem(KEY)); } catch (error) { persist = false; }
                form.elements.target.min = localToday();
                const save = () => {
                    if (!persist) return;
                    try { win.localStorage.setItem(KEY, JSON.stringify(saved)); } catch (error) {
                        persist = false;
                        showError(root, 'Your browser is blocking storage, so ticks will be lost when you leave this page.');
                    }
                };

                const showProgress = () => {
                    const total = weeks.reduce((sum, week) => sum + week.tasks.length, 0);
                    const done = weeks.reduce((sum, week) => sum + week.tasks.filter((task, i) => saved.done.includes(`${week.week}-${i}`)).length, 0);
                    setOut(root, 'progress', `${done} of ${total} tasks done`);
                };
                const showWeek = () => {
                    const week = weeks[viewing - 1];
                    setOut(root, 'week-title', `Week ${week.week} · ${week.phase} · ${formatDate(week.startDate)} to ${formatDate(week.endDate)}`);
                    const box = out(root, 'tasks');
                    clear(box);
                    week.tasks.forEach((task, i) => {
                        const key = `${week.week}-${i}`;
                        const label = make('label', null, 'tool-check');
                        const input = make('input');
                        input.type = 'checkbox';
                        input.checked = saved.done.includes(key);
                        input.addEventListener('change', () => {
                            saved.done = saved.done.filter((item) => item !== key).concat(input.checked ? [key] : []);
                            save();
                            showProgress();
                        });
                        label.appendChild(input);
                        label.appendChild(make('span', task));
                        box.appendChild(label);
                    });
                    root.querySelector('[data-prev]').disabled = viewing === 1;
                    root.querySelector('[data-next]').disabled = viewing === weeks.length;
                };

                const render = () => {
                    const today = localToday();
                    const plan = planPlacement({ targetDate: saved.targetDate, today: saved.start, hoursPerWeek: saved.hoursPerWeek });
                    weeks = weeklyTasks(plan, saved.field);
                    viewing = weeks.filter((week) => week.startDate <= today).length || 1;
                    const left = Math.ceil((parseDate(saved.targetDate) - parseDate(today)) / (7 * DAY));
                    setOut(root, 'headline', left > 0
                        ? `${left} ${left === 1 ? 'week' : 'weeks'} to go, at ${saved.hoursPerWeek} hours a week`
                        : 'Your target date has arrived. Choose a new date to build a fresh plan.');
                    setOut(root, 'note', plan.note);
                    const container = out(root, 'phases');
                    clear(container);
                    plan.phases.forEach((phase) => {
                        const card = make('div', null, 'tool-phase');
                        card.appendChild(make('h4', phase.name));
                        const span = phase.startWeek === phase.endWeek ? `Week ${phase.startWeek}` : `Weeks ${phase.startWeek} to ${phase.endWeek}`;
                        card.appendChild(make('p', `${span} · ${formatDate(phase.startDate)} to ${formatDate(phase.endDate)}`));
                        const list = make('ul');
                        phase.focus.forEach((item) => list.appendChild(make('li', `${item.area}: ${item.hours} hours a week`)));
                        card.appendChild(list);
                        container.appendChild(card);
                    });
                    showWeek();
                    showProgress();
                    panel.hidden = false;
                    return plan;
                };

                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const input = { targetDate: form.elements.target.value, hoursPerWeek: Number(form.elements.hours.value), field: form.elements.field.value };
                    const plan = planPlacement({ targetDate: input.targetDate, today: localToday(), hoursPerWeek: input.hoursPerWeek });
                    if (!plan.ok) { showError(root, plan.error); panel.hidden = true; return; }
                    const next = nextPlanner(saved, input, localToday());
                    if (saved && saved.done.length && !next.done.length && !win.confirm('This builds a new plan from today and clears your ticks. Continue?')) return;
                    showError(root, '');
                    saved = next;
                    save();
                    render();
                    showPanel(panel);
                    onFirstUse();
                    share({ targetDate: form.elements.target.value, hoursPerWeek: Number(form.elements.hours.value), weeks: plan.weeks }, { firstTask: plan.phases[0].focus[0].area });
                });
                root.querySelector('[data-prev]').addEventListener('click', () => { viewing -= 1; showWeek(); });
                root.querySelector('[data-next]').addEventListener('click', () => { viewing += 1; showWeek(); });
                root.querySelector('[data-calendar]').addEventListener('click', () => {
                    const events = planEvents(weeks, localToday());
                    if (!events.length) { showError(root, 'Your target date has passed. Choose a new date first.'); return; }
                    showError(root, '');
                    download('placement-plan.ics', [buildCalendar(events, localToday())], 'text/calendar;charset=utf-8');
                    track('tool_download', { file_name: 'placement-plan.ics' });
                });
                root.querySelector('[data-reset]').addEventListener('click', () => {
                    if (!win.confirm('Delete this plan and its ticks from this device?')) return;
                    saved = null;
                    try { win.localStorage.removeItem(KEY); } catch (error) { /* storage blocked */ }
                    form.reset();
                    panel.hidden = true;
                    showError(root, '');
                });

                if (saved) {
                    form.elements.target.value = saved.targetDate;
                    form.elements.hours.value = saved.hoursPerWeek;
                    form.elements.field.value = saved.field;
                    render();
                }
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
                const panel = root.querySelector('[data-result]');
                const labels = { role: 'the role you want', skills: 'at least one skill' };
                const aboutBox = () => out(root, 'about').textContent;
                root.querySelector('[data-copy-about]').addEventListener('click', (event) => copy(aboutBox(), event.currentTarget));
                root.querySelector('[data-copy-prompt]').addEventListener('click', (event) => copy(out(root, 'prompt').value, event.currentTarget));
                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const input = Object.fromEntries(new FormData(form));
                    const result = buildHeadlines(input);
                    if (!result.ok) {
                        showError(root, `Please add ${listWords(result.missing.map((key) => labels[key]))}.`);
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
                    setOut(root, 'about', buildAbout(input));
                    setOut(root, 'about-tip', String(input.work || '').trim() || String(input.proof || '').trim()
                        ? ''
                        : 'Add a project or task you did and generate again. It is the strongest line in an About section.');
                    const ideas = skillIdeas(input.role, input.skills);
                    const ideaList = out(root, 'skills');
                    clear(ideaList);
                    ideas.forEach((skill) => ideaList.appendChild(make('li', skill)));
                    root.querySelector('[data-skills]').hidden = !ideas.length;
                    out(root, 'prompt').value = profilePrompt(input);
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
                try { rows = readSavedRows(win.localStorage.getItem(KEY)); } catch (error) { persist = false; }
                let editing = null;
                const submit = form.querySelector('[type="submit"]');
                const addLabel = submit.textContent;
                const cancel = root.querySelector('[data-cancel]');
                const save = () => { if (persist) { try { win.localStorage.setItem(KEY, JSON.stringify(rows)); } catch (error) { persist = false; } } };
                const safeUrl = (value) => { try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch (error) { return ''; } };
                const button = (text, label, onClick) => {
                    const node = make('button', text, 'tool-btn tool-btn--ghost');
                    node.type = 'button';
                    node.setAttribute('aria-label', label);
                    node.addEventListener('click', () => onClick(node));
                    return node;
                };
                const resetForm = () => {
                    editing = null;
                    form.reset();
                    form.elements.status.value = 'Applied';
                    submit.textContent = addLabel;
                    cancel.hidden = true;
                };
                const startEdit = (row) => {
                    editing = row;
                    TRACKER_COLUMNS.forEach((column) => { form.elements[column].value = row[column] || ''; });
                    submit.textContent = 'Save changes';
                    cancel.hidden = false;
                    showError(root, '');
                    form.scrollIntoView({ block: 'nearest' });
                    form.elements.company.focus();
                };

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
                        select.addEventListener('change', () => {
                            row.status = select.value;
                            if (row === editing) form.elements.status.value = row.status;
                            save();
                            render();
                            share(trackerSummary(rows));
                        });
                        statusCell.appendChild(select);
                        tr.appendChild(statusCell);
                        tr.appendChild(make('td', row.applied ? formatDate(row.applied) : ''));
                        tr.appendChild(make('td', row.followUp ? formatDate(row.followUp) : ''));
                        tr.appendChild(make('td', row.notes));
                        const actions = make('td', null, 'tool-row-actions');
                        actions.appendChild(button('Edit', `Edit ${row.company}`, () => startEdit(row)));
                        const message = followUpMessage(row);
                        if (message) actions.appendChild(button('Copy follow-up', `Copy follow-up message for ${row.company}`, (node) => copy(message, node)));
                        actions.appendChild(button('Remove', `Remove ${row.company}`, () => {
                            rows.splice(index, 1);
                            if (row === editing) resetForm();
                            save();
                            render();
                            share(trackerSummary(rows));
                        }));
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
                    const hint = trackerHint(rows);
                    setOut(root, 'hint', hint);
                    root.querySelector('[data-hint]').hidden = !hint;
                };
                const normalise = (row) => {
                    const trimmed = {};
                    TRACKER_COLUMNS.forEach((column) => { trimmed[column] = String(row[column] || '').slice(0, 300); });
                    return trimmed;
                };
                form.addEventListener('submit', (event) => {
                    event.preventDefault();
                    const data = normalise(Object.fromEntries(TRACKER_COLUMNS.map((column) => [column, form.elements[column].value])));
                    if (!data.company.trim() || !data.role.trim()) { showError(root, 'Please add the company and the role.'); return; }
                    if (!editing && rows.length >= MAX_ROWS) { showError(root, `The tracker holds up to ${MAX_ROWS} applications. Export and clear it first.`); return; }
                    showError(root, '');
                    if (editing) {
                        // The date box shows nothing for a date it cannot read, so keep what was saved.
                        ['applied', 'followUp'].forEach((key) => { if (!data[key] && !isRealDate(editing[key])) data[key] = editing[key] || ''; });
                        Object.assign(editing, data);
                    } else rows.unshift(data);
                    save();
                    resetForm();
                    render();
                    onFirstUse();
                    share(trackerSummary(rows));
                });
                cancel.addEventListener('click', () => { resetForm(); showError(root, ''); });
                root.querySelector('[data-export]').addEventListener('click', () => {
                    if (!rows.length) { showError(root, 'Add an application before exporting.'); return; }
                    showError(root, '');
                    download(`job-applications-${localToday()}.csv`, ['\ufeff', trackerToCsv(rows)], 'text/csv;charset=utf-8');
                    track('tool_download', { file_name: 'job-applications.csv' });
                });
                root.querySelector('[data-calendar]').addEventListener('click', () => {
                    const events = followUpEvents(rows, localToday());
                    if (!events.length) { showError(root, 'Add a follow-up date of today or later to an open application first.'); return; }
                    showError(root, '');
                    download('follow-ups.ics', [buildCalendar(events, localToday())], 'text/calendar;charset=utf-8');
                    track('tool_download', { file_name: 'follow-ups.ics' });
                });
                root.querySelector('[data-import]').addEventListener('change', (event) => {
                    const file = event.target.files[0];
                    if (!file) return;
                    const reader = new win.FileReader();
                    reader.onload = () => {
                        const imported = parseTrackerCsv(String(reader.result)).filter((row) => row.company.trim() && row.role.trim()).map(normalise);
                        if (!imported.length) { showError(root, 'No applications found. Use the tracker template columns: Company, Role, Status and so on.'); return; }
                        showError(root, '');
                        resetForm();
                        rows = imported.concat(rows).slice(0, MAX_ROWS);
                        save();
                        render();
                        share(trackerSummary(rows));
                    };
                    reader.readAsText(file);
                    event.target.value = '';
                });
                root.querySelector('[data-clear]').addEventListener('click', () => {
                    if (rows.length && win.confirm('Remove every application from this browser? Export a copy first if you need one.')) { rows = []; resetForm(); save(); render(); }
                });
                if (!persist) showError(root, 'Your browser is blocking local storage, so this list will be lost when you leave the page. Export it before you go.');
                cancel.hidden = true;
                render();
            },

            workbook(root) {
                const KEY = 'dyc-workbook-v1';
                const fields = [...root.querySelectorAll('textarea[data-wb]')];
                const grow = (field) => {
                    field.style.height = 'auto';
                    field.style.height = field.value ? `${field.scrollHeight}px` : '';
                };
                let answers = {};
                try { answers = JSON.parse(win.localStorage.getItem(KEY)) || {}; } catch (error) { /* nothing usable saved */ }
                fields.forEach((field) => {
                    field.value = typeof answers[field.dataset.wb] === 'string' ? answers[field.dataset.wb] : '';
                    grow(field);
                    field.addEventListener('input', () => {
                        answers[field.dataset.wb] = field.value;
                        grow(field);
                        try { win.localStorage.setItem(KEY, JSON.stringify(answers)); } catch (error) {
                            showError(root, 'Your browser is blocking storage, so print or save a PDF before you leave this page.');
                        }
                    });
                });
                win.addEventListener('beforeprint', () => fields.forEach(grow));
                root.querySelector('[data-clear]').addEventListener('click', () => {
                    if (!win.confirm('Clear every answer typed into this workbook on this device?')) return;
                    answers = {};
                    try { win.localStorage.removeItem(KEY); } catch (error) { /* storage blocked */ }
                    fields.forEach((field) => { field.value = ''; grow(field); });
                });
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
