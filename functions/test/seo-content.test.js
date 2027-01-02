'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('editable prices are not repeated in static marketing copy or structured offers', () => {
    const root = path.join(__dirname, '../..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const outsideInitialCards = html.replace(/<div class="plans-grid"[\s\S]*?<!-- Comparison note -->/, '');
    assert.doesNotMatch(outsideInitialCards, /₹\s*(?:89|199|349|799|1,499|1499)|"price":|"priceRange":|data-target="89"/);
    assert.match(html, /id="plansGrid" hidden/);
    const css = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
    assert.match(css, /#plans\s+\[hidden\][^{]*\{[^}]*display:\s*none\s*!important/);
});

test('resume review and mock interview pages are useful, discoverable service landing pages', () => {
    const services = [
        {
            file: 'services/resume-review.html',
            url: `${ORIGIN}/services/resume-review`,
            title: /Resume Review for Freshers/,
            links: ['/blog/how-to-write-a-fresher-resume', '/blog/ats-resume-for-freshers']
        },
        {
            file: 'services/mock-interview.html',
            url: `${ORIGIN}/services/mock-interview`,
            title: /Mock Interview for Freshers/,
            links: ['/blog/tell-me-about-yourself-answer-for-freshers', '/blog/common-hr-interview-questions-for-freshers']
        }
    ];
    const homepage = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const blogIndex = fs.readFileSync(path.join(ROOT, 'blog/index.html'), 'utf8');
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');

    for (const service of services) {
        const filePath = path.join(ROOT, service.file);
        assert.ok(fs.existsSync(filePath), `${service.file} should exist`);
        const html = fs.readFileSync(filePath, 'utf8');
        const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] || '');
        const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] || '');
        assert.match(title, service.title);
        assert.ok(title.endsWith(' | DebugYourCareer'));
        assert.ok(description.length >= 70 && description.length <= 160);
        assert.match(html, new RegExp(`<link rel="canonical" href="${service.url}">`));
        assert.match(html, /<h1\b/);
        assert.match(html, /href="\/#plans"/);
        assert.doesNotMatch(html, /₹\s*[\d,]+/, 'service pages should not duplicate admin-managed prices');
        assert.ok(homepage.includes(service.url.replace(ORIGIN, '')), `${service.file} should be linked from the homepage`);
        assert.ok(blogIndex.includes(service.url.replace(ORIGIN, '')), `${service.file} should be linked from the blog index`);
        assert.ok(sitemap.includes(`<loc>${service.url}</loc>`), `${service.file} should be in the sitemap`);
        for (const link of service.links) {
            assert.ok(html.includes(`href="${link}"`), `${service.file} should link to helpful related content`);
        }
    }
});

test('service pages offer their own plan at the top and again at the end', () => {
    for (const [file, plan] of [['services/resume-review.html', 'resume'], ['services/mock-interview.html', 'mock']]) {
        const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
        const link = `href="/?book=${plan}&amp;from=service"`;
        const intro = html.slice(0, html.indexOf('<h2'));
        const cta = html.match(/<div class="blog-cta">[\s\S]*?<\/div>/)[0];
        assert.ok(intro.includes(link), `${file} should have a booking link before the first heading`);
        assert.ok(cta.includes(link), `${file} closing box should book ${plan}`);
        assert.ok(cta.includes('href="/#plans"'), `${file} should still link to all plans`);
    }
});

test('fresher resume guide includes an adaptable no-experience template', () => {
    const article = fs.readFileSync(path.join(__dirname, '../../blog/how-to-write-a-fresher-resume.html'), 'utf8');
    const template = article.match(/<section id="resume-template"[\s\S]*?<\/section>/i);

    assert.ok(template, 'The guide should include a resume template');
    assert.match(template[0], /education/i);
    assert.match(template[0], /projects/i);
    assert.match(template[0], /skills/i);
    assert.match(template[0], /your own experience/i);
});

