'use strict';

const nodemailer = require('nodemailer');
const logger = require('firebase-functions/logger');

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let transporter;
let transporterKey;

function getTransport(user, pass) {
    const key = `${user}:${pass}`;
    if (!transporter || transporterKey !== key) {
        transporter = nodemailer.createTransport({ service: 'gmail', auth: { user, pass } });
        transporterKey = key;
    }
    return transporter;
}

/** The admin alert as an email: a sentence, the details, and a button that opens this person in the admin. */
function alertMessage({ adminEmail, subject, intro, rows, siteUrl, leadId }) {
    const shown = rows.filter(([, v]) => v !== undefined && v !== null && v !== '');
    const adminUrl = `${siteUrl}/admin${leadId ? `?lead=${encodeURIComponent(leadId)}` : ''}`;
    const phone = shown.find(([k]) => k === 'Phone')?.[1];
    const table = shown
        .map(([k, v]) => `<tr><td style="padding:4px 12px 4px 0;color:#666;vertical-align:top">${esc(k)}</td><td style="padding:4px 0;white-space:pre-wrap"><b>${esc(v)}</b></td></tr>`)
        .join('');
    const quick = phone ? `<p><a href="tel:+91${esc(phone)}">Call</a> · <a href="https://wa.me/91${esc(phone)}">WhatsApp</a></p>` : '';
    const button = `<p><a href="${esc(adminUrl)}" style="display:inline-block;padding:10px 18px;border-radius:999px;background:#141412;color:#fff;text-decoration:none;font-weight:600">Open in admin</a></p>`;
    return {
        from: `DebugYourCareer Leads <${adminEmail}>`,
        to: adminEmail,
        subject,
        html: `${intro ? `<p>${esc(intro)}</p>` : ''}<table>${table}</table>${quick}${button}`,
        text: [intro, shown.map(([k, v]) => `${k}: ${v}`).join('\n'), `Open in admin: ${adminUrl}`].filter(Boolean).join('\n\n'),
    };
}

/** Sends an alert to the admin. Never throws. */
async function sendAlert(alert) {
    const { adminEmail, appPassword, subject } = alert;
    if (!adminEmail || !appPassword) return { skipped: true };
    try {
        await getTransport(adminEmail, appPassword).sendMail(alertMessage(alert));
        return { ok: true };
    } catch (err) {
        logger.warn('Alert email failed', { subject, error: err.message });
        return { ok: false };
    }
}

/** Emails a lead (customer-facing). Never throws. */
async function sendLeadEmail({ fromEmail, appPassword, to, subject, text, html }) {
    if (!fromEmail || !appPassword || !to) return { skipped: true };
    try {
        await getTransport(fromEmail, appPassword).sendMail({
            from: `Jai from DebugYourCareer <${fromEmail}>`,
            replyTo: fromEmail,
            to,
            subject,
            text,
            html,
        });
        return { ok: true };
    } catch (err) {
        logger.warn('Lead email failed', { subject, error: err.message });
        return { ok: false };
    }
}

module.exports = { sendAlert, alertMessage, sendLeadEmail, esc };
