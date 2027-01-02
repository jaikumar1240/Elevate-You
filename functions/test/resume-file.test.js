'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const zlib = require('node:zlib');

const load = () => require(path.join(__dirname, '../../tools/resume-file.js'));

// The smallest .zip a Word reader needs: deflated entries plus the central directory.
function zip(files) {
    const local = [];
    const central = [];
    let offset = 0;
    for (const [name, content] of Object.entries(files)) {
        const data = zlib.deflateRawSync(Buffer.from(content));
        const head = Buffer.alloc(30);
        head.writeUInt32LE(0x04034b50, 0);
        head.writeUInt16LE(8, 8);
        head.writeUInt32LE(data.length, 18);
        head.writeUInt16LE(name.length, 26);
        const entry = Buffer.alloc(46);
        entry.writeUInt32LE(0x02014b50, 0);
        entry.writeUInt16LE(8, 10);
        entry.writeUInt32LE(data.length, 20);
        entry.writeUInt16LE(name.length, 28);
        entry.writeUInt32LE(offset, 42);
        local.push(head, Buffer.from(name), data);
        central.push(entry, Buffer.from(name));
        offset += head.length + name.length + data.length;
    }
    const directory = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(files).length, 10);
    end.writeUInt32LE(directory.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...local, directory, end]);
}

const file = (name, bytes) => ({ name, size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer });
const paragraph = (text, extra = '') => `<w:p><w:pPr>${extra}</w:pPr><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

test('a Word file gives its header, paragraphs, list bullets and link addresses as lines', async () => {
    const { readResumeFile } = load();
    const docx = zip({
        'word/header1.xml': `<w:hdr>${paragraph('neha@mail.test')}</w:hdr>`,
        'word/document.xml': `<w:document><w:body>${paragraph('Neha Example')}${paragraph('Projects')}<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/></w:numPr></w:pPr><w:r><w:t>Built a Q&amp;A </w:t></w:r><w:r><w:t>board</w:t></w:r><w:r><w:tab/><w:t>2026</w:t></w:r></w:p></w:body></w:document>`,
        'word/_rels/document.xml.rels': '<Relationships><Relationship Id="rId1" Type="x/hyperlink" Target="https://linkedin.com/in/neha-example" TargetMode="External"/></Relationships>',
    });
    assert.deepEqual(await readResumeFile(file('Resume.DOCX', docx)), {
        text: 'neha@mail.test\nNeha Example\nProjects\n• Built a Q&A board 2026\nhttps://linkedin.com/in/neha-example',
    });
});

// A stand-in for PDF.js with one page. Positions are [.., .., .., .., x, y] as PDF.js reports them.
const item = (str, x, y, width = str.length * 5, hasEOL = false) => ({ str, transform: [10, 0, 0, 10, x, y], width, height: 10, hasEOL });
const fakePdf = (items, annotations = []) => async () => ({
    getDocument: () => ({
        promise: Promise.resolve({
            numPages: 1,
            getPage: async () => ({ getTextContent: async () => ({ items }), getAnnotations: async () => annotations }),
        }),
        destroy: async () => {},
    }),
});

test('a PDF is rebuilt into lines, with bullet symbols and hidden link addresses', async () => {
    const { readResumeFile } = load();
    const items = [
        item('Neha', 40, 800), item('Example', 66, 800), item('Pro', 40, 780, 15), item('jects', 55, 780),
        item('\uf0b7', 40, 760, 5), item('Built a seat booking app used by students', 52, 760.4, 200, true),
        item('LinkedIn', 40, 740),
    ];
    const pdf = { name: 'resume.pdf', size: 100, arrayBuffer: async () => new ArrayBuffer(8) };
    assert.deepEqual(await readResumeFile(pdf, { loadPdf: fakePdf(items, [{ url: 'https://linkedin.com/in/neha-example' }, {}]) }), {
        text: 'Neha Example\nProjects\n• Built a seat booking app used by students\nLinkedIn\nhttps://linkedin.com/in/neha-example',
    });
});

test('files it cannot read get a plain reason and point to pasting the text', async () => {
    const { readResumeFile } = load();
    const bytes = (name, size = 100) => ({ name, size, arrayBuffer: async () => new ArrayBuffer(8) });
    const error = async (input, options) => {
        const result = await readResumeFile(input, options);
        assert.equal('text' in result, false);
        assert.match(result.error, /paste/i);
        return result.error;
    };
    assert.match(await error(bytes('resume.doc')), /PDF or Word/);
    assert.match(await error(bytes('photo.jpg')), /PDF or Word/);
    assert.match(await error(bytes('resume.pdf', 6 * 1024 * 1024)), /5 MB/);
    assert.match(await error(bytes('resume.pdf'), { loadPdf: fakePdf([item('  ', 1, 1)]) }), /scanned/);
    assert.match(await error(bytes('resume.pdf'), {
        loadPdf: async () => ({ getDocument: () => ({ promise: Promise.reject(Object.assign(new Error('x'), { name: 'PasswordException' })) }) }),
    }), /password/);
    assert.match(await error(bytes('resume.docx')), /could not be read/);
});