test('resume template does not inherit landing-page section padding', () => {
    const styles = fs.readFileSync(path.join(__dirname, '../../blog/blog.css'), 'utf8');

    assert.match(styles, /\.blog-body\s+#resume-template\s*\{[^}]*padding:\s*0\s*;/);
});

test('resume guide requests a versioned blog stylesheet', () => {
    const article = fs.readFileSync(path.join(__dirname, '../../blog/how-to-write-a-fresher-resume.html'), 'utf8');

    assert.match(article, /href="\/blog\/blog\.min\.css\?v=\d+"/);
});

test('every article offers the one plan that matches its topic, while reading and at the end', () => {
    const { defaultCatalog } = require('../lib/catalog');
    const planIds = new Set(defaultCatalog().plans.map((plan) => plan.id));
    const articles = {
        'ats-resume-for-freshers': 'resume',
        'how-to-write-a-fresher-resume': 'resume',
        'resume-mistakes-freshers-make': 'resume',
        'career-objective-for-freshers': 'resume',
        'off-campus-job-search-for-freshers': 'resume',
        'tell-me-about-yourself-answer-for-freshers': 'mock',
        'why-should-we-hire-you-answer-for-freshers': 'mock',
        'common-hr-interview-questions-for-freshers': 'mock',
        'ai-mock-interview-practice-for-freshers': 'mock',
        'linkedin-profile-tips-for-freshers': 'social',
        'campus-placement-preparation-roadmap': 'placement',
        'why-you-keep-getting-rejected-in-interviews': 'diagnosis',
        'how-to-use-ai-to-get-a-job': 'diagnosis',
        'ai-skills-for-freshers': 'diagnosis',
        'will-ai-replace-fresher-jobs': 'diagnosis'
    };
    for (const [slug, plan] of Object.entries(articles)) {
        const html = fs.readFileSync(path.join(ROOT, `blog/${slug}.html`), 'utf8');
        assert.ok(planIds.has(plan), `${plan} is a catalog plan`);
        const link = `href="/?book=${plan}&amp;from=blog"`;
        const bar = html.match(/<div class="book-bar no-print" data-nosnippet>[\s\S]*?<\/div>/)?.[0] || '';
        assert.ok(bar.includes(link), `${slug} booking bar should book ${plan}`);
        assert.equal(html.split('class="book-bar').length, 2, `${slug} should have one booking bar`);
        const cta = html.match(/<div class="blog-cta">[\s\S]*?<\/div>/)[0];
        assert.ok(cta.includes(link), `${slug} closing CTA should book ${plan}`);
        assert.ok(html.indexOf(bar) < html.indexOf(cta), `${slug} bar should come before the closing CTA`);
    }
});

test('resume article structured data matches its visible heading', () => {
    const article = fs.readFileSync(path.join(__dirname, '../../blog/how-to-write-a-fresher-resume.html'), 'utf8');
    const structuredData = Array.from(article.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
        (match) => JSON.parse(match[1]));
    const articleData = structuredData.find((item) => item['@type'] === 'Article');
    const heading = article.match(/<h1[^>]*>([^<]+)<\/h1>/);

    assert.ok(articleData, 'Article structured data should be present');
    assert.ok(heading, 'The article should have a visible heading');
    assert.equal(articleData.headline, heading[1]);
});

test('resume revision dates are consistent across the article and sitemap', () => {
    const article = fs.readFileSync(path.join(__dirname, '../../blog/how-to-write-a-fresher-resume.html'), 'utf8');
    const sitemap = fs.readFileSync(path.join(__dirname, '../../sitemap.xml'), 'utf8');
    const modifiedDate = article.match(/"dateModified":\s*"(\d{4}-\d{2}-\d{2})"/)?.[1];
    const articleSitemapDate = sitemap.match(/<loc>https:\/\/debugyourcareer\.in\/blog\/how-to-write-a-fresher-resume<\/loc><lastmod>([^<]+)<\/lastmod>/)?.[1];
    const blogSitemapDate = sitemap.match(/<loc>https:\/\/debugyourcareer\.in\/blog\/<\/loc><lastmod>([^<]+)<\/lastmod>/)?.[1];

    assert.ok(modifiedDate, 'The article should have a modification date');
    assert.ok(modifiedDate >= '2026-11-06', 'The date should reflect the resume guide update');
    assert.equal(articleSitemapDate, modifiedDate);
    assert.ok(blogSitemapDate >= '2026-11-06', 'The blog sitemap date should reflect its updated article card');
    const readableDate = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC'
    }).format(new Date(`${modifiedDate}T00:00:00Z`));
    assert.ok(article.includes(`Updated ${readableDate}`));
});

test('About section displays Jai Rajput’s supplied portrait', () => {
    const homepage = fs.readFileSync(path.join(__dirname, '../../index.html'), 'utf8');
    const about = homepage.match(/<section id="about-me"[\s\S]*?<\/section>/i)?.[0];

    assert.ok(about, 'The About section should be present');
    assert.match(about, /src="assets\/jai-rajput-about\.jpg"/);
    assert.ok(fs.existsSync(path.join(__dirname, '../../assets/jai-rajput-about.jpg')));
});

