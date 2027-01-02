'use strict';

const crypto = require('crypto');
const express = require('express');
const logger = require('firebase-functions/logger');
const { validateLead, validateToolLead, isLeadId, clean } = require('./validate');
const { CURRENCY } = require('./config');
const { REMINDER_DELAY_MS } = require('./reminders');
const { validateResume, validateLinks, createFileStore, MAX_UPLOADS } = require('./materials');
const { defaultCatalog, readCatalog, publicCatalog, validateCatalog, catalogChanges } = require('./catalog');

// Async plans: the buyer sends something to review instead of choosing a call time.
const PLAN_MATERIALS = { resume: 'resume', social: 'links' };
const CHECKOUT_EVENTS = new Set(['checkout_opened', 'checkout_closed', 'payment_failed']);
const newResumeToken = () => crypto.randomBytes(18).toString('base64url');

/** An error whose message is safe to show the visitor. */
const publicError = (status, message) => Object.assign(new Error(message), { status, publicMessage: message });

/** What the buyer may see about the resume or links they sent. */
const publicMaterials = ({ kind, state, fileName, links }) => ({ kind, state, ...(fileName ? { fileName } : {}), ...(links ? { links } : {}) });

const sourceName = (a = {}) => a.utm_source || (a.fbclid ? 'facebook' : a.gclid ? 'google' : 'direct');
const toolName = (slug) => (slug.charAt(0).toUpperCase() + slug.slice(1).replace(/-/g, ' ')).replace(/linkedin/i, 'LinkedIn');

/** Small per-instance rate limiter (best effort; instances are short-lived). */
function rateLimiter({ windowMs, max }) {
    const hits = new Map();
    return (req, res, next) => {
        const key = `${req.path}:${clientIp(req)}`;
        const now = Date.now();
        const entry = hits.get(key);
        if (!entry || entry.reset < now) {
            hits.set(key, { count: 1, reset: now + windowMs });
        } else if (++entry.count > max) {
            return res.status(429).json({ error: 'Too many requests. Please try again in a minute.' });
        }
        if (hits.size > 5000) hits.clear();
        next();
    };
}

function clientIp(req) {
    const fwd = req.headers['x-forwarded-for'];
    return (typeof fwd === 'string' ? fwd.split(',')[0].trim() : '') || req.ip || '';
}

