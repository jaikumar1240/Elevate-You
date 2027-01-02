'use strict';

(function (root) {
    const ROLES = { software: 'Software / IT', data: 'Data / analytics', business: 'Sales, business or operations', general: 'Another role' };
    const ROUNDS = { hr: 'HR round', role: 'Technical or role round', project: 'Project discussion' };

    const q = (id, area, question, ...covers) => ({ id, area, q: question, covers });

    const HR = [
        q('hr-intro', 'Introduction', 'Tell me about yourself.', 'What you study or do now', 'One project or experience, and your part in it', 'The role you want and why'),
        q('hr-why', 'Why this role', 'Why do you want this role?', 'Something specific about the company or the work', 'A skill or project that matches it', 'What you want to learn next'),
        q('hr-strength', 'Strengths and weaknesses', 'What is your biggest strength?', 'One strength that matters for this role', 'A real example of using it', 'What happened because of it'),
        q('hr-weakness', 'Strengths and weaknesses', 'What is one weakness you are working on?', 'A real weakness you can manage', 'What you are doing about it', 'One sign of progress'),
        q('hr-team', 'Situation stories', 'Tell me about a problem you faced while working with others.', 'The situation in one or two lines', 'What you did yourself', 'How it ended and what you learned'),
        q('hr-practical', 'Practical questions', 'Are you open to relocation, shifts or a probation period?', 'A clear yes, no or condition', 'A short reason', 'When you can join'),
        q('hr-ask', 'Your questions for them', 'Do you have any questions for us?', 'A question about the first months in the role', 'A question about how work is taught or reviewed', 'Nothing only about leave or perks yet'),
    ];

    const PROJECT = [
        q('pr-walk', 'Explaining your project', 'Walk me through one project, internship or college activity you are proud of.', 'The problem it solved', 'Your own part', 'The result, or what exists now'),
        q('pr-hard', 'Problem solving', 'What was the hardest part, and how did you get past it?', 'One specific difficulty', 'What you tried', 'What finally worked'),
        q('pr-choice', 'Explaining your choices', 'Why did you choose that tool or method?', 'What you needed it to do', 'One other option you considered', 'Why this one fitted better'),
        q('pr-check', 'Checking your work', 'How did you check that it worked?', 'What "working" meant', 'How you tested or verified it', 'One thing you found and fixed'),
        q('pr-mine', 'Your own contribution', 'What did you do yourself, and what did others do?', 'Exactly what was yours', 'How you worked with the others', 'What you can explain in detail'),
        q('pr-again', 'Reflection', 'What would you do differently if you did it again?', 'One real limitation', 'The change you would make', 'Why it would be better'),
    ];

    const ROLE_QUESTIONS = {
        software: [
            q('sw-oop', 'Programming basics', 'Explain object-oriented programming using an example from your own code.', 'Class and object', 'At least one of inheritance, encapsulation or polymorphism', 'Your example'),
            q('sw-keys', 'Databases', 'What is the difference between a primary key and a foreign key?', 'A primary key identifies each row', 'A foreign key points to a row in another table', 'A small example with two tables'),
            q('sw-structures', 'Data structures', 'When would you use a linked list instead of an array?', 'How each stores items', 'Cost of reading by position', 'Cost of inserting or removing'),
            q('sw-debug', 'Debugging', 'Your program gives the wrong output. How do you find the bug?', 'Reproduce it with a small input', 'Narrow down where the value goes wrong', 'Fix it and test again'),
            q('sw-web', 'Web basics', 'What happens when you type a website address and press Enter?', 'DNS finds the server', 'The browser sends a request and gets a response', 'The page is rendered'),
            q('sw-git', 'Tools', 'Two people changed the same file. What do you do in Git?', 'What a merge conflict is', 'How you read and resolve it', 'How you check the code still works'),
        ],
        data: [
            q('da-having', 'SQL', 'What is the difference between WHERE and HAVING?', 'WHERE filters rows before grouping', 'HAVING filters groups after grouping', 'A short example'),
            q('da-join', 'SQL', 'Explain an inner join and a left join with an example.', 'Inner join keeps matching rows only', 'Left join keeps every row from the left table', 'What appears when there is no match'),
            q('da-missing', 'Cleaning data', 'How would you handle missing values in a dataset?', 'Find out why they are missing', 'Options: remove, fill or keep as unknown', 'Say what your choice could distort'),
            q('da-average', 'Statistics', 'When would you report the median instead of the average?', 'What each one means', 'The effect of extreme values', 'A real example such as salaries'),
            q('da-drop', 'Problem solving', 'Sales fell last month. How would you find out why?', 'Check that the numbers are correct', 'Split by product, place or time', 'Say what you would do with the answer'),
            q('da-chart', 'Explaining data', 'Tell me about a chart or analysis you made and what it showed.', 'The question you were answering', 'How you got and cleaned the data', 'What someone could decide from it'),
        ],
        business: [
            q('bz-sell', 'Selling', 'Sell me a product you use every day.', 'Ask what the buyer needs first', 'Link one feature to that need', 'Ask for a next step'),
            q('bz-price', 'Handling customers', 'A customer says your price is too high. What do you say?', 'Listen and ask what they compare it with', 'Explain the value for their need', 'Stay honest about what you can offer'),
            q('bz-priority', 'Work habits', 'You have more tasks than time today. How do you decide?', 'Check deadlines and who is affected', 'Agree priorities with your manager', 'Tell people early about what will be late'),
            q('bz-ten', 'Finding customers', 'How would you find the first ten customers for a new service?', 'Who the customer is', 'Where you would reach them', 'How you would follow up'),
            q('bz-mismatch', 'Attention to detail', 'Two records do not match. How do you find which is right?', 'Compare with the original source', 'Find where the difference entered', 'Correct it and note the reason'),
            q('bz-company', 'Company knowledge', 'What do you know about our company and its customers?', 'What the company sells', 'Who buys it', 'Why that interests you'),
        ],
        general: [
            q('gn-work', 'Role understanding', 'What do you think this role involves day to day?', 'Two or three real tasks', 'The skills they need', 'Which of them you have tried'),
            q('gn-skill', 'Role skills', 'Which skill for this role are you strongest in? Show it with an example.', 'The skill', 'Where you used it', 'The result'),
            q('gn-learn', 'Learning', 'How do you learn something you have not done before?', 'Your first step', 'How you practise', 'A recent example'),
            q('gn-two', 'Work habits', 'Two tasks are due today and you cannot finish both. What do you do?', 'Check which matters more', 'Tell the people affected early', 'Offer a realistic time'),
            q('gn-mistake', 'Situation stories', 'Tell me about a mistake you made and how you fixed it.', 'What happened, honestly', 'What you did to fix it', 'What you do differently now'),
        ],
    };

    function questionsFor(role, round) {
        if (round === 'project') return PROJECT;
        if (round === 'role') return ROLE_QUESTIONS[role] || ROLE_QUESTIONS.general;
        return HR;
    }

    const DAY = 864e5;
    const toTime = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || '') ? Date.parse(`${iso}T00:00:00Z`) : NaN);
    const toIso = (time) => new Date(time).toISOString().slice(0, 10);
    const RANK = { blank: 0, rough: 1, good: 2 };
    const isWeak = (result) => result.rating !== 'good' || result.covered < result.total / 2;
    const weakAreas = (results) => [...new Set(results.filter(isWeak).sort((a, b) => RANK[a.rating] - RANK[b.rating]).map((result) => result.area))];
    const MAINTAIN = [
        'Say your three longest answers again and cut anything you would not say to a person.',
        'Prepare one more real example you can use for a situation question.',
        'Read the job description and note how each requirement matches something you have done.',
    ];
    const FULL_RUN = 'Full run: answer every question in order without notes.';

    // Whole days before the interview (today included) when it is close, otherwise one entry a week.
    function prepPlan(results, { today, date } = {}) {
        const now = toTime(today);
        const days = Math.round((toTime(date) - now) / DAY);
        const dated = days >= 0;
        const weekly = dated && days > 14;
        let count = 7;
        if (dated) count = weekly ? Math.min(12, Math.ceil(days / 7)) : Math.max(1, days);
        const weak = weakAreas(results);
        const slots = Math.max(1, count - 1);
        const entries = Array.from({ length: count }, (_, index) => {
            const when = weekly ? { week: index + 1 } : { date: toIso(now + index * DAY) };
            const last = count > 1 && index === count - 1;
            let focus = [];
            if (!last && weak.length) {
                focus = weak.length > slots
                    ? weak.filter((_, i) => Math.floor(i * slots / weak.length) === index)
                    : [weak[index % weak.length]];
            }
            let task = MAINTAIN[index % MAINTAIN.length];
            if (focus.length) task = 'Write three points for each of these answers, say them aloud twice, then once without looking.';
            if (last) task = FULL_RUN;
            if (count === 1) task = focus.length ? `Say these answers aloud twice. ${FULL_RUN}` : FULL_RUN;
            return Object.assign(when, { focus, task });
        });
        return { weak, entries, weekly };
    }

    function aiPrompt(role, round, weakAreas = []) {
        return [
            `Act as an interviewer for a fresher in India. The role area is "${ROLES[role] || ROLES.general}" and this is the ${ROUNDS[round] || ROUNDS.hr}.`,
            'Ask one question at a time and wait for my answer.',
            weakAreas.length ? `Spend most of the time on these areas, which I find hard: ${weakAreas.join(', ')}.` : 'Include follow-up questions about the details of my answers.',
            'After each answer, tell me what was clear, what was missing and one follow-up you would ask.',
            'Do not invent experience, marks or skills for me. If my answer lacks a fact, ask me for it.',
        ].join('\n');
    }

    function practiceSummary(role, round, results) {
        const count = (rating) => results.filter((result) => result.rating === rating).length;
        return {
            role: ROLES[role] || ROLES.general,
            round: ROUNDS[round] || ROUNDS.hr,
            answered: results.length,
            saidWell: count('good'),
            rough: count('rough'),
            couldNotAnswer: count('blank'),
            focusAreas: weakAreas(results).join(', '),
        };
    }

    const PLAN_KEY = 'dyc-interview-plan-v1';
    const DRAFT_KEY = 'dyc-practice-intro';
    const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
    const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
    const showDate = (iso) => new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(toTime(iso)));
    const localDate = () => { const now = new Date(); return toIso(now.getTime() - now.getTimezoneOffset() * 60000); };

    function initUi(doc, win, options = {}) {
        const page = doc.querySelector('[data-tool="practice"]');
        if (!page) return;
        const el = (name) => page.querySelector(`[data-ip="${name}"]`);
        const make = (tag, text) => {
            const node = doc.createElement(tag);
            if (text != null) node.textContent = text;
            return node;
        };
        const track = (action) => {
            if (typeof win.gtag === 'function') win.gtag('event', 'tool_result', { tool_name: 'interview-practice', action });
        };

        let draft = '';
        try {
            draft = win.sessionStorage.getItem(DRAFT_KEY) || '';
            win.sessionStorage.removeItem(DRAFT_KEY);
        } catch (error) { /* storage blocked */ }
        if (draft) el('round').value = 'hr';

        let role = '';
        let round = '';
        let list = [];
        let index = 0;
        let results = [];
        let ticks = [];
        let timer = null;
        let seconds = 0;

        const showTime = () => { el('timer').textContent = `${clock(seconds)} · aim for 60 to 90 seconds`; };
        const stopTimer = () => { if (timer !== null) win.clearInterval(timer); timer = null; };

        const showMic = (message) => { el('mic').textContent = message; el('mic').hidden = !message; };
        let take = 0;
        let asked = 0;
        let recorder = null;
        let stream = null;
        let audioUrl = '';

        const closeStream = (media) => media.getTracks().forEach((track_) => track_.stop());
        const stopRecording = () => {
            take += 1;
            if (recorder && recorder.state === 'recording') recorder.stop();
            recorder = null;
            if (stream) closeStream(stream);
            stream = null;
        };
        const dropAudio = () => {
            if (audioUrl) win.URL.revokeObjectURL(audioUrl);
            audioUrl = '';
            el('playback').removeAttribute('src');
            el('playback').hidden = true;
        };
        const record = async () => {
            const mine = take;
            try {
                const media = await win.navigator.mediaDevices.getUserMedia({ audio: true });
                if (mine !== take) { closeStream(media); return; }
                stream = media;
                const mimeType = MIME_TYPES.find((type) => win.MediaRecorder.isTypeSupported(type));
                const chunks = [];
                const question = asked;
                const current = new win.MediaRecorder(media, mimeType ? { mimeType } : {});
                current.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
                current.onstop = () => {
                    if (question !== asked || !chunks.length) return;
                    audioUrl = win.URL.createObjectURL(new win.Blob(chunks, { type: current.mimeType || mimeType }));
                    el('playback').src = audioUrl;
                    el('playback').hidden = false;
                    showMic('Play it back. The recording stays on this device and is removed when you move on.');
                };
                current.start();
                recorder = current;
                showMic('Recording on this device only.');
            } catch (error) {
                showMic('The microphone is not available, so this answer is not recorded. You can still practise aloud.');
            }
        };

        const leaveQuestion = () => {
            asked += 1;
            stopTimer();
            stopRecording();
            dropAudio();
            showMic('');
        };

        const ask = () => {
            const item = list[index];
            leaveQuestion();
            seconds = 0;
            showTime();
            el('progress').textContent = `Question ${index + 1} of ${list.length}`;
            el('question').textContent = item.q;
            el('draft').hidden = !(draft && item.id === 'hr-intro');
            el('draft-text').textContent = draft;
            el('start').hidden = false;
            el('done').hidden = true;
            el('review').hidden = true;
            el('finish').hidden = !results.length;
            el('question').focus();
        };

        const showPlan = (done) => {
            const plan = prepPlan(done, { today: options.today || localDate(), date: el('date').value });
            const summary = practiceSummary(role, round, done);
            el('headline').textContent = `You rated ${summary.answered} ${summary.answered === 1 ? 'answer' : 'answers'}: ${summary.saidWell} said well, ${summary.rough} rough, ${summary.couldNotAnswer} could not answer`;
            el('plan').replaceChildren(...plan.entries.map((entry) => {
                const li = make('li');
                li.appendChild(make('strong', entry.week ? `Week ${entry.week}` : showDate(entry.date)));
                li.appendChild(make('span', `${entry.focus.length ? ` ${entry.focus.join(', ')}.` : ''} ${entry.task}`));
                return li;
            }));
            el('prompt').value = aiPrompt(role, round, plan.weak);
            try { win.localStorage.setItem(PLAN_KEY, JSON.stringify({ role, round, date: el('date').value, results: done })); } catch (error) { /* storage blocked */ }
            el('form').hidden = true;
            el('session').hidden = true;
            el('result').hidden = false;
            return summary;
        };

        const finish = () => {
            leaveQuestion();
            const summary = showPlan(results);
            el('headline').focus();
            track('finish');
            doc.dispatchEvent(new win.CustomEvent('dyc:tool-output', { detail: { data: summary } }));
        };

        const rate = (rating) => {
            const item = list[index];
            results.push({ area: item.area, covered: ticks.filter((box) => box.checked).length, total: item.covers.length, rating });
            index += 1;
            if (index >= list.length) finish();
            else ask();
        };

        el('form').addEventListener('submit', (event) => {
            event.preventDefault();
            role = el('role').value;
            round = el('round').value;
            list = questionsFor(role, round);
            index = 0;
            results = [];
            el('form').hidden = true;
            el('result').hidden = true;
            el('session').hidden = false;
            ask();
            track('start');
        });

        el('start').addEventListener('click', () => {
            el('start').hidden = true;
            el('done').hidden = false;
            seconds = 0;
            showTime();
            timer = win.setInterval(() => { seconds += 1; showTime(); }, 1000);
            el('done').focus();
            return el('record').checked ? record() : undefined;
        });

        el('done').addEventListener('click', () => {
            stopTimer();
            stopRecording();
            el('done').hidden = true;
            ticks = [];
            el('covers').replaceChildren(...list[index].covers.map((point) => {
                const label = make('label');
                label.className = 'tool-check';
                const box = make('input');
                box.type = 'checkbox';
                ticks.push(box);
                label.appendChild(box);
                label.appendChild(make('span', point));
                return label;
            }));
            el('review').hidden = false;
            el('review').focus();
        });

        el('rate-good').addEventListener('click', () => rate('good'));
        el('rate-rough').addEventListener('click', () => rate('rough'));
        el('rate-blank').addEventListener('click', () => rate('blank'));
        el('finish').addEventListener('click', finish);
        el('print').addEventListener('click', () => { track('print'); win.print(); });
        win.addEventListener('pagehide', stopRecording);
        el('restart').addEventListener('click', () => {
            el('result').hidden = true;
            el('form').hidden = false;
            el('role').focus();
        });

        el('quit').addEventListener('click', () => {
            leaveQuestion();
            el('session').hidden = true;
            el('form').hidden = false;
            el('role').focus();
        });

        let saved = null;
        try {
            const stored = JSON.parse(win.localStorage.getItem(PLAN_KEY));
            if (stored?.results?.length && stored.results.every((result) => typeof result?.area === 'string' && result.rating in RANK)) saved = stored;
        } catch (error) { /* nothing usable saved */ }
        el('saved').hidden = !saved;
        el('show-saved').addEventListener('click', () => {
            ({ role, round } = saved);
            el('date').value = saved.date || '';
            el('saved').hidden = true;
            showPlan(saved.results);
            el('headline').focus();
        });
    }

    const api = { ROLES, ROUNDS, questionsFor, prepPlan, aiPrompt, practiceSummary, initUi };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else {
        root.DYCPractice = api;
        if (root.document) {
            if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => initUi(root.document, root));
            else initUi(root.document, root);
        }
    }
}(typeof window !== 'undefined' ? window : globalThis));