test('pages render small logo assets and defer below-the-fold images', () => {
    const root = path.join(__dirname, '../..');
    const pages = ['index.html', '404.html', ...fs.readdirSync(path.join(root, 'blog'))
        .filter((file) => file.endsWith('.html')).map((file) => `blog/${file}`)];

    for (const page of pages) {
        const html = fs.readFileSync(path.join(root, page), 'utf8');
        const renderedLogos = html.match(/<(?:img|link)\b[^>]*dyc-logo[^>]*>/g) || [];

        assert.ok(renderedLogos.length > 0, `${page} should render the logo`);
        for (const tag of renderedLogos) {
            assert.doesNotMatch(tag, /dyc-logo-transparent\.png/, `${page} should not render the full-size logo: ${tag}`);
        }
        for (const img of html.match(/<img\b[^>]*>/g) || []) {
            assert.match(img, /\bwidth="\d+"/, `${page} image needs width: ${img}`);
            assert.match(img, /\bheight="\d+"/, `${page} image needs height: ${img}`);
        }
    }

    for (const file of ['dyc-logo-96.png', 'dyc-logo-180.png']) {
        const size = fs.statSync(path.join(root, 'assets', file)).size;
        assert.ok(size < 40 * 1024, `${file} should be small (was ${size} bytes)`);
    }

    const homepage = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    assert.match(homepage, /<img\b[^>]*jai-rajput-about[^>]*loading="lazy"/);
    assert.match(homepage, /<img\b[^>]*footer-logo__img[^>]*loading="lazy"/);
});

test('public URLs, SEO metadata, and site configuration use the new domain', () => {
    const root = path.join(__dirname, '../..');
    const oldDomain = `${'elevate-personality'}.${'web.app'}`;
    const newOrigin = 'https://debugyourcareer.in';
    const blogPages = fs.readdirSync(path.join(root, 'blog')).filter((name) => name.endsWith('.html'));
    const files = [
        'README.md',
        'index.html',
        'robots.txt',
        'sitemap.xml',
        'functions/lib/config.js',
        'functions/.env.elevate-personality',
        ...blogPages.map((name) => path.join('blog', name)),
    ];

    for (const file of files) {
        const content = fs.readFileSync(path.join(root, file), 'utf8');
        assert.ok(!content.includes(oldDomain), `${file} should not reference the previous domain`);
    }

    const sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
    const sitemapUrls = Array.from(sitemap.matchAll(/<loc>([^<]+)<\/loc>/g), (match) => new URL(match[1]));
    assert.ok(sitemapUrls.length > 0, 'The sitemap should include public pages');
    assert.ok(sitemapUrls.every((url) => url.origin === newOrigin), 'Sitemap URLs should use the new domain');
    assert.match(fs.readFileSync(path.join(root, 'robots.txt'), 'utf8'), /Sitemap: https:\/\/debugyourcareer\.in\/sitemap\.xml/);
});

const ROOT = path.join(__dirname, '../..');
const ORIGIN = 'https://debugyourcareer.in';
const blogArticles = () => fs.readdirSync(path.join(ROOT, 'blog'))
    .filter((name) => name.endsWith('.html') && name !== 'index.html')
    .map((name) => name.replace(/\.html$/, ''));

