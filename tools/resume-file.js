'use strict';

// Reads a resume file in the browser. Nothing here sends the file or its text anywhere.
(function (root) {
    const decodeXml = (text) => text.replace(/&(lt|gt|amp|quot|apos|#x?[0-9a-f]+);/gi, (match, code) => {
        const named = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[code.toLowerCase()];
        if (named) return named;
        const number = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
        return number <= 0x10ffff ? String.fromCodePoint(number) : match;
    });

    async function inflate(bytes) {
        const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
        return new TextDecoder().decode(await new Response(stream).arrayBuffer());
    }

    // A .docx is a zip. Walk its central directory and unpack only the parts with text.
    async function unzip(buffer, wanted) {
        const view = new DataView(buffer);
        const bytes = new Uint8Array(buffer);
        let end = buffer.byteLength - 22;
        while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
        if (end < 0) throw new Error('not a zip');
        const files = {};
        let at = view.getUint32(end + 16, true);
        for (let i = view.getUint16(end + 10, true); i > 0; i -= 1) {
            const method = view.getUint16(at + 10, true);
            const size = view.getUint32(at + 20, true);
            const nameLength = view.getUint16(at + 28, true);
            const offset = view.getUint32(at + 42, true);
            const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
            if (wanted.test(name)) {
                const start = offset + 30 + view.getUint16(offset + 26, true) + view.getUint16(offset + 28, true);
                const data = bytes.subarray(start, start + size);
                files[name] = method === 0 ? new TextDecoder().decode(data) : await inflate(data);
            }
            at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
        }
        return files;
    }

    function xmlLines(xml) {
        return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) || []).flatMap((paragraph) => {
            const parts = paragraph.match(/<w:t(?: [^>]*)?>[^<]*<\/w:t>|<w:(tab|br)\b[^>]*\/>/g) || [];
            const text = parts.map((part) => (part.startsWith('<w:t>') || part.startsWith('<w:t ')
                ? decodeXml(part.replace(/<[^>]+>/g, ''))
                : part.startsWith('<w:br') ? '\n' : ' ')).join('');
            const bullet = /<w:numPr>/.test(paragraph) ? '• ' : '';
            return text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => bullet + line);
        });
    }

    async function docxText(buffer) {
        const files = await unzip(buffer, /^word\/(document|header\d*|footer\d*)\.xml$|^word\/_rels\/.+\.rels$/);
        if (!files['word/document.xml']) throw new Error('not a Word document');
        const order = (name) => (name.includes('header') ? 0 : name.includes('document') ? 1 : 2);
        const names = Object.keys(files).filter((name) => !name.endsWith('.rels')).sort((a, b) => order(a) - order(b));
        const links = Object.keys(files).filter((name) => name.endsWith('.rels'))
            .flatMap((name) => [...files[name].matchAll(/Target="(https?:[^"]+)"/g)].map((match) => decodeXml(match[1])));
        return [...names.flatMap((name) => xmlLines(files[name])), ...new Set(links)].join('\n');
    }

    const PDFJS = '/tools/vendor/pdfjs-6.5.438';

    // PDF.js is large, so it is only fetched once someone picks a PDF.
    async function loadPdfJs() {
        const pdfjs = await import(`${PDFJS}/pdf.min.js`);
        pdfjs.GlobalWorkerOptions.workerSrc = `${PDFJS}/pdf.worker.min.js`;
        return pdfjs;
    }

    // PDF.js gives positioned pieces of text. Keep their order and start a line when the height changes.
    function linesFromItems(items) {
        const lines = [];
        let line = '';
        let last = null;
        const flush = () => {
            if (line.trim()) lines.push(line.replace(/\s+/g, ' ').trim());
            line = '';
        };
        for (const part of items) {
            const [x, y] = [part.transform[4], part.transform[5]];
            if (last && Math.abs(y - last.y) > (part.height || 10) / 2) flush();
            else if (last && x - last.end > (part.height || 10) * 0.2) line += ' ';
            line += part.str;
            last = { y, end: x + part.width };
            if (part.hasEOL) {
                flush();
                last = null;
            }
        }
        flush();
        return lines;
    }

    async function pdfText(buffer, loadPdf) {
        const pdfjs = await loadPdf();
        const task = pdfjs.getDocument({ data: new Uint8Array(buffer) });
        const pdf = await task.promise;
        const lines = [];
        const links = new Set();
        for (let number = 1; number <= Math.min(pdf.numPages, 5); number += 1) {
            const page = await pdf.getPage(number);
            lines.push(...linesFromItems((await page.getTextContent()).items));
            for (const { url } of await page.getAnnotations()) if (/^https?:/i.test(url)) links.add(url);
        }
        await task.destroy?.();
        return [...lines, ...links].join('\n');
    }

    // Word and PDF files often store bullets as private symbol characters.
    const tidy = (text) => text.normalize('NFKC').replace(/^[\uE000-\uF8FF]\s*/gm, '• ');

    async function readResumeFile(file, { loadPdf = loadPdfJs } = {}) {
        const kind = /\.(pdf|docx)$/i.exec(file.name)?.[1].toLowerCase();
        if (!kind) return { error: 'Choose a PDF or Word (.docx) file, or paste the text below.' };
        if (file.size > 5 * 1024 * 1024) return { error: 'This file is larger than 5 MB. Export a smaller copy, or paste the text below.' };
        try {
            const buffer = await file.arrayBuffer();
            const text = tidy(kind === 'pdf' ? await pdfText(buffer, loadPdf) : await docxText(buffer));
            if (text.replace(/https?:\S+/g, '').replace(/\s/g, '').length < 30) {
                return { error: 'No text was found, so this looks like a scanned image or design. Hiring software may not read it either. Export it from Word or Google Docs, or paste the text below.' };
            }
            return { text };
        } catch (error) {
            if (error?.name === 'PasswordException') return { error: 'This PDF has a password. Save a copy without one, or paste the text below.' };
            return { error: 'This file could not be read. Try saving it again, or paste the text below.' };
        }
    }

    const api = { readResumeFile };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.DYCResumeFile = api;
}(typeof window !== 'undefined' ? window : globalThis));
