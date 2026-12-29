'use strict';

(function (root) {
    const api = {};
    const CONSENT_VERSION = '2026-12-29';
    const CONSENT_TEXT = 'I am 18 or older and I agree that DebugYourCareer may store my name, mobile number, email and the details I entered in this tool, '
        + 'and may contact me by phone, WhatsApp or email about career guidance and its sessions. '
        + 'I can withdraw this at any time by writing to jaikumar1240@gmail.com.';

    function normalizePhone(raw) {
        let digits = String(raw || '').replace(/\D/g, '');
        if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
        if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
        return /^[6-9]\d{9}$/.test(digits) ? digits : '';
    }

    /** Mirrors the server's checks so mistakes are caught before anything is sent. */
    function validateForm(input) {
        const values = {
            name: String(input.name || '').trim().replace(/\s+/g, ' ').slice(0, 80),
            phone: normalizePhone(input.phone),
            email: String(input.email || '').trim().toLowerCase().slice(0, 254),
        };
        const errors = {};
        if (values.name.length < 2) errors.name = 'Please enter your name.';
        if (!values.phone) errors.phone = 'Enter a valid 10-digit mobile number.';
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(values.email)) errors.email = 'Enter a valid email address.';
        if (input.consent !== true) errors.consent = 'Tick the box if you want us to contact you.';
        return { ok: Object.keys(errors).length === 0, errors, values };
    }

    function buildPayload({ values, tool, data, attribution, website }) {
        return {
            name: values.name,
            phone: values.phone,
            email: values.email,
            tool,
            data: data && typeof data === 'object' ? data : {},
            attribution: attribution && typeof attribution === 'object' ? attribution : {},
            consent: true,
            consentVersion: CONSENT_VERSION,
            consentText: CONSENT_TEXT,
            website: website || '',
        };
    }

    const ATTRIBUTION_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'fbclid', 'gclid', 'landing_page', 'referrer'];
    const ATTRIBUTION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

    /** Same first-touch record the main site keeps (dyc.attribution), read-only. */
    function readAttribution({ stored, search, href, referrer, now }) {
        const pick = (source) => {
            const out = {};
            ATTRIBUTION_KEYS.forEach((key) => {
                const value = source[key];
                if (typeof value === 'string' && value) out[key] = value.slice(0, 500);
            });
            return out;
        };
        const fresh = stored && typeof stored === 'object' && stored.data && typeof stored.data === 'object'
            && now - Number(stored.savedAt) < ATTRIBUTION_TTL_MS;
        if (fresh) return pick(stored.data);
        const params = new URLSearchParams(search || '');
        const current = {};
        ATTRIBUTION_KEYS.slice(0, 7).forEach((key) => { current[key] = params.get(key) || ''; });
        current.landing_page = href;
        current.referrer = referrer;
        return pick(current);
    }

    /** The only network call in this file, made after the student ticked the box and pressed send. */
    async function submitLead(fetchImpl, payload) {
        const failure = (error) => ({ ok: false, error });
        let response;
        try {
            response = await fetchImpl('/api/tool-lead', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'omit',
                body: JSON.stringify(payload),
            });
        } catch (error) {
            return failure('We could not send this. Check your connection and try again.');
        }
        if (response.ok) return { ok: true };
        let message = '';
        try { message = (await response.json()).error || ''; } catch (error) { /* no readable body */ }
        return failure(typeof message === 'string' && message ? message : 'We could not send this right now. Please try again in a few minutes.');
    }

    /** What the browser will send, shown to the student before they decide. */
    function previewText(payload) {
        const { name, phone, email, tool, data, attribution } = payload;
        return JSON.stringify({ name, phone, email, tool, data, attribution }, null, 2);
    }

    function initUi(doc, win) {
        const page = doc.querySelector('[data-tool-page]');
        const slug = page ? page.dataset.toolPage : '';
        const section = doc.querySelector('[data-tool]');
        if (!slug || slug === 'hub' || !section) return;

        const make = (tag, text, className) => {
            const node = doc.createElement(tag);
            if (text != null) node.textContent = text;
            if (className) node.className = className;
            return node;
        };
        const field = (id, labelText, attrs) => {
            const wrap = make('div', null, 'tool-field');
            const label = make('label', labelText);
            label.htmlFor = id;
            const input = make('input');
            input.id = id;
            Object.keys(attrs).forEach((key) => input.setAttribute(key, attrs[key]));
            wrap.appendChild(label);
            wrap.appendChild(input);
            return { wrap, input };
        };

        let latest = {};
        let card = null;
        let refs = null;
        let sending = false;

        const readStored = () => {
            try { return JSON.parse(win.localStorage.getItem('dyc.attribution')); } catch (error) { return null; }
        };
        const currentPayload = () => buildPayload({
            values: {
                name: refs.name.value.trim(), phone: refs.phone.value.trim(), email: refs.email.value.trim(),
            },
            tool: slug,
            data: latest,
            attribution: readAttribution({ stored: readStored(), search: win.location.search, href: win.location.href, referrer: doc.referrer, now: Date.now() }),
            website: refs.website.value,
        });
        const refreshPreview = () => { if (refs) refs.preview.textContent = previewText(currentPayload()); };
        const setError = (message) => { refs.error.textContent = message; refs.error.hidden = !message; };

        function build() {
            card = make('aside');
            card.className = 'tool-lead no-print';
            card.setAttribute('aria-labelledby', 'toolLeadTitle');
            card.setAttribute('data-tool-lead', '');
            card.appendChild(make('h2', 'Want a coach to go through this with you?')).id = 'toolLeadTitle';
            card.appendChild(make('p', 'This is optional, and the tool works the same without it. If you share your details, DebugYourCareer can contact you about 1:1 career guidance.'));

            const form = make('form', null, 'tool-form');
            form.noValidate = true;
            const name = field('lead-name', 'Your name', { name: 'name', type: 'text', autocomplete: 'name', maxlength: '80', required: '' });
            const phone = field('lead-phone', 'Mobile number', { name: 'phone', type: 'tel', inputmode: 'numeric', autocomplete: 'tel-national', maxlength: '20', required: '' });
            const email = field('lead-email', 'Email', { name: 'email', type: 'email', autocomplete: 'email', maxlength: '254', required: '' });
            const trap = field('lead-website', 'Leave this empty', { name: 'website', type: 'text', tabindex: '-1', autocomplete: 'off' });
            trap.wrap.className = 'tool-lead__trap';
            trap.wrap.setAttribute('aria-hidden', 'true');
            [name.wrap, phone.wrap, email.wrap, trap.wrap].forEach((node) => form.appendChild(node));

            const consentRow = make('label', null, 'tool-check tool-field--wide');
            const consent = make('input');
            consent.type = 'checkbox';
            consent.name = 'consent';
            consentRow.appendChild(consent);
            consentRow.appendChild(make('span', CONSENT_TEXT));
            form.appendChild(consentRow);

            const notice = make('p', null, 'tool-hint tool-field--wide');
            notice.appendChild(doc.createTextNode('See how we use these details in the '));
            const policy = make('a', 'privacy notice');
            policy.href = '/privacy';
            notice.appendChild(policy);
            notice.appendChild(doc.createTextNode('. Nothing is sent until you press the button.'));
            form.appendChild(notice);

            const details = make('details', null, 'tool-field--wide');
            details.appendChild(make('summary', 'See exactly what will be sent'));
            const preview = make('pre', null, 'tool-lead__preview');
            details.appendChild(preview);
            form.appendChild(details);

            const actions = make('div', null, 'tool-actions');
            const button = make('button', 'Send my details', 'tool-btn');
            button.type = 'submit';
            actions.appendChild(button);
            form.appendChild(actions);
            card.appendChild(form);

            const error = make('p', null, 'tool-error');
            error.setAttribute('role', 'alert');
            error.hidden = true;
            card.appendChild(error);
            const done = make('p', null, 'tool-result');
            done.setAttribute('role', 'status');
            done.hidden = true;
            card.appendChild(done);

            refs = { form, name: name.input, phone: phone.input, email: email.input, website: trap.input, consent, preview, button, error, done };
            form.addEventListener('input', refreshPreview);
            form.addEventListener('submit', onSubmit);
            section.parentNode.insertBefore(card, section.nextSibling);
        }

        async function onSubmit(event) {
            event.preventDefault();
            if (sending) return;
            const form = validateForm({ name: refs.name.value, phone: refs.phone.value, email: refs.email.value, consent: refs.consent.checked });
            [['name', refs.name], ['phone', refs.phone], ['email', refs.email], ['consent', refs.consent]].forEach(([key, input]) => {
                if (form.errors[key]) input.setAttribute('aria-invalid', 'true');
                else input.removeAttribute('aria-invalid');
            });
            if (!form.ok) {
                const first = Object.keys(form.errors)[0];
                setError(Object.values(form.errors).join(' '));
                refs[first].focus();
                return;
            }
            setError('');
            sending = true;
            refs.button.disabled = true;
            refs.button.textContent = 'Sending…';
            const result = await submitLead(win.fetch.bind(win), currentPayload());
            sending = false;
            refs.button.disabled = false;
            refs.button.textContent = 'Send my details';
            if (!result.ok) { setError(result.error); return; }
            if (typeof win.gtag === 'function') win.gtag('event', 'tool_lead_submit', { tool_name: slug });
            refs.form.hidden = true;
            refs.done.textContent = `Thank you, ${form.values.name.split(' ')[0]}. We have your details and will get in touch on the number or email you gave us.`;
            refs.done.hidden = false;
        }

        doc.addEventListener('dyc:tool-output', (event) => {
            const data = event.detail && event.detail.data;
            latest = data && typeof data === 'object' ? data : {};
            if (!card) build();
            refreshPreview();
        });
    }

    api.CONSENT_VERSION = CONSENT_VERSION;
    api.CONSENT_TEXT = CONSENT_TEXT;
    api.validateForm = validateForm;
    api.buildPayload = buildPayload;
    api.readAttribution = readAttribution;
    api.submitLead = submitLead;
    api.previewText = previewText;
    api.initUi = initUi;
    if (typeof document !== 'undefined') {
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => initUi(document, window));
        else initUi(document, window);
    }
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.DYCLead = api;
}(typeof window !== 'undefined' ? window : globalThis));