test('AI skills guide gives freshers a sourced practice plan and a discoverable canonical page', () => {
    const slug = 'ai-skills-for-freshers';
    assert.ok(blogArticles().includes(slug), 'missing AI skills guide');
    const html = fs.readFileSync(path.join(ROOT, 'blog', `${slug}.html`), 'utf8');
    assert.match(html, /id="practice-plan"/);
    assert.match(html, /https:\/\/news\.linkedin\.com\/2026\/Skills-on-the-rise-2026/);
    assert.match(html, /synthetic|fictional/i);
    assert.match(html, /AI-assisted/i);
    assert.ok(fs.readFileSync(path.join(ROOT, 'blog/index.html'), 'utf8').includes(`/blog/${slug}`));
    assert.ok(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes(`/blog/${slug}`));
    assert.ok(fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8').includes(`/blog/${slug}`));
});

test('the blog has an AI and careers hub with honest, sourced guides students can act on', () => {
    const guides = {
        'how-to-use-ai-to-get-a-job': [/id="prompts"/, /hidden text/i, /https:\/\/news\.linkedin\.com\/2026\/LinkedIn-Research-Talent-2026/],
        'ai-mock-interview-practice-for-freshers': [/id="mock-interview-prompt"/, /during a live interview|live interview or test/i],
        'will-ai-replace-fresher-jobs': [/https:\/\/www\.weforum\.org\/publications\/the-future-of-jobs-report-2025\//, /78 million/],
    };
    const blogIndex = fs.readFileSync(path.join(ROOT, 'blog/index.html'), 'utf8');
    const hub = blogIndex.match(/<section class="hub-group" aria-labelledby="ai-careers">[\s\S]*?<\/section>/)?.[0] || '';
    assert.ok(hub, 'blog index should group the AI guides');
    for (const [slug, checks] of Object.entries(guides)) {
        assert.ok(blogArticles().includes(slug), `missing AI guide: ${slug}`);
        const html = fs.readFileSync(path.join(ROOT, 'blog', `${slug}.html`), 'utf8');
        for (const check of checks) assert.match(html, check, `${slug}: ${check}`);
        assert.match(html, /AI-assisted/i, `${slug} discloses AI assistance`);
        assert.ok(hub.includes(`href="/blog/${slug}"`), `${slug} in the AI hub`);
    }
    assert.ok(hub.includes('href="/blog/ai-skills-for-freshers"'), 'the existing AI skills plan belongs in the hub');
});

test('ATS guide teaches truthful job-description tailoring without promising a score', () => {
    const slug = 'ats-resume-for-freshers';
    assert.ok(blogArticles().includes(slug), 'missing ATS resume guide');
    const html = fs.readFileSync(path.join(ROOT, 'blog', `${slug}.html`), 'utf8');
    assert.match(html, /id="tailoring-example"/);
    assert.match(html, /https:\/\/careerservices\.fas\.harvard\.edu/);
    assert.match(html, /no universal ATS score/i);
    assert.match(html, /AI-assisted/i);
});

test('off-campus guide includes a weekly application plan and official vacancy checks', () => {
    const slug = 'off-campus-job-search-for-freshers';
    assert.ok(blogArticles().includes(slug), 'missing off-campus job-search guide');
    const html = fs.readFileSync(path.join(ROOT, 'blog', `${slug}.html`), 'utf8');
    assert.match(html, /id="weekly-plan"/);
    assert.match(html, /https:\/\/www\.ncs\.gov\.in\//);
    assert.match(html, /not a list of confirmed vacancies/i);
    assert.match(html, /AI-assisted/i);
});

test('public analytics ignores only owned referrals while preserving external sources and campaign URLs', () => {
    const vm = require('node:vm');
    const file = path.join(ROOT, 'analytics.js');
    assert.ok(fs.existsSync(file), 'missing shared analytics configuration');
    const source = fs.readFileSync(file, 'utf8');
    const cases = [
        ['https://elevate-personality.web.app/blog/', true],
        ['https://elevate-personality.firebaseapp.com/', true],
        ['https://debugyourcareer.in/blog/', true],
        ['https://console.firebase.google.com/', true],
        ['https://linkedin.com/feed/', false],
        ['https://google.com/search?q=resume', false],
        ['https://evil.web.app/', false],
        ['https://debugyourcareer.in.evil.example/', false],
        ['', false],
    ];
    for (const [referrer, expected] of cases) {
        const window = { location: { href: `${ORIGIN}/?utm_source=linkedin&utm_medium=social` } };
        vm.runInNewContext(source, { window, document: { referrer }, URL });
        const configs = window.dataLayer.filter((args) => args[0] === 'config');
        assert.equal(configs.length, 1, 'one automatic page-view configuration');
        assert.equal(configs[0][1], 'G-TQDPKWBBW0');
        assert.equal(configs[0][2].ignore_referrer, expected, referrer);
        assert.match(window.location.href, /utm_source=linkedin/);
    }
    for (const file of ['index.html', 'blog/index.html', ...blogArticles().map(s => `blog/${s}.html`)]) {
        const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
        assert.equal((html.match(/src="\/analytics\.js\?v=1"/g) || []).length, 1, file);
        assert.doesNotMatch(html, /gtag\('config'/, 'configuration must not fire twice');
    }
});

test('shared analytics configuration never blocks the first paint of any page', () => {
    for (const file of indexablePages()) {
        const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
        const tag = html.match(/<script[^>]*src="\/analytics\.js\?v=\d+"[^>]*>/);
        assert.ok(tag, `${file} loads the shared analytics configuration`);
        assert.match(tag[0], /\sdefer\b/, `${file} defers analytics.js`);
    }
});

test('blog navigation remains available on narrow screens without overflowing the article grid', () => {
    const css = fs.readFileSync(path.join(ROOT, 'blog/blog.css'), 'utf8');
    assert.match(css, /@media\s*\(max-width:\s*767px\)[\s\S]*?\.navbar \.nav-menu\s*\{[^}]*display:\s*flex/);
    assert.match(css, /minmax\(min\(100%,\s*280px\),\s*1fr\)/);
    const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const theme = home.match(/href="(theme\.min\.css\?v=\d+)"/)?.[1];
    assert.ok(theme, 'homepage loads a versioned shared theme');
    for (const file of ['blog/index.html', ...blogArticles().map(s => `blog/${s}.html`)]) {
        const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
        const sharedTheme = html.indexOf(`href="/${theme}"`);
        assert.ok(sharedTheme > -1 && sharedTheme < html.search(/href="\/blog\/blog\.min\.css\?v=\d+"/), file);
    }
});

test('every blog article is self-canonical, in the sitemap, and linked from the blog index', () => {
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    const blogIndex = fs.readFileSync(path.join(ROOT, 'blog/index.html'), 'utf8');

    for (const slug of blogArticles()) {
        const url = `${ORIGIN}/blog/${slug}`;
        const html = fs.readFileSync(path.join(ROOT, 'blog', `${slug}.html`), 'utf8');
        assert.ok(html.includes(`<link rel="canonical" href="${url}">`), `${slug} canonical`);
        assert.ok(sitemap.includes(`<loc>${url}</loc>`), `${slug} in sitemap`);
        assert.ok(blogIndex.includes(`href="/blog/${slug}"`), `${slug} linked from blog index`);
        const article = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
            (m) => JSON.parse(m[1])).find((d) => d['@type'] === 'Article');
        assert.equal(article?.headline, html.match(/<h1[^>]*>([^<]+)<\/h1>/)?.[1], `${slug} headline`);
    }
});

test('blog covers the highest-demand fresher interview and profile topics', () => {
    const slugs = blogArticles();
    for (const slug of [
        'tell-me-about-yourself-answer-for-freshers',
        'why-should-we-hire-you-answer-for-freshers',
        'linkedin-profile-tips-for-freshers',
    ]) {
        assert.ok(slugs.includes(slug), `missing article: ${slug}`);
    }
});

test('the career objective guide gives usable examples and connects with the free resume builder', () => {
    const slug = 'career-objective-for-freshers';
    assert.ok(blogArticles().includes(slug), `missing article: ${slug}`);
    const html = fs.readFileSync(path.join(ROOT, 'blog', `${slug}.html`), 'utf8');
    assert.ok((html.match(/<blockquote>/g) || []).length >= 6, 'needs at least six degree-specific examples');
    assert.match(html, /href="\/tools\/resume-builder"/, 'the guide should send readers to the builder');
    for (const page of ['tools/resume-builder.html', 'tools/fresher-resume-template.html']) {
        assert.ok(fs.readFileSync(path.join(ROOT, page), 'utf8').includes(`href="/blog/${slug}"`), `${page} should link to the guide`);
    }
});

test('public pages redirect legacy Firebase hosts to the canonical domain', () => {
    const vm = require('node:vm');
    const pages = ['index.html', 'blog/index.html', ...blogArticles().map((s) => `blog/${s}.html`)];
    for (const page of pages) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const script = html.match(/<script>\s*(\/\*\s*canonical-host\s*\*\/[\s\S]*?)<\/script>/)?.[1];
        assert.ok(script, `${page} should include the canonical-host redirect`);
        const run = (hostname) => {
            let target = null;
            vm.runInNewContext(script, { location: { hostname, pathname: '/blog/x', search: '?utm_source=a', hash: '#h', replace: (u) => { target = u; } } });
            return target;
        };
        assert.equal(run('elevate-personality.web.app'), 'https://debugyourcareer.in/blog/x?utm_source=a#h');
        assert.equal(run('elevate-personality.firebaseapp.com'), 'https://debugyourcareer.in/blog/x?utm_source=a#h');
        assert.equal(run('debugyourcareer.in'), null);
        assert.equal(run('localhost'), null);
    }
});

test('an IndexNow key file is published at the site root', () => {
    const keys = fs.readdirSync(ROOT).filter((n) => /^[a-f0-9]{32}\.txt$/.test(n));
    assert.equal(keys.length, 1, 'exactly one IndexNow key file');
    assert.equal(fs.readFileSync(path.join(ROOT, keys[0]), 'utf8').trim(), keys[0].replace('.txt', ''));
});

test('homepage links to every blog article', () => {
    const homepage = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    for (const slug of blogArticles()) {
        assert.ok(homepage.includes(`href="/blog/${slug}"`), `homepage should link to ${slug}`);
    }
});

test('homepage connects the business social profiles for visitors and search engines', () => {
    const homepage = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const profiles = [
        'https://www.instagram.com/debugyour.career/',
        'https://www.linkedin.com/company/debugyourcareer',
        'https://www.youtube.com/@DebugYour.Career',
    ];
    const graph = Array.from(homepage.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
        (match) => JSON.parse(match[1])).flatMap((data) => data['@graph'] || [data]);
    const business = graph.find((item) => item['@id'] === `${ORIGIN}/#business`);
    assert.ok(business, 'The business structured data should exist');
    for (const profile of profiles) {
        assert.ok(homepage.includes(`href="${profile}"`), `Homepage should link to ${profile}`);
        assert.ok(business.sameAs?.includes(profile), `Business sameAs should include ${profile}`);
    }
});

function jsonLd(file) {
    const html = fs.readFileSync(path.join(ROOT, file), 'utf8');
    return Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
        (match) => JSON.parse(match[1])).flatMap((data) => data['@graph'] || [data]);
}

test('every article credits the same founder entity and the business as publisher', () => {
    const founder = jsonLd('index.html').find((item) => item['@id'] === `${ORIGIN}/#founder`);
    assert.equal(founder?.['@type'], 'Person');
    assert.equal(founder.name, 'Jai Rajput');
    assert.equal(founder.url, `${ORIGIN}/#about-me`);
    assert.ok(founder.sameAs?.includes('https://www.linkedin.com/in/jaikumar1240'));
    const articles = fs.readdirSync(path.join(ROOT, 'blog')).filter((name) => name.endsWith('.html') && name !== 'index.html');
    for (const name of articles) {
        const html = fs.readFileSync(path.join(ROOT, 'blog', name), 'utf8');
        const article = jsonLd(`blog/${name}`).find((item) => item['@type'] === 'Article');
        const byline = html.match(/<p class="blog-meta">By ([^·|<]+?)\s*[·|]/)?.[1];
        assert.ok(byline, `${name} should show a visible byline`);
        if (byline === 'Jai Rajput') {
            assert.equal(article?.author?.['@type'], 'Person', `${name} author type`);
            assert.equal(article.author['@id'], `${ORIGIN}/#founder`, `${name} author`);
            assert.equal(article.author.name, 'Jai Rajput', `${name} author name`);
        } else {
            assert.equal(article?.author?.['@type'], 'Organization', `${name} author should match the visible "${byline}" byline`);
            assert.equal(article.author['@id'], `${ORIGIN}/#business`, `${name} author`);
            assert.ok(byline.startsWith(article.author.name), `${name}: byline "${byline}" should name ${article.author.name}`);
        }
        assert.equal(article.publisher?.['@id'], `${ORIGIN}/#business`, `${name} publisher`);
    }
});

test('llms.txt summarises the business and links every sitemap page', () => {
    const file = path.join(ROOT, 'llms.txt');
    assert.ok(fs.existsSync(file), 'llms.txt should be published at the site root');
    const text = fs.readFileSync(file, 'utf8');
    assert.match(text, /^# DebugYourCareer\n/);
    assert.match(text, /\n> .+/);
    const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
    for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        assert.ok(text.includes(`](${url})`), `llms.txt should link ${url}`);
    }
});

function publicPages() {
    return ['index.html', ...fs.readdirSync(path.join(ROOT, 'blog')).filter((name) => name.endsWith('.html')).map((name) => `blog/${name}`)];
}

function indexablePages() {
    const htmlIn = (dir) => fs.readdirSync(path.join(ROOT, dir)).filter((name) => name.endsWith('.html')).map((name) => `${dir}/${name}`);
    return [...publicPages(), 'privacy.html', 'free-call.html', ...htmlIn('services'), ...htmlIn('tools')];
}

function decode(text) {
    return text.replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/&quot;/g, '"');
}