function safeEqual(a, b) {
    const ab = Buffer.from(String(a));
    const bb = Buffer.from(String(b));
    return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/**
 * Builds the Express app. All side-effecting dependencies are injected so the
 * funnel can be unit-tested without Firebase, Razorpay, Meta or Gmail.
 */
function createApp(deps) {
    const { db, FieldValue, getConfig, createRazorpay, sendMetaEvent, sendAlert, createBookingUrl } = deps;
    const leads = () => db.collection('leads');
    const toolSubmissions = () => db.collection('toolSubmissions');
    const orders = () => db.collection('orders');
    const payments = () => db.collection('payments');
    const files = createFileStore(db);

    const app = express();
    app.disable('x-powered-by');
    app.set('trust proxy', true);
    app.use((req, res, next) => {
        res.set('Cache-Control', 'no-store');
        next();
    });
    app.use(express.json({ limit: '256kb' }));

    const router = express.Router();
    // Express 4 doesn't forward rejected promises to the error handler.
    for (const method of ['get', 'post']) {
        const original = router[method].bind(router);
        router[method] = (path, ...handlers) => original(path, ...handlers.map(
            (h) => (req, res, next) => Promise.resolve(h(req, res, next)).catch(next),
        ));
    }

    const historyEntry = (type, extra = {}) => ({ type, at: new Date().toISOString(), ...extra });

    router.get('/catalog', async (req, res) => {
        res.set('Cache-Control', 'no-store').json(publicCatalog(await readCatalog(db)));
    });

    async function requireAdmin(req, res, next) {
        const token = /^Bearer (\S+)$/.exec(req.headers.authorization || '')?.[1];
        if (!token) return res.status(401).json({ error: 'Admin sign-in required.' });
        let identity;
        try {
            identity = await deps.verifyIdToken(token);
        } catch {
            return res.status(401).json({ error: 'Sign-in expired. Please sign in again.' });
        }
        if (!identity.email_verified || identity.email !== getConfig().adminEmail) {
            return res.status(403).json({ error: 'Admin access required.' });
        }
        req.adminEmail = identity.email;
        next();
    }

    router.get('/admin/catalog', requireAdmin, async (req, res) => {
        res.set('Cache-Control', 'no-store').json(await readCatalog(db));
    });

    // Honours a withdrawal or deletion request: removes what a student shared
    // through the tools. Payment and booking records are kept for accounting.
    router.post('/admin/leads/:leadId/erase-tool-data', requireAdmin, async (req, res) => {
        const { leadId } = req.params;
        if (!isLeadId(leadId)) return res.status(400).json({ error: 'Invalid lead.' });
        const ref = leads().doc(leadId);
        const snap = await ref.get();
        if (!snap.exists) return res.status(404).json({ error: 'Lead not found.' });
        const stored = await toolSubmissions().where('leadId', '==', leadId).get();
        await Promise.all(stored.docs.map((item) => item.ref.delete()));
        const lead = snap.data();
        const toolOnly = lead.status === 'tool_lead' && !lead.planId && !lead.contactInquiry && !lead.totalPaid;
        if (toolOnly) {
            await ref.delete();
        } else {
            await ref.update({
                toolLead: FieldValue.delete(), toolLastAt: FieldValue.delete(), updatedAt: FieldValue.serverTimestamp(),
                history: FieldValue.arrayUnion(historyEntry('tool_data_erased', { by: req.adminEmail, submissions: stored.size })),
            });
        }
        res.json({ erased: stored.size, leadDeleted: toolOnly });
    });

    // Deletes resumes and links on request. Payment records are kept for accounting.
    router.post('/admin/leads/:leadId/erase-materials', requireAdmin, async (req, res) => {
        const { leadId } = req.params;
        if (!isLeadId(leadId)) return res.status(400).json({ error: 'Invalid lead.' });
        const ref = leads().doc(leadId);
        const removed = await db.runTransaction(async (tx) => {
            const lead = (await tx.get(ref)).data();
            const received = Object.entries(lead?.materials || {}).filter(([, sent]) => sent.state === 'received');
            if (!received.length) return [];
            const erased = Object.fromEntries(received.map(([id, { kind, count }]) => [id, { kind, state: 'erased', count }]));
            for (const [id, materials] of Object.entries(erased)) tx.update(payments().doc(id), { materials });
            tx.update(ref, {
                materials: { ...lead.materials, ...erased }, updatedAt: FieldValue.serverTimestamp(),
                history: FieldValue.arrayUnion(historyEntry('materials_erased', { by: req.adminEmail })),
            });
            return received;
        });
        await Promise.all(removed.map(([id, sent]) => files.remove(id, sent)));
        res.json({ erased: removed.length });
    });

    router.get('/admin/materials/:paymentId/file', requireAdmin, async (req, res) => {
        const { paymentId } = req.params;
        const snap = await payments().doc(paymentId).get();
        const sent = snap.exists ? snap.data().materials : null;
        const bytes = sent?.uploadId ? await files.read(paymentId, sent) : null;
        if (!bytes) return res.status(404).json({ error: 'File not found.' });
        res.set({
            'Content-Type': sent.contentType,
            'Content-Disposition': `attachment; filename="resume"; filename*=UTF-8''${encodeURIComponent(sent.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`)}`,
            'X-Content-Type-Options': 'nosniff',
        });
        res.end(bytes);
    });

    router.post('/admin/catalog', requireAdmin, async (req, res) => {
        const validationError = validateCatalog(req.body);
        if (validationError) return res.status(400).json({ error: validationError });
        const { revision, announcement, checkoutEnabled } = req.body;
        const buttonLabels = { plan: req.body.buttonLabels.plan.trim(), payment: req.body.buttonLabels.payment.trim() };
        const plans = req.body.plans.map(({ id, name, price, description, period, badge, active, features }) => ({
            id, name: name.trim(), price, description: description.trim(), period: period.trim(),
            badge: badge.trim(), active, features: features.map((feature) => feature.trim()),
        }));
        const result = await db.runTransaction(async (tx) => {
            const ref = db.collection('site').doc('catalog');
            const snapshot = await tx.get(ref);
            const previous = snapshot.exists ? snapshot.data() : defaultCatalog();
            if (previous.revision !== revision) return null;
            if (previous.plans.some((plan) => !plans.some((next) => next.id === plan.id))) {
                return { error: 'Keep existing plan IDs. Archive a plan instead of deleting it.' };
            }
            const next = {
                revision: revision + 1, plans, announcement, checkoutEnabled, buttonLabels,
                history: [{
                    by: req.adminEmail, at: new Date().toISOString(), revision: revision + 1,
                    summary: catalogChanges(previous, { plans, announcement, checkoutEnabled, buttonLabels }),
                }, ...previous.history].slice(0, 20),
            };
            tx.set(ref, next);
            return next;
        });
        if (!result) return res.status(409).json({ error: 'Someone changed the catalog. Reload the latest version before saving.' });
        if (result.error) return res.status(400).json(result);
        res.set('Cache-Control', 'no-store').json(result);
    });

    function metaArgs(cfg) {
        return { pixelId: cfg.metaPixelId, token: cfg.metaToken, testEventCode: cfg.metaTestEventCode };
    }

    async function createOrder(cfg, leadId, plan, snapshot) {
        if (!cfg.razorpayKeyId || !cfg.razorpayKeySecret) return null;
        const planId = plan.id;
        const rzp = createRazorpay(cfg.razorpayKeyId, cfg.razorpayKeySecret);
        const order = await rzp.orders.create({
            amount: Math.round(plan.price * 100),
            currency: CURRENCY,
            receipt: `${leadId}-${Date.now()}`.slice(0, 40),
            notes: { leadId, planId, planName: plan.name },
        });
        await orders().doc(order.id).set({
            leadId, planId, planName: plan.name, amount: plan.price, currency: CURRENCY,
            status: 'created', createdAt: FieldValue.serverTimestamp(),
            bookingIdentity: { name: snapshot.name, email: snapshot.email, contact: `+91${snapshot.phone}` },
            analytics: snapshot.analytics, attribution: snapshot.attribution, client: snapshot.client,
        });
        return { id: order.id, amount: order.amount, currency: order.currency, keyId: cfg.razorpayKeyId };
    }

    /**
     * Idempotently records a captured payment. Safe to call from both the
     * browser verify step and the Razorpay webhook.
     */
    async function markPaid(cfg, { orderId, paymentId, source }) {
        const orderRef = orders().doc(orderId);
        const paymentRef = payments().doc(paymentId);

        const result = await db.runTransaction(async (tx) => {
            const [orderSnap, paymentSnap] = await Promise.all([tx.get(orderRef), tx.get(paymentRef)]);
            if (!orderSnap.exists) return { error: 'Unknown order' };
            const order = orderSnap.data();
            if (paymentSnap.exists) return { order, payment: paymentSnap.data(), isNew: false };

            const leadRef = leads().doc(order.leadId);
            const kind = PLAN_MATERIALS[order.planId];
            const previousMaterials = kind ? (await tx.get(leadRef)).data()?.materials : null;
            const payment = {
                leadId: order.leadId, orderId, planId: order.planId, planName: order.planName,
                amount: order.amount, currency: order.currency, source,
                bookingRef: newResumeToken(),
                bookingIdentity: order.bookingIdentity || {},
                analytics: order.analytics || {}, attribution: order.attribution || {}, client: order.client || {},
                ...(kind ? { materials: { kind, state: 'waiting' } } : { bookingSyncState: 'pending', bookingSyncAt: new Date() }),
                createdAt: FieldValue.serverTimestamp(),
            };
            tx.set(paymentRef, payment);
            tx.update(orderRef, { status: 'paid', paymentId, paidAt: FieldValue.serverTimestamp() });
            tx.update(leadRef, {
                status: 'paid',
                planId: order.planId,
                planName: order.planName,
                paidCount: FieldValue.increment(1),
                totalPaid: FieldValue.increment(order.amount),
                lastPaymentId: paymentId,
                paidAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
                reminderDueAt: FieldValue.delete(),
                ...(kind ? { materials: { ...previousMaterials, [paymentId]: { kind, state: 'waiting' } } } : {}),
                history: FieldValue.arrayUnion(historyEntry('paid', { paymentId, amount: order.amount, source })),
            });
            return { order, payment, isNew: true };
        });
        if (result.error) return result;

        if (result.isNew) {
            const leadSnap = await leads().doc(result.order.leadId).get();
            const lead = { id: leadSnap.id, ...leadSnap.data() };
            await Promise.allSettled([
                sendMetaEvent({
                    ...metaArgs(cfg),
                    eventName: 'Purchase',
                    eventId: `purchase_${paymentId}`,
                    lead,
                    sourceUrl: cfg.siteUrl,
                    customData: { value: result.order.amount, currency: CURRENCY, content_name: result.order.planName, content_ids: [result.order.planId], content_type: 'product', order_id: orderId },
                }),
                sendAlert({
                    adminEmail: cfg.adminEmail, appPassword: cfg.gmailAppPassword, siteUrl: cfg.siteUrl, leadId: lead.id,
                    intro: `${lead.name} paid ₹${result.order.amount} for ${result.order.planName}.`,
                    subject: `💰 Paid ₹${result.order.amount} — ${lead.name} (${result.order.planName})`,
                    rows: [['Name', lead.name], ['Phone', lead.phone], ['Email', lead.email], ['Plan', result.order.planName], ['Amount', `₹${result.order.amount}`], ['Payment ID', paymentId], ['Source', lead.attribution?.utm_source || 'direct']],
                }),
            ]);
        }
        return result;
    }

    async function bookingUrlFor(cfg, paymentId, payment) {
        if (!payment.materials) return slotFor(cfg, paymentId, payment);
        // A review ends with a feedback call, offered once there is something to review.
        const materials = publicMaterials(payment.materials);
        if (materials.state !== 'received' && !payment.bookedAt) return { materials };
        return { materials, ...await slotFor(cfg, paymentId, payment) };
    }

    async function slotFor(cfg, paymentId, payment) {
        const bookingState = (current) => {
            if (current.bookedAt && current.bookingSyncState === 'confirmed') return { booked: true };
            if (current.bookedAt || current.bookingSyncState === 'review') {
                return {
                    booked: false, review: true,
                    reviewReason: current.bookingSyncError === 'ambiguous_match' ? 'ambiguous_match' : 'booking_review',
                };
            }
            return null;
        };
        const ref = payments().doc(paymentId);
        payment = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const current = snap.data();
            if (current.bookedAt || current.bookingSyncState === 'review' || (current.bookingRef && current.bookingIdentity?.email)) return current;
            const lead = (await tx.get(leads().doc(current.leadId))).data();
            if (!lead?.email) throw new Error('Booking identity is unavailable');
            const patch = {
                bookingRef: current.bookingRef || newResumeToken(),
                bookingIdentity: current.bookingIdentity?.email ? current.bookingIdentity : {
                    name: lead.name, email: lead.email, contact: `+91${lead.phone}`,
                },
                bookingSyncState: 'pending', bookingSyncAt: new Date(),
            };
            tx.update(ref, patch);
            return { ...current, ...patch };
        });
        const state = bookingState(payment);
        if (state) return state;
        const url = payment.bookingUrl || await createBookingUrl({ publicUrl: payment.free ? cfg.calendlyFreeUrl : cfg.calendlyUrl, token: cfg.calendlyToken });
        const tracked = new URL(url);
        if (tracked.origin !== 'https://calendly.com' || tracked.username || tracked.password) throw new Error('Invalid booking destination');
        tracked.searchParams.set('utm_term', payment.bookingRef);
        for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content']) {
            if (payment.attribution?.[key]) tracked.searchParams.set(key, payment.attribution[key]);
        }
        return db.runTransaction(async (tx) => {
            const current = (await tx.get(ref)).data();
            const state = bookingState(current);
            if (state) return state;
            tx.update(ref, { bookingUrl: tracked.toString() });
            return { bookingUrl: tracked.toString(), prefill: current.bookingIdentity };
        });
    }

    /**
     * Books a zero-rupee plan: no order, no Purchase and no payment reminder.
     * The booking sits in `payments` so the Calendly sync can confirm it, under
     * a random id because /booking-link would otherwise reveal a person's
     * details to anyone who knows their phone number.
     */
    async function bookFreeCall(cfg, { leadId, input, plan, client }) {
        const ref = leads().doc(leadId);
        const newId = `free_${newResumeToken()}`;
        if (!cfg.calendlyFreeUrl) {
            throw publicError(503, 'Free call booking is not open right now. Please message us on WhatsApp.');
        }
        const { paymentId, payment, isNew, repeat } = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const prev = snap.exists ? snap.data() : null;
            const used = prev?.freeCallId ? await tx.get(payments().doc(prev.freeCallId)) : null;
            if (used?.exists) {
                if (String(used.data().bookingIdentity?.email).toLowerCase() !== input.email.toLowerCase()) {
                    throw publicError(409, 'This number has already used its free call. Message us on WhatsApp if you need help with it.');
                }
                // Checks stop after 30 days without a booking, so a returning visitor restarts them.
                if (!used.data().bookedAt && used.data().bookingSyncState === 'pending') {
                    tx.update(payments().doc(prev.freeCallId), { bookingSyncAt: new Date(), lastOpenedAt: new Date() });
                }
                return { paymentId: prev.freeCallId, payment: used.data(), isNew: false, repeat: true };
            }
            const paid = prev?.status === 'paid' || prev?.status === 'booked';
            const activity = {
                name: input.name, email: input.email, phone: input.phone,
                client, lastAttribution: input.attribution, freeCallId: newId,
                updatedAt: FieldValue.serverTimestamp(),
                submissions: FieldValue.increment(1),
                history: FieldValue.arrayUnion(historyEntry('free_call_requested', { planId: plan.id })),
                // A buyer keeps their paid plan and booking status.
                ...(paid ? {} : { planId: plan.id, planName: plan.name, price: 0, status: 'free_call', lastPaymentId: newId }),
                ...(input.currentStatus ? { currentStatus: input.currentStatus } : {}),
            };
            const booking = {
                leadId, planId: plan.id, planName: plan.name, amount: 0, currency: CURRENCY, free: true, source: 'free',
                bookingRef: newResumeToken(),
                bookingIdentity: { name: input.name, email: input.email, contact: `+91${input.phone}` },
                analytics: input.analytics, attribution: input.attribution, client,
                bookingSyncState: 'pending', bookingSyncAt: new Date(),
                createdAt: FieldValue.serverTimestamp(),
            };
            tx.set(payments().doc(newId), booking);
            if (prev) {
                tx.update(ref, { ...activity, resumeToken: prev.resumeToken || newResumeToken(), reminderDueAt: FieldValue.delete() });
            } else {
                tx.set(ref, {
                    ...activity, currentStatus: input.currentStatus, attribution: input.attribution,
                    crmStatus: 'new', notes: '', paidCount: 0, totalPaid: 0,
                    resumeToken: newResumeToken(), createdAt: FieldValue.serverTimestamp(),
                });
            }
            return { paymentId: newId, payment: booking, isNew: !prev || Boolean((prev.contactInquiry || prev.toolLead) && !prev.planId) };
        });

        const side = repeat ? [] : [sendAlert({
            adminEmail: cfg.adminEmail, appPassword: cfg.gmailAppPassword, siteUrl: cfg.siteUrl, leadId,
            subject: `📞 Free call — ${input.name} (${plan.name})`,
            intro: `${input.name} asked for the ${plan.name} and was sent to Calendly to choose a time.`,
            rows: [['Name', input.name], ['Phone', input.phone], ['Email', input.email], ['Status', input.currentStatus], ['Plan', `${plan.name} · Free`],
                ['Source', sourceName(input.attribution)], ['Campaign', input.attribution.utm_campaign], ['Ad', input.attribution.utm_content]],
        })];
        if (isNew) {
            side.push(sendMetaEvent({
                ...metaArgs(cfg), eventName: 'Lead', eventId: `lead_${leadId}`, lead: { id: leadId, ...input, client },
                sourceUrl: input.attribution.landing_page || cfg.siteUrl,
                customData: { value: 0, currency: CURRENCY, content_name: plan.name, content_ids: [plan.id] },
            }));
        }
        const [booking] = await Promise.all([bookingUrlFor(cfg, paymentId, payment), Promise.allSettled(side)]);
        return {
            leadId, isNew, leadEventId: `lead_${leadId}`, free: true, paymentId, order: null,
            plan: { id: plan.id, name: plan.name, price: 0 },
            prefill: payment.bookingIdentity, ...booking,
        };
    }

    router.post('/contact', rateLimiter({ windowMs: 60_000, max: 5 }), async (req, res) => {
        const body = req.body || {};
        if (body.website) return res.status(400).json({ error: 'Invalid submission' });
        const { errors, lead: input } = validateLead(body);
        const message = typeof body.message === 'string' ? body.message.trim() : '';
        if (!message || message.length > 2000) errors.message = 'Enter a message of up to 2,000 characters';
        if (Object.keys(errors).length) return res.status(400).json({ error: Object.values(errors).join('. '), fields: errors });

        const { name, email, phone, attribution } = input;
        const ref = leads().doc(`91${phone}`);
        await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const activity = {
                contactInquiry: { name, email, message },
                updatedAt: FieldValue.serverTimestamp(),
                submissions: FieldValue.increment(1),
                history: FieldValue.arrayUnion(historyEntry('contact_inquiry', { id: crypto.randomUUID() })),
            };
            if (snap.exists) {
                tx.update(ref, activity);
            } else {
                tx.set(ref, {
                    ...activity, name, email, phone, attribution,
                    status: 'new', crmStatus: 'new', notes: '', paidCount: 0, totalPaid: 0,
                    createdAt: FieldValue.serverTimestamp(),
                });
            }
        });

        const cfg = getConfig();
        const notification = await sendAlert({
            adminEmail: cfg.adminEmail, appPassword: cfg.gmailAppPassword, siteUrl: cfg.siteUrl, leadId: ref.id,
            subject: `✉️ New message — ${name}`,
            intro: `${name} sent a message from the contact form.`,
            rows: [['Name', name], ['Phone', phone], ['Email', email], ['Message', message]],
        });
        if (!notification.ok) {
            console.warn('Contact inquiry saved but admin email was not sent', { skipped: Boolean(notification.skipped) });
            await ref.update({ history: FieldValue.arrayUnion(historyEntry('contact_email_failed')) });
        }
        res.status(201).json({ received: true });
    });

    // ---------------------------------------------------------------------
    // POST /tool-lead — a student opted in to share their details and what
    // they entered in a free tool. Never starts checkout, never goes to Meta.
    // ---------------------------------------------------------------------
    router.post('/tool-lead', rateLimiter({ windowMs: 60_000, max: 5 }), async (req, res) => {
        const body = req.body || {};
        if (body.website) return res.status(400).json({ error: 'Invalid submission' });
        const { errors, lead: input, tool, consent, data, tooLarge } = validateToolLead(body);
        if (Object.keys(errors).length) return res.status(400).json({ error: Object.values(errors).join('. '), fields: errors });
        if (tooLarge) return res.status(413).json({ error: 'That is more than we can save. Please shorten what you entered.' });

        const { name, email, phone, attribution } = input;
        const leadId = `91${phone}`;
        const ref = leads().doc(leadId);
        const client = { ip: clientIp(req), userAgent: clean(req.headers['user-agent'], 400) };
        const again = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const prev = snap.exists ? snap.data().toolLead || {} : {};
            const tools = prev.tools || [];
            const activity = {
                toolLead: { tools: tools.includes(tool) ? tools : [...tools, tool], lastTool: tool, count: (prev.count || 0) + 1 },
                toolLastAt: FieldValue.serverTimestamp(),
                updatedAt: FieldValue.serverTimestamp(),
                submissions: FieldValue.increment(1),
                history: FieldValue.arrayUnion(historyEntry('tool_lead', { tool })),
            };
            if (snap.exists) {
                tx.update(ref, activity);
            } else {
                tx.set(ref, {
                    ...activity, name, email, phone, attribution, currentStatus: '',
                    status: 'tool_lead', crmStatus: 'new', notes: '', paidCount: 0, totalPaid: 0,
                    createdAt: FieldValue.serverTimestamp(),
                });
            }
            tx.set(toolSubmissions().doc(crypto.randomUUID()), {
                leadId, tool, data, contact: { name, email }, consent: { ...consent, at: new Date().toISOString() },
                client, attribution, createdAt: FieldValue.serverTimestamp(),
            });
            return tools.includes(tool);
        });

        const cfg = getConfig();
        const label = toolName(tool);
        const notification = await sendAlert({
            adminEmail: cfg.adminEmail, appPassword: cfg.gmailAppPassword, siteUrl: cfg.siteUrl, leadId,
            subject: again ? `🔁 Free tool again — ${name} (${label})` : `🆕 Free tool — ${name} (${label})`,
            intro: `${name} used the ${label}${again ? ' again' : ''} and sent their details.`,
            rows: [['Name', name], ['Phone', phone], ['Email', email], ['Tool', label], ['Source', sourceName(attribution)]],
        });
        if (!notification.ok) {
            console.warn('Tool lead saved but admin email was not sent', { skipped: Boolean(notification.skipped) });
            await ref.update({ history: FieldValue.arrayUnion(historyEntry('tool_email_failed')) });
        }
        res.status(201).json({ received: true });
    });

    // ---------------------------------------------------------------------
    // POST /lead — capture lead, fire Lead (CAPI), alert, create Razorpay order
    // ---------------------------------------------------------------------
    router.post('/lead', rateLimiter({ windowMs: 60_000, max: 10 }), async (req, res) => {
        const body = req.body || {};
        if (body.website) return res.status(400).json({ error: 'Invalid submission' }); // honeypot

        const catalog = await readCatalog(db);
        const planId = body.planId || 'diagnosis';
        const plan = catalog.plans.find((item) => item.id === planId);
        if (!catalog.checkoutEnabled) return res.status(409).json({ error: 'New checkouts are paused. Please contact us for help.' });
        if (!plan?.active) return res.status(409).json({ error: 'This plan is no longer available. Reload the page to choose another plan.' });
        if (body.expectedPrice !== undefined && body.expectedPrice !== plan.price) {
            return res.status(409).json({ error: 'The plan price has changed. Reload the page to review the current price before continuing.' });
        }
        const { errors, lead: input } = validateLead(body);
        if (Object.keys(errors).length) return res.status(400).json({ error: 'Please fix the highlighted fields', fields: errors });

        const cfg = getConfig();
        const leadId = `91${input.phone}`;
        const ref = leads().doc(leadId);
        const client = {
            ip: clientIp(req),
            userAgent: clean(req.headers['user-agent'], 400),
            fbp: clean(body.fbp, 200),
            fbc: clean(body.fbc, 400),
        };

        if (plan.price === 0) return res.json(await bookFreeCall(cfg, { leadId, input, plan, client }));

        const { isNew, again } = await db.runTransaction(async (tx) => {
            const snap = await tx.get(ref);
            const common = {
                name: input.name, email: input.email, phone: input.phone,
                planId, planName: plan.name, price: plan.price,
                client, lastAttribution: input.attribution,
                updatedAt: FieldValue.serverTimestamp(),
                submissions: FieldValue.increment(1),
                history: FieldValue.arrayUnion(historyEntry('form_submitted', { planId })),
            };
            if (input.currentStatus) common.currentStatus = input.currentStatus;
            const reminderDueAt = new Date(Date.now() + REMINDER_DELAY_MS);
            if (snap.exists) {
                const prev = snap.data();
                const alreadyPaid = prev.status === 'booked' || prev.status === 'paid';
                tx.update(ref, {
                    ...common,
                    status: alreadyPaid ? prev.status : 'new',
                    resumeToken: prev.resumeToken || newResumeToken(),
                    // One reminder per lead; a fresh attempt pushes it back.
                    ...(!alreadyPaid && !prev.reminderSentAt && !prev.reminderClaimedAt ? { reminderDueAt } : {}),
                });
                return { isNew: Boolean((prev.contactInquiry || prev.toolLead) && !prev.planId), again: Boolean(prev.planId) };
            }
            tx.set(ref, {
                ...common,
                currentStatus: input.currentStatus,
                attribution: input.attribution,
                status: 'new',
                crmStatus: 'new',
                notes: '',
                paidCount: 0,
                totalPaid: 0,
                resumeToken: newResumeToken(),
                reminderDueAt,
                createdAt: FieldValue.serverTimestamp(),
            });
            return { isNew: true, again: false };
        });

        const lead = { id: leadId, ...input, client };
        const sourceUrl = input.attribution.landing_page || cfg.siteUrl;
        const side = [sendAlert({
            adminEmail: cfg.adminEmail, appPassword: cfg.gmailAppPassword, siteUrl: cfg.siteUrl, leadId,
            subject: again ? `🔁 Booking form again — ${input.name} (${plan.name})` : `🆕 Booking form — ${input.name} (${plan.name})`,
            intro: `${input.name} filled the booking form${again ? ' again' : ''} for ${plan.name}. They haven't paid for it yet. You'll get another email if they do.`,
            rows: [['Name', input.name], ['Phone', input.phone], ['Email', input.email], ['Status', input.currentStatus], ['Plan', `${plan.name} · ₹${plan.price}`],
                ['Source', sourceName(input.attribution)], ['Campaign', input.attribution.utm_campaign], ['Ad', input.attribution.utm_content]],
        })];
        if (isNew) {
            side.push(sendMetaEvent({
                ...metaArgs(cfg), eventName: 'Lead', eventId: `lead_${leadId}`, lead, sourceUrl,
                customData: { value: plan.price, currency: CURRENCY, content_name: plan.name, content_ids: [planId] },
            }));
        }

        let order = null;
        let orderError = null;
        const orderPromise = createOrder(cfg, leadId, plan, { ...input, client }).then((o) => { order = o; }, (err) => { orderError = err; });
        await Promise.allSettled([...side, orderPromise]);
        if (orderError) console.error('Razorpay order failed', orderError);

        if (order) {
            await ref.update({
                status: 'checkout_started',
                lastOrderId: order.id,
                history: FieldValue.arrayUnion(historyEntry('order_created', { orderId: order.id, amount: plan.price })),
            }).catch(() => {});
        }

        res.json({
            leadId,
            isNew,
            leadEventId: `lead_${leadId}`,
            plan: { id: planId, name: plan.name, price: plan.price },
            order,
            prefill: { name: input.name, email: input.email, contact: `+91${input.phone}` },
        });
    });

    // ---------------------------------------------------------------------
    // POST /resume — reminder-email link: return saved details to prefill
    // ---------------------------------------------------------------------
    router.post('/resume', rateLimiter({ windowMs: 60_000, max: 20 }), async (req, res) => {
        const token = req.body?.token;
        if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{20,40}$/.test(token)) return res.status(400).json({ error: 'Bad request' });
        const snap = await leads().where('resumeToken', '==', token).limit(1).get();
        if (snap.empty) return res.status(404).json({ error: 'Link expired' });

        const doc = snap.docs[0];
        const lead = doc.data();
        await doc.ref.update({
            updatedAt: FieldValue.serverTimestamp(),
            history: FieldValue.arrayUnion(historyEntry('reminder_clicked')),
        });
        res.json({
            paid: lead.status === 'paid' || lead.status === 'booked',
            planId: lead.planId,
            values: { name: lead.name, phone: lead.phone, email: lead.email, currentStatus: lead.currentStatus || '' },
        });
    });

    // ---------------------------------------------------------------------
    // POST /checkout-event — popup opened / closed / failed (for follow-up)
    // ---------------------------------------------------------------------
    router.post('/checkout-event', rateLimiter({ windowMs: 60_000, max: 30 }), async (req, res) => {
        const { leadId, orderId, type } = req.body || {};
        if (!isLeadId(leadId) || !CHECKOUT_EVENTS.has(type) || typeof orderId !== 'string') return res.status(400).json({ error: 'Bad request' });

        const orderSnap = await orders().doc(orderId).get();
        if (!orderSnap.exists || orderSnap.data().leadId !== leadId) return res.status(404).json({ error: 'Unknown order' });
        if (orderSnap.data().status === 'paid') return res.json({ ok: true });

        const statusMap = { checkout_opened: 'checkout_started', checkout_closed: 'checkout_abandoned', payment_failed: 'payment_failed' };
        await leads().doc(leadId).update({
            status: statusMap[type],
            updatedAt: FieldValue.serverTimestamp(),
            history: FieldValue.arrayUnion(historyEntry(type, { orderId, reason: clean(req.body.reason, 200) || undefined })),
        });
        res.json({ ok: true });
    });

    // ---------------------------------------------------------------------
    // POST /verify — verify Razorpay signature, mark paid, return booking URL
    // ---------------------------------------------------------------------
    router.post('/verify', rateLimiter({ windowMs: 60_000, max: 20 }), async (req, res) => {
        const { leadId, razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
        if (!isLeadId(leadId) || ![orderId, paymentId, signature].every((v) => typeof v === 'string' && v.length < 100)) {
            return res.status(400).json({ error: 'Bad request' });
        }
        const cfg = getConfig();
        const expected = crypto.createHmac('sha256', cfg.razorpayKeySecret).update(`${orderId}|${paymentId}`).digest('hex');
        if (!safeEqual(expected, signature)) return res.status(400).json({ error: 'Payment verification failed' });

        const result = await markPaid(cfg, { orderId, paymentId, source: 'checkout' });
        if (result.error) return res.status(404).json({ error: result.error });
        if (result.order.leadId !== leadId) return res.status(403).json({ error: 'Order does not match lead' });

        const verified = {
            ok: true,
            paymentId,
            purchaseEventId: `purchase_${paymentId}`,
            plan: { id: result.order.planId, name: result.order.planName, price: result.order.amount },
        };
        const booking = await bookingUrlFor(cfg, paymentId, result.payment);
        res.json({ ...verified, ...booking });
    });

    // ---------------------------------------------------------------------
    // POST /booking-link — resume scheduling after a refresh / new tab
    // ---------------------------------------------------------------------
    router.post('/booking-link', rateLimiter({ windowMs: 60_000, max: 20 }), async (req, res) => {
        const { leadId, paymentId } = req.body || {};
        if (!isLeadId(leadId) || typeof paymentId !== 'string') return res.status(400).json({ error: 'Bad request' });
        const snap = await payments().doc(paymentId).get();
        if (!snap.exists || snap.data().leadId !== leadId) return res.status(404).json({ error: 'Payment not found' });
        const payment = snap.data();
        const booking = await bookingUrlFor(getConfig(), paymentId, payment);
        if (booking.booked || booking.review) return res.json(booking);
        res.json({ booked: false, ...booking, plan: { id: payment.planId, name: payment.planName, price: payment.amount } });
    });

    /** Finds the paid review a resume or links belong to. */
    async function reviewPayment(leadId, paymentId, kind) {
        if (!isLeadId(leadId) || typeof paymentId !== 'string' || !/^[\w-]{1,80}$/.test(paymentId)) throw publicError(400, 'Bad request');
        const snap = await payments().doc(paymentId).get();
        if (!snap.exists || snap.data().leadId !== leadId || snap.data().materials?.kind !== kind) throw publicError(404, 'Payment not found');
        if (snap.data().materials.count >= MAX_UPLOADS) throw publicError(429, 'You have already updated this many times. Please message us on WhatsApp.');
        return snap.data();
    }

    /** Saves what the buyer sent on the payment and mirrors it on the lead for the admin. */
    async function saveMaterials(leadId, paymentId, sent, event) {
        const ref = payments().doc(paymentId);
        const leadRef = leads().doc(leadId);
        return db.runTransaction(async (tx) => {
            const payment = (await tx.get(ref)).data();
            const lead = (await tx.get(leadRef)).data();
            const count = (payment.materials.count || 0) + 1;
            const next = { kind: payment.materials.kind, state: 'received', ...sent, count, receivedAt: new Date() };
            const watch = payment.bookingSyncState || payment.bookedAt ? {} : { bookingSyncState: 'pending', bookingSyncAt: new Date() };
            tx.update(ref, { materials: next, ...watch });
            tx.update(leadRef, {
                materials: { ...lead.materials, [paymentId]: next },
                updatedAt: FieldValue.serverTimestamp(),
                history: FieldValue.arrayUnion(historyEntry(event, { paymentId })),
            });
            return { previous: payment.materials, next, lead };
        });
    }

    router.post('/materials/resume', rateLimiter({ windowMs: 60_000, max: 10 }), express.raw({ type: 'application/octet-stream', limit: '5mb' }), async (req, res) => {
        const leadId = req.get('x-lead-id');
        const paymentId = req.get('x-payment-id');
        await reviewPayment(leadId, paymentId, 'resume');
        const resume = validateResume(req.get('x-file-name'), req.body);
        if (resume.error) return res.status(400).json({ error: resume.error });

        const stored = await files.save(paymentId, leadId, req.body);
        let saved;
        try {
            saved = await saveMaterials(leadId, paymentId, { ...resume, ...stored, size: req.body.length }, 'resume_received');
        } catch (error) {
            await files.remove(paymentId, stored);
            throw error;
        }
        await files.remove(paymentId, saved.previous);
        const cfg = getConfig();
        await Promise.allSettled([sendAlert({
            adminEmail: cfg.adminEmail, appPassword: cfg.gmailAppPassword, siteUrl: cfg.siteUrl, leadId,
            subject: `📄 Resume received — ${saved.lead.name}`,
            intro: `${saved.lead.name} sent a resume to review. Open the lead to download it.`,
            rows: [['Name', saved.lead.name], ['Phone', saved.lead.phone], ['Email', saved.lead.email], ['File', resume.fileName], ['Payment ID', paymentId]],
        })]);
        res.json(await afterMaterials(cfg, paymentId, saved.next));
    });

    /** The upload is already saved, so a booking-link problem must not look like a failed upload. */
    async function afterMaterials(cfg, paymentId, materials) {
        try {
            return await bookingUrlFor(cfg, paymentId, (await payments().doc(paymentId).get()).data());
        } catch (error) {
            logger.warn('Could not offer the feedback call', { paymentId, error: error.message });
            return { materials: publicMaterials(materials) };
        }
    }

    router.post('/materials/links', rateLimiter({ windowMs: 60_000, max: 20 }), async (req, res) => {
        const { leadId, paymentId } = req.body || {};
        await reviewPayment(leadId, paymentId, 'links');
        const { errors, links } = validateLinks(req.body.links);
        if (Object.keys(errors).length) return res.status(400).json({ error: Object.values(errors)[0], fields: errors });

        const { next, lead } = await saveMaterials(leadId, paymentId, { links }, 'links_received');
        const cfg = getConfig();
        await Promise.allSettled([sendAlert({
            adminEmail: cfg.adminEmail, appPassword: cfg.gmailAppPassword, siteUrl: cfg.siteUrl, leadId,
            subject: `🔗 Profile links received — ${lead.name}`,
            intro: `${lead.name} sent profile links to review.`,
            rows: [['Name', lead.name], ['Phone', lead.phone], ['Email', lead.email], ...Object.entries(links), ['Payment ID', paymentId]],
        })]);
        res.json(await afterMaterials(cfg, paymentId, next));
    });

    // ---------------------------------------------------------------------
    // POST /booked — legacy clients cannot assert an authoritative booking.
    // ---------------------------------------------------------------------
    router.post('/booked', rateLimiter({ windowMs: 60_000, max: 20 }), async (req, res) => {
        const { leadId, paymentId } = req.body || {};
        if (!isLeadId(leadId) || typeof paymentId !== 'string') return res.status(400).json({ error: 'Bad request' });
        const ref = payments().doc(paymentId);
        const snap = await ref.get();
        if (!snap.exists || snap.data().leadId !== leadId) return res.status(404).json({ error: 'Payment not found' });

        const payment = snap.data();
        res.status(202).json({ pending: !(payment.bookedAt && payment.bookingSyncState === 'confirmed') });
    });

    // ---------------------------------------------------------------------
    // POST /razorpay-webhook — backup in case the browser closed after paying
    // ---------------------------------------------------------------------
    router.post('/razorpay-webhook', async (req, res) => {
        const cfg = getConfig();
        const signature = req.headers['x-razorpay-signature'];
        const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body);
        if (!cfg.razorpayWebhookSecret || typeof signature !== 'string') return res.status(400).send('not configured');
        const expected = crypto.createHmac('sha256', cfg.razorpayWebhookSecret).update(raw).digest('hex');
        if (!safeEqual(expected, signature)) return res.status(400).send('bad signature');

        const event = req.body?.event;
        const payment = req.body?.payload?.payment?.entity;
        if ((event === 'payment.captured' || event === 'order.paid') && payment?.order_id) {
            const result = await markPaid(cfg, { orderId: payment.order_id, paymentId: payment.id, source: 'webhook' });
            if (result.error) console.warn('Webhook for unknown order', payment.order_id);
        }
        res.json({ ok: true });
    });

    router.get('/health', (req, res) => res.json({ ok: true }));

    app.use('/api', router);
    app.use('/', router);

    // eslint-disable-next-line no-unused-vars
    app.use((err, req, res, next) => {
        if (err.type === 'entity.too.large') return res.status(413).json({ error: 'This file is larger than 4 MB. Please send a smaller PDF.' });
        if (err.publicMessage) return res.status(err.status).json({ error: err.publicMessage });
        console.error('API error', err);
        res.status(500).json({ error: 'Something went wrong. Please try again.' });
    });

    return app;
}

module.exports = { createApp };
