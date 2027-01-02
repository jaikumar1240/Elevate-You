'use strict';

(() => {
    const $ = (id) => document.getElementById(id);
    const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (c) =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    let user;
    let catalog;
    let dirty = false;
    const when = (value) => {
        const date = new Date(value);
        return Number.isNaN(date.getTime()) ? value
            : date.toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    };
    const openPlans = new Set();
    const UNSAVED = 'You have changes that are not live yet.';
    const rupees = (value) => `₹${Number(value || 0).toLocaleString('en-IN')}`;

    function render() {
        $('catalogAnnouncement').value = catalog.announcement;
        $('catalogEnabled').checked = catalog.checkoutEnabled;
        $('catalogPlanButton').value = catalog.buttonLabels.plan;
        $('catalogPaymentButton').value = catalog.buttonLabels.payment;
        $('catalogPlans').innerHTML = catalog.plans.map((plan, index) => `
            <div class="plan-card" data-index="${index}">
                <details class="plan-card__box" data-plan="${escape(plan.id)}"${plan.isNew || openPlans.has(plan.id) ? ' open' : ''}>
                    <summary><span class="plan-card__name">${escape(plan.name)}</span>
                        <span class="plan-card__price">${rupees(plan.price)}</span>
                        <span class="plan-card__state${plan.active ? '' : ' is-hidden'}">${plan.active ? 'On website' : 'Hidden'}</span>
                        <span class="plan-card__edit"></span></summary>
                    <fieldset class="catalog-plan">
                        <legend class="visually-hidden">${escape(plan.name)}</legend>
                        <label class="check"><input name="active" type="checkbox" ${plan.active ? 'checked' : ''}>
                            <span>Show on website<small>Untick to archive it. People who already bought it are not affected.</small></span></label>
                        <div class="fields">
                            <label class="field">Name <input name="name" value="${escape(plan.name)}" required maxlength="80"></label>
                            <label class="field">Price in rupees <input name="price" type="number" value="${plan.price}" required min="0" max="1000000" step="0.01"></label>
                        </div>
                        <label class="field">Short description <textarea name="description" rows="2" required maxlength="600">${escape(plan.description)}</textarea></label>
                        <label class="field">What's included (one per line, up to 10)
                            <textarea name="features" rows="4" required>${escape(plan.features.join('\n'))}</textarea></label>
                        <div class="fields">
                            <label class="field">Text after the price <input name="period" value="${escape(plan.period)}" required maxlength="40"></label>
                            <label class="field">Label on the card (optional) <input name="badge" value="${escape(plan.badge)}" maxlength="40" placeholder="Most popular"></label>
                            <label class="field">${plan.isNew ? "Plan ID (can't be changed after publishing)" : "Plan ID (can't be changed)"} <input name="id" value="${escape(plan.id)}" ${plan.isNew ? '' : 'readonly'}
                                required pattern="[a-z][a-z0-9-]{0,39}" maxlength="40" title="Small letters, numbers and hyphens only"></label>
                        </div>
                    </fieldset>
                </details>
                <div class="plan-card__move">
                    <button type="button" data-move="-1" aria-label="Move ${escape(plan.name)} up" ${index === 0 ? 'disabled' : ''}>&uarr;</button>
                    <button type="button" data-move="1" aria-label="Move ${escape(plan.name)} down" ${index === catalog.plans.length - 1 ? 'disabled' : ''}>&darr;</button>
                </div>
            </div>`).join('');
        $('catalogHistory').innerHTML = catalog.history.length
            ? catalog.history.map((entry) => `<li>Version ${entry.revision} &middot; ${escape(when(entry.at))}
                &middot; ${escape(entry.by)}<br>${escape(entry.summary)}</li>`).join('')
            : '<li>No published changes yet.</li>';
    }

    async function request(method, body) {
        const token = await user.getIdToken();
        const response = await fetch('/api/admin/catalog', {
            method, cache: 'no-store',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            ...(body ? { body: JSON.stringify(body) } : {}),
        });
        if (response.status === 404) {
            throw new Error('The catalog API is not deployed. Deploy functions:api before Hosting, then reload this page.');
        }
        let result;
        try {
            result = await response.json();
        } catch {
            throw new Error(`Catalog service returned an invalid response (HTTP ${response.status}). Your draft is unchanged. Check the latest saved version before you retry publishing.`);
        }
        if (!response.ok) throw new Error(result.error || 'Could not load or save the catalog.');
        return result;
    }

    function readForm() {
        return {
            revision: catalog.revision,
            announcement: $('catalogAnnouncement').value,
            checkoutEnabled: $('catalogEnabled').checked,
            buttonLabels: { plan: $('catalogPlanButton').value, payment: $('catalogPaymentButton').value },
            plans: [...$('catalogPlans').querySelectorAll('fieldset')].map((fieldset) => {
                const field = (name) => fieldset.querySelector(`[name="${name}"]`);
                return {
                    id: field('id').value, name: field('name').value, price: Number(field('price').value),
                    description: field('description').value, period: field('period').value,
                    badge: field('badge').value, active: field('active').checked,
                    features: field('features').value.split('\n').map((line) => line.trim()).filter(Boolean),
                    isNew: !catalog.plans.some((plan) => !plan.isNew && plan.id === field('id').value),
                };
            }),
        };
    }

    $('catalogForm').addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!catalog || $('catalogSave').disabled) return;
        const draft = readForm();
        const savingUser = user;
        $('catalogSave').disabled = true;
        $('catalogFields').disabled = true;
        $('catalogStatus').textContent = 'Publishing...';
        try {
            const saved = await request('POST', draft);
            if (user !== savingUser) return;
            catalog = saved;
            dirty = false;
            render();
            $('catalogStatus').textContent = `Published version ${catalog.revision}. Your website now shows these changes.`;
        } catch (error) {
            if (user === savingUser) $('catalogStatus').textContent = error.message;
        } finally {
            if (user === savingUser) {
                $('catalogSave').disabled = false;
                $('catalogFields').disabled = false;
            }
        }
    });

    $('catalogAdd').addEventListener('click', () => {
        if (!catalog || $('catalogSave').disabled) return;
        if (catalog.plans.length >= 20) {
            $('catalogStatus').textContent = 'Up to 20 plans are supported, including archived plans.';
            return;
        }
        catalog = { ...catalog, ...readForm() };
        let id = 'new-plan';
        let suffix = 1;
        while (catalog.plans.some((plan) => plan.id === id)) id = `new-plan-${suffix++}`;
        catalog.plans.push({
            id, name: 'New plan', price: 99, period: '/ session', description: '',
            features: [''], badge: '', active: false, isNew: true,
        });
        dirty = true;
        render();
        $('catalogStatus').textContent = 'New plan added. It stays hidden until you tick "Show on website" and publish.';
    });

    $('catalogPlans').addEventListener('click', (event) => {
        const button = event.target.closest('[data-move]');
        if (!button || button.disabled || !catalog || $('catalogSave').disabled) return;
        const index = Number(button.closest('[data-index]').dataset.index);
        const next = index + Number(button.dataset.move);
        if (next < 0 || next >= catalog.plans.length) return;
        catalog = { ...catalog, ...readForm() };
        [catalog.plans[index], catalog.plans[next]] = [catalog.plans[next], catalog.plans[index]];
        dirty = true;
        render();
        $('catalogStatus').textContent = UNSAVED;
        const moved = $('catalogPlans').querySelector?.(`[data-index="${next}"]`);
        (moved?.querySelector(`[data-move="${button.dataset.move}"]:enabled`) || moved?.querySelector('[data-move]:enabled'))?.focus();
    });

    // "toggle" and "invalid" do not bubble, so listen on the way down.
    $('catalogPlans').addEventListener('toggle', (event) => {
        const { plan } = event.target.dataset;
        if (event.target.open) openPlans.add(plan);
        else openPlans.delete(plan);
    }, true);
    // A browser cannot point at a missing value inside a closed section.
    $('catalogForm').addEventListener('invalid', (event) => {
        const section = event.target.closest('details');
        if (section) section.open = true;
    }, true);

    $('catalogReload').addEventListener('click', () => {
        if (dirty && !window.confirm('Undo every change you have not published?')) return;
        if (user && (!$('catalogSave').disabled || !catalog)) window.initCatalogAdmin(user);
    });
    $('catalogForm').addEventListener('input', (event) => {
        dirty = true;
        const card = event.target.closest('.plan-card');
        if (card) {
            const active = card.querySelector('[name="active"]').checked;
            const state = card.querySelector('.plan-card__state');
            card.querySelector('.plan-card__name').textContent = card.querySelector('[name="name"]').value;
            card.querySelector('.plan-card__price').textContent = rupees(card.querySelector('[name="price"]').value);
            state.textContent = active ? 'On website' : 'Hidden';
            state.classList.toggle('is-hidden', !active);
        }
        $('catalogStatus').textContent = UNSAVED;
    });
    window.addEventListener('beforeunload', (event) => {
        if (!dirty) return;
        event.preventDefault();
        event.returnValue = '';
    });

    window.initCatalogAdmin = async (identity) => {
        user = identity;
        catalog = null;
        dirty = false;
        $('catalogSave').disabled = true;
        $('catalogFields').disabled = true;
        $('catalogPlans').innerHTML = '';
        $('catalogHistory').innerHTML = '';
        $('catalogAnnouncement').value = '';
        $('catalogEnabled').checked = false;
        $('catalogPlanButton').value = '';
        $('catalogPaymentButton').value = '';
        $('catalogStatus').textContent = '';
        if (!identity) return;
        $('catalogStatus').textContent = 'Loading plans...';
        try {
            const loaded = await request('GET');
            if (user !== identity) return;
            catalog = loaded;
            dirty = false;
            render();
            $('catalogSave').disabled = false;
            $('catalogFields').disabled = false;
            $('catalogStatus').textContent = 'Everything here is live.';
        } catch (error) {
            if (user === identity) {
                $('catalogStatus').textContent = error.message;
                $('catalogFields').disabled = false;
            }
        }
    };
})();
