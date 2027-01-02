'use strict';

(function (root) {
    const CHECKER = { href: '/tools/resume-checklist', label: 'Check your resume' };
    const WORKBOOK = { href: '/tools/interview-prep-workbook', label: 'Prepare answers in the interview workbook' };
    const INTRO = { href: '/tools/tell-me-about-yourself-builder', label: 'Build your “Tell me about yourself” answer' };
    const TRACKER = { href: '/tools/job-application-tracker', label: 'Track where you apply' };
    const PLANNER = { href: '/tools/placement-planner', label: 'Plan your weekly preparation' };
    const QUIZ_PAGE = { href: '/tools/interview-rejection-quiz', label: 'Find what is holding you back' };
    const QUIZ = {
        shortlisting: [CHECKER, 'resume'],
        introduction: [INTRO, 'mock'],
        nerves: [INTRO, 'mock'],
        projects: [WORKBOOK, 'mock'],
        hrfit: [WORKBOOK, 'mock'],
        fundamentals: [PLANNER, 'diagnosis'],
    };

    const step = (now, free, plan, second) => ({ now, free, plan, second: second || null });

    const STEPS = {
        'resume-builder': () => step('Read your resume aloud once and delete any line you could not explain in an interview.', CHECKER, 'resume'),
        'fresher-resume-template': () => step('Replace every placeholder with your own facts and remove sections you cannot fill honestly.', CHECKER, 'resume'),
        'resume-checklist': (data) => step(data.notes && !Object.keys(data.notes).length
            ? 'Ask one person to read your resume, then apply to a role that matches it and note where you applied.'
            : 'Fix the first item above, save a new version and check it again.', TRACKER, 'resume'),
        'linkedin-headline-generator': () => step('Paste the headline you like into LinkedIn, then make your resume say the same things.', CHECKER, 'social'),
        'tell-me-about-yourself-builder': () => step('Say this answer aloud three times today without reading it word for word.', WORKBOOK, 'mock', 'prep-pack'),
        'interview-prep-workbook': () => step('Pick three questions from the workbook and answer them aloud with a timer.', INTRO, 'mock', 'prep-pack'),
        'interview-practice': (data) => step(data.focusAreas
            ? `Practise ${data.focusAreas.split(',')[0]} again tomorrow, out loud and without notes.`
            : 'Run the full round again in two days, out loud and without notes.', WORKBOOK, 'mock', 'prep-pack'),
        'placement-planner': (data) => step(
            `This week, start with ${data.firstTask || 'the first area in your plan'} and block the hours in your calendar.`,
            null, 'placement', 'prep-pack',
        ),
        'interview-rejection-quiz': (data) => {
            const [free, plan] = QUIZ[data.primary] || [TRACKER, 'mock'];
            return step('Do the first of your three steps this week before changing anything else.', free, plan);
        },
        'job-application-tracker': (data) => {
            const count = (status) => Number(data.byStatus?.[status]) || 0;
            const sent = (Number(data.applications) || 0) - count('Saved');
            if (count('Interviewing') && !count('Offer')) {
                return step('You are reaching interviews. Write down each question you were asked while you still remember it.', INTRO, 'mock');
            }
            if (sent >= 5 && !count('Interviewing') && !count('Offer') && !count('Rejected')) {
                return step('Applications with no replies usually point to the resume or the fit. Check your resume against one job post.', CHECKER, 'resume');
            }
            return step('Keep the tracker up to date and set a follow-up date for every application you send.', QUIZ_PAGE, 'diagnosis');
        },
    };

    function nextStep(tool, data = {}) {
        return STEPS[tool] ? STEPS[tool](data) : null;
    }

    function initUi(doc, win) {
        const main = doc.querySelector('main[data-tool-page]');
        const slug = main && main.getAttribute('data-tool-page');
        const section = doc.querySelector('[data-tool]');
        if (!STEPS[slug] || !section) return;

        const make = (tag, text, className) => {
            const node = doc.createElement(tag);
            if (text != null) node.textContent = text;
            if (className) node.className = className;
            return node;
        };
        const link = (href, text, className, step, planId) => {
            const node = make('a', text, className);
            node.href = href;
            node.addEventListener('click', () => {
                if (typeof win.gtag === 'function') win.gtag('event', 'tool_next_step', { tool_name: slug, step, ...(planId && { plan_id: planId }) });
            });
            return node;
        };

        let panel = null;
        let current = null;
        let shown = '';
        let catalog = null;
        let request = null;

        const planNodes = () => {
            if (!catalog) return [];
            const find = (id) => catalog.plans?.find((plan) => plan.id === id && plan.price > 0);
            const offers = catalog.checkoutEnabled ? [current.plan, current.second].map(find).filter(Boolean) : [];
            const describe = (plan) => `${plan.name} · ₹${plan.price.toLocaleString('en-IN')} ${plan.period || ''}`.trim();
            const [first, second] = offers;
            if (!first) return [link('/#plans', 'See current plans', 'tool-btn tool-btn--ghost', 'plans')];
            const nodes = [
                make('p', describe(first), 'tool-nextstep__price'),
                link(`/?book=${first.id}`, catalog.buttonLabels?.plan || 'Book this session', 'tool-btn', 'plan', first.id),
            ];
            if (second) {
                const also = make('p', 'Or ', 'tool-nextstep__also');
                also.appendChild(link(`/?book=${second.id}`, describe(second), null, 'second_plan', second.id));
                nodes.push(also);
            }
            return nodes;
        };

        const render = () => {
            const nodes = [make('h2', 'What to do next'), make('p', current.now)];
            if (current.free) {
                const free = make('p');
                free.appendChild(link(current.free.href, `${current.free.label} (free)`, null, 'tool'));
                nodes.push(free);
            }
            nodes.push(...planNodes());
            const key = JSON.stringify(nodes.map((node) => [node.textContent, node.href, node.children.length]));
            if (key === shown) return;
            shown = key;
            panel.replaceChildren(...nodes);
        };

        doc.addEventListener('dyc:tool-output', (event) => {
            current = nextStep(slug, { ...event.detail?.data, ...event.detail?.hint });
            if (!panel) {
                panel = make('section', null, 'tool-nextstep no-print');
                section.parentNode.insertBefore(panel, section.nextSibling);
            }
            render();
            request ||= Promise.resolve()
                .then(() => win.fetch('/api/catalog'))
                .then((response) => (response.ok ? response.json() : Promise.reject(new Error('Catalog unavailable'))))
                .catch(() => ({ plans: [] }))
                .then((body) => { catalog = body; render(); });
        });
    }

    const api = { nextStep, initUi };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else {
        root.DYCNextStep = api;
        if (root.document) {
            if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', () => initUi(root.document, root));
            else initUi(root.document, root);
        }
    }
}(typeof window !== 'undefined' ? window : globalThis));
