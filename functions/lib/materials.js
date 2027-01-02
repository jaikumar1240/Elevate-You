'use strict';

const crypto = require('node:crypto');

const MAX_RESUME_BYTES = 4 * 1024 * 1024;
const MAX_UPLOADS = 10;
// Firestore documents are capped at 1 MiB, so files are stored in parts.
const PART_BYTES = 900_000;

const RESUME_TYPES = {
    pdf: {
        contentType: 'application/pdf',
        matches: (bytes) => bytes.subarray(0, 1024).includes('%PDF-'),
    },
    docx: {
        contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        matches: (bytes) => bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4])) && bytes.includes('word/'),
    },
    doc: {
        contentType: 'application/msword',
        matches: (bytes) => bytes.subarray(0, 8).equals(Buffer.from('d0cf11e0a1b11ae1', 'hex')),
    },
};

/** Checks a resume by its contents, not just its name. Returns { error } or { fileName, contentType }. */
function validateResume(rawName, bytes) {
    let decoded = '';
    try {
        decoded = decodeURIComponent(String(rawName || ''));
    } catch { /* falls through to the type error */ }
    // eslint-disable-next-line no-control-regex
    const fileName = decoded.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069"\\/<>:|?*]/g, '').trim().slice(-120);
    if (!Buffer.isBuffer(bytes) || !bytes.length) return { error: 'Please choose your resume file.' };
    if (bytes.length > MAX_RESUME_BYTES) return { error: 'This file is larger than 4 MB. Please send a smaller PDF.' };
    const type = RESUME_TYPES[fileName.split('.').pop().toLowerCase()];
    if (!type || !type.matches(bytes)) return { error: 'Please send your resume as a PDF or Word file.' };
    return { fileName, contentType: type.contentType };
}

const LINK_RULES = {
    linkedin: {
        host: 'linkedin.com', error: 'Enter your LinkedIn profile link, like linkedin.com/in/your-name',
        isPrivate: (path) => /^\/in\/me\/?$/.test(path) || /^\/(feed|mynetwork|messaging|login)?\/?$/.test(path),
        privateError: 'That link only opens for you. Open your profile, copy the link that has your name in it, and paste it here.',
    },
    naukri: {
        host: 'naukri.com', error: 'Enter a naukri.com link, or leave this empty',
        isPrivate: (path) => /^\/(mnjuser\/.*|nlogin\/.*)?$/.test(path),
        privateError: 'That Naukri page only opens for you. Leave this empty and send us a screenshot on WhatsApp instead.',
    },
    other: { error: 'Enter a full link that starts with https://' },
};

/** Validates the profile links a buyer sends. Returns { errors, links }. */
function validateLinks(input) {
    const errors = {};
    const links = {};
    for (const [field, rule] of Object.entries(LINK_RULES)) {
        const raw = typeof input?.[field] === 'string' ? input[field].trim() : '';
        if (!raw) continue;
        let url = null;
        try {
            url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw}`);
        } catch { /* reported below */ }
        const hostOk = url && (rule.host ? url.hostname === rule.host || url.hostname.endsWith(`.${rule.host}`) : url.hostname.includes('.'));
        if (raw.length > 300 || !url || !['https:', 'http:'].includes(url.protocol) || url.username || url.password || !hostOk) errors[field] = rule.error;
        else if (rule.isPrivate?.(url.pathname)) errors[field] = rule.privateError;
        else links[field] = url.toString();
    }
    if (!Object.keys(links).length && !Object.keys(errors).length) errors.linkedin = 'Add at least one profile link';
    return { errors, links };
}

function createFileStore(db) {
    const parts = () => db.collection('materialParts');
    const ids = ({ uploadId, parts: count }, paymentId) => Array.from({ length: count }, (_, n) => `${paymentId}_${uploadId}_${n}`);
    return {
        async save(paymentId, leadId, bytes) {
            const file = { uploadId: crypto.randomBytes(9).toString('hex'), parts: Math.ceil(bytes.length / PART_BYTES) };
            await Promise.all(ids(file, paymentId).map((id, n) => parts().doc(id).set({
                leadId, paymentId, data: bytes.subarray(n * PART_BYTES, (n + 1) * PART_BYTES),
            })));
            return file;
        },
        async read(paymentId, file) {
            const docs = await Promise.all(ids(file, paymentId).map((id) => parts().doc(id).get()));
            return docs.every((doc) => doc.exists) ? Buffer.concat(docs.map((doc) => doc.data().data)) : null;
        },
        async remove(paymentId, file) {
            if (!file?.uploadId) return;
            await Promise.all(ids(file, paymentId).map((id) => parts().doc(id).delete()));
        },
    };
}

module.exports = { validateResume, validateLinks, createFileStore, MAX_RESUME_BYTES, MAX_UPLOADS };