test('meta descriptions fit in a search snippet without truncation', () => {
    for (const page of indexablePages()) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const description = decode(html.match(/<meta name="description" content="([^"]*)"/)?.[1] || '');
        assert.ok(description.length >= 70 && description.length <= 160, `${page}: ${description.length} characters`);
    }
});

test('page titles keep the brand visible within a typical search result width', () => {
    for (const page of indexablePages()) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] || '');
        assert.ok(title.endsWith(' | DebugYourCareer'), `${page} title should end with the brand`);
        assert.ok(title.length <= 70, `${page}: ${title.length} characters`);
    }
});

function jpegSize(bytes) {
    let offset = 2;
    while (offset < bytes.length) {
        assert.equal(bytes[offset], 0xff, 'not a valid JPEG segment');
        const marker = bytes[offset + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
            return [bytes.readUInt16BE(offset + 7), bytes.readUInt16BE(offset + 5)];
        }
        offset += 2 + bytes.readUInt16BE(offset + 2);
    }
    throw new Error('no JPEG frame header');
}

test('every page shares a 1.91:1 social card that matches its declared size', () => {
    for (const page of indexablePages()) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const src = html.match(/<meta property="og:image" content="https:\/\/debugyourcareer\.in(\/[^"]+)"/)?.[1];
        assert.ok(src, `${page} needs an og:image on the site domain`);
        const file = path.join(ROOT, src);
        assert.ok(fs.existsSync(file), `${page}: ${src} is missing`);
        assert.ok(src.endsWith('.jpg'), `${page}: ${src} should be a JPEG social card`);
        const bytes = fs.readFileSync(file);
        const [width, height] = jpegSize(bytes);
        assert.ok(width >= 1200 && Math.abs(width / height - 1200 / 630) < 0.02, `${page}: ${src} is ${width}x${height}`);
        assert.ok(bytes.length < 300 * 1024, `${page}: ${src} should stay under 300 KB for WhatsApp`);
        assert.match(html, new RegExp(`<meta property="og:image:width" content="${width}">`), `${page} og:image:width`);
        assert.match(html, new RegExp(`<meta property="og:image:height" content="${height}">`), `${page} og:image:height`);
        assert.match(html, /<meta property="og:image:alt" content="[^"]{10,}">/, `${page} og:image:alt`);
    }
});

