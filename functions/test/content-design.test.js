'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const list = (dir) => fs.readdirSync(path.join(root, dir)).filter((name) => name.endsWith('.html')).map((name) => `${dir}/${name}`);
const contentPages = [...list('blog'), ...list('tools'), ...list('services'), 'privacy.html', 'free-call.html', '404.html'];

test('scroll reveal never hides what is already on the first screen', () => {
    const { belowFold } = require('../../motion.js');
    const at = (top) => ({ top, getBoundingClientRect: () => ({ top }) });
    assert.deepEqual(belowFold([at(0), at(799), at(800), at(2400)], 800).map((el) => el.top), [800, 2400]);
});

test('contents links get readable, unique ids and keep ids that already exist', () => {
    const { headingIds } = require('../../motion.js');
    const ids = headingIds([
        { text: 'Do freshers still need one?' },
        { text: 'Mistakes to avoid' },
        { text: 'Mistakes to avoid' },
        { text: 'Template', id: 'resume-template' },
        { text: '???' },
    ]);
    assert.deepEqual(ids, ['do-freshers-still-need-one', 'mistakes-to-avoid', 'mistakes-to-avoid-2', 'resume-template', 'section']);
});

test('content pages share the homepage look: page heading, handwritten font and deferred motion script', () => {
    const themed = read('index.html');
    const motion = themed.match(/motion\.min\.js\?v=\d+/)[0];
    for (const file of contentPages) {
        const html = read(file);
        assert.match(html, /<header class="page-(?:head|hero)[^"]*">[\s\S]*?<h1 class="blog-title"[\s\S]*?<\/header>/, `${file} heading block`);
        assert.match(html, /family=Caveat/, `${file} handwritten font`);
        assert.ok(html.includes(themed.match(/theme\.min\.css\?v=\d+/)[0]), `${file} loads the shared theme`);
        assert.ok(html.includes(`<script src="/${motion}" defer></script>`), `${file} loads the same motion version as the homepage`);
        assert.equal((html.match(/<div\b/g) || []).length, (html.match(/<\/div>/g) || []).length, `${file} balanced divs`);
    }
});

test('animations are optional, and revealed content always prints', () => {
    const css = read('blog/blog.css');
    assert.match(css, /@media print\s*\{[\s\S]*?\.reveal[^{]*\{[^}]*opacity:\s*1\s*!important/);
    for (const file of ['blog/blog.css', 'tools/tools.css']) {
        const outside = read(file).replace(/@media \(prefers-reduced-motion: no-preference\)\s*\{(?:[^{}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})*[^{}]*\}/g, '');
        assert.doesNotMatch(outside, /animation:/, `${file} keeps animations behind the motion preference`);
    }
});

test('long pages fold common questions so readers scan headings first', () => {
    const folded = { 'tools/resume-builder.html': 8, 'blog/career-objective-for-freshers.html': 3, 'blog/how-to-use-ai-to-get-a-job.html': 3 };
    for (const [file, count] of Object.entries(folded)) {
        const blocks = read(file).match(/<details class="qa">[\s\S]*?<\/details>/g) || [];
        assert.equal(blocks.length, count, file);
        for (const block of blocks) {
            assert.match(block, /^<details class="qa">\s*<summary><h3>[^<]+<\/h3><\/summary>\s*<p>/, file);
            assert.doesNotMatch(block, /<h2\b/, `${file}: section headings stay visible`);
        }
    }
});

test('hub cards use icons that exist in the local icon set', () => {
    const icons = read('icons.css');
    for (const file of ['blog/index.html', 'tools/index.html']) {
        const html = read(file);
        const cards = html.match(/<a class="blog-card[\s\S]*?<\/a>/g);
        for (const card of cards) {
            const name = card.match(/class="card-icon"[^>]*><i class="fa[sb] (fa-[a-z0-9-]+)"/)?.[1];
            assert.ok(name && icons.includes(`.${name} {`), `${file}: ${card.slice(0, 80)}`);
        }
    }
});