test('every article is linked from at least two other articles', () => {
    const articles = fs.readdirSync(path.join(ROOT, 'blog')).filter((name) => name.endsWith('.html') && name !== 'index.html');
    for (const target of articles) {
        const slug = target.replace(/\.html$/, '');
        const linking = articles.filter((name) => name !== target
            && fs.readFileSync(path.join(ROOT, 'blog', name), 'utf8').includes(`href="/blog/${slug}"`));
        assert.ok(linking.length >= 2, `${slug} is linked from ${linking.length} articles`);
    }
});

test('third-party font and icon stylesheets do not block the first render', () => {
    for (const page of publicPages()) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        const links = Array.from(html.replace(/<noscript>[\s\S]*?<\/noscript>/g, '').matchAll(/<link\b[^>]*href="https:\/\/(?:fonts\.googleapis\.com|cdnjs\.cloudflare\.com)[^"]*"[^>]*>/g), (m) => m[0])
            .filter((tag) => /stylesheet/.test(tag));
        for (const tag of links) {
            assert.match(tag, /media="print"/, `${page}: ${tag}`);
            assert.match(tag, /onload="this\.media='all'"/, `${page}: ${tag}`);
            const href = tag.match(/href="([^"]+)"/)[1];
            assert.ok(html.includes(`<noscript><link rel="stylesheet" href="${href}"></noscript>`), `${page}: no-JS fallback for ${href}`);
        }
    }
});

test('every article opens with a short direct answer', () => {
    for (const slug of blogArticles()) {
        const html = fs.readFileSync(path.join(ROOT, 'blog', `${slug}.html`), 'utf8');
        const block = html.match(/<p class="blog-lead">[\s\S]*?<\/p>\s*<blockquote class="quick-answer"><strong>Short answer:<\/strong>([^<]+)<\/blockquote>/)?.[1];
        assert.ok(block, `${slug} should place a short answer right after the lead`);
        const words = block.trim().split(/\s+/).length;
        assert.ok(words >= 35 && words <= 70, `${slug}: ${words} words`);
    }
});

test('the homepage hero paints without waiting for the scroll-reveal script', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const selectors = html.match(/Scroll reveal[\s\S]*?querySelectorAll\(([\s\S]*?)\);/)?.[1];
    assert.ok(selectors, 'scroll-reveal target list should exist');
    assert.doesNotMatch(selectors, /\.hero/, 'the hero holds the LCP text and must not start hidden');
});

test('homepage icons come from the local subset, which defines every icon the site uses', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const script = fs.readFileSync(path.join(ROOT, 'script.js'), 'utf8');
    const icons = fs.readFileSync(path.join(ROOT, 'icons.css'), 'utf8');
    assert.doesNotMatch(html, /font-awesome/, 'no Font Awesome CDN stylesheet or font');
    assert.match(html, /<link rel="stylesheet" href="icons\.css\?v=\d+" media="print" onload="this\.media='all'">/, 'icons must not block first paint');
    assert.match(html, /<noscript><link rel="stylesheet" href="icons\.css\?v=\d+"><\/noscript>/);
    const used = new Set([...`${html}${script}`.matchAll(/class="fa[sb] (fa-[a-z0-9-]+)/g)].map((m) => m[1]));
    assert.ok(used.size > 15);
    for (const name of used) assert.match(icons, new RegExp(`\\.${name} \\{ --fa-w: [\\d.]+em; --fa-i: url\\("data:image/svg\\+xml,`), `${name} is missing from icons.css`);
});

test('the about photo is served as WebP with the JPEG as fallback', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.match(html, /<picture>\s*<source srcset="assets\/jai-rajput-about\.webp" type="image\/webp">\s*<img src="assets\/jai-rajput-about\.jpg"/);
    assert.ok(fs.statSync(path.join(ROOT, 'assets/jai-rajput-about.webp')).size < fs.statSync(path.join(ROOT, 'assets/jai-rajput-about.jpg')).size);
});

test('Jai-bylined articles and service pages show who is behind the advice', () => {
    const pages = blogArticles().map((slug) => `blog/${slug}.html`)
        .filter((file) => /<p class="blog-meta">By Jai Rajput\s*·/.test(fs.readFileSync(path.join(ROOT, file), 'utf8')))
        .concat(['services/resume-review.html', 'services/mock-interview.html']);
    assert.ok(pages.length >= 10);
    for (const file of pages) {
        const box = fs.readFileSync(path.join(ROOT, file), 'utf8').match(/<aside class="author-box"[\s\S]*?<\/aside>/)?.[0];
        assert.ok(box, `${file} should have an author box`);
        assert.match(box, /<a href="\/#about-me">Jai Rajput<\/a>/, file);
        assert.match(box, /Senior Software Engineer at Adobe/, file);
        assert.match(box, /href="https:\/\/www\.linkedin\.com\/in\/jaikumar1240"/, file);
        for (const asset of box.matchAll(/(?:src|srcset)="\/(assets\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(ROOT, asset[1])), asset[1]);
    }
});

test('the online coaching business is not marked up as a local business without a street address', () => {
    const business = jsonLd('index.html').find((item) => item['@id'] === `${ORIGIN}/#business`);
    assert.equal(business?.['@type'], 'Organization');
    assert.equal(business.address, undefined, 'do not publish an address that has not been confirmed');
    assert.equal(business.areaServed, 'IN');
});

test('pages load minified copies of the site stylesheets and scripts', () => {
    const assets = [['styles.css', 'styles.min.css'], ['theme.css', 'theme.min.css'], ['script.js', 'script.min.js'], ['motion.js', 'motion.min.js'], ['blog/blog.css', 'blog/blog.min.css']];
    for (const [source, minified] of assets) {
        const src = fs.readFileSync(path.join(ROOT, source), 'utf8');
        const min = fs.readFileSync(path.join(ROOT, minified), 'utf8');
        assert.ok(min.length < src.length * 0.85, `${minified} should be at least 15% smaller than ${source}`);
        assert.ok(min.split('\n').length < 20, `${minified} should not keep line-by-line formatting`);
    }
    const pages = ['index.html', '404.html', ...publicPages().filter((page) => page !== 'index.html'), 'services/resume-review.html', 'services/mock-interview.html'];
    for (const page of new Set(pages)) {
        const html = fs.readFileSync(path.join(ROOT, page), 'utf8');
        assert.doesNotMatch(html, /(?:styles|theme|blog)\.css\?v=|(?:script|motion)\.js\?v=/, `${page} should not load an unminified copy`);
    }
    const home = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.match(home, /href="styles\.min\.css\?v=\d+"/);
    assert.match(home, /href="theme\.min\.css\?v=\d+"/);
    assert.match(home, /src="script\.min\.js\?v=\d+"/);
    assert.match(home, /src="motion\.min\.js\?v=\d+" defer/);
});
