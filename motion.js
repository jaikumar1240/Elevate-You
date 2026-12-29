(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        root.DYCMotion = api;
        api.init(root);
    }
})(typeof window !== 'undefined' ? window : this, function () {
    'use strict';

    const PALETTE = ['#c6e83c', '#f2683c', '#94ab8f', '#a7c8de', '#f2a35e'];
    const SHAPES = ['square', 'circle', 'quarter', 'quarter-flip', 'triangle', 'diamond', 'arch'];

    function random(seed) {
        let state = seed % 2147483647 || 1;
        return () => (state = (state * 16807) % 2147483647) / 2147483647;
    }

    function mosaicTiles({ cols, rows, seed = 11 }) {
        const rnd = random(seed);
        const tiles = [];
        for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
                if (rnd() < 0.3) continue;
                const angle = rnd() * Math.PI * 2;
                tiles.push({
                    col,
                    row,
                    shape: SHAPES[Math.floor(rnd() * SHAPES.length)],
                    color: PALETTE[Math.floor(rnd() * PALETTE.length)],
                    dx: Math.cos(angle) * (0.5 + rnd()),
                    dy: Math.sin(angle) * (0.4 + rnd() * 0.8) - 0.3,
                    rot: Math.round((rnd() - 0.5) * 240)
                });
            }
        }
        return tiles;
    }

    function shapeStyle(shape) {
        switch (shape) {
            case 'circle': return 'border-radius:50%;';
            case 'quarter': return 'border-radius:0 100% 0 0;';
            case 'quarter-flip': return 'border-radius:0 0 0 100%;';
            case 'triangle': return 'clip-path:polygon(0 100%,100% 0,100% 100%);';
            case 'diamond': return 'clip-path:polygon(50% 8%,92% 50%,50% 92%,8% 50%);';
            case 'arch': return 'border-radius:50% 50% 0 0;';
            default: return 'border-radius:4px;';
        }
    }

    function buildMosaic(win, hero) {
        const doc = win.document;
        const size = Math.round(Math.max(34, Math.min(win.innerWidth * 0.058, 64)));
        const cols = Math.ceil(win.innerWidth / size);
        const rows = 2;
        const layer = doc.createElement('div');
        layer.classList.add('hero-mosaic');
        layer.setAttribute('aria-hidden', 'true');
        const tiles = mosaicTiles({ cols, rows, seed: 11 }).map(tile => {
            const el = doc.createElement('span');
            el.style.cssText = `--s:${size}px;left:${tile.col * size}px;bottom:${(rows - 1 - tile.row) * size}px;background:${tile.color};${shapeStyle(tile.shape)}`;
            layer.appendChild(el);
            return { el, tile };
        });
        hero.classList.add('has-mosaic');
        hero.style.setProperty('--tile', `${size}px`);
        hero.prepend(layer);

        let queued = false;
        const update = () => {
            queued = false;
            const rect = hero.getBoundingClientRect();
            const progress = Math.min(1, Math.max(0, -rect.top / (rect.height || 1)));
            const reach = size * 4 * progress;
            tiles.forEach(({ el, tile }) => {
                el.style.transform = `translate(${tile.dx * reach}px, ${tile.dy * reach}px) rotate(${tile.rot * progress}deg)`;
            });
        };
        win.addEventListener('scroll', () => {
            if (!queued) { queued = true; win.requestAnimationFrame(update); }
        }, { passive: true });
    }

    /** Small shape mosaics beside content-page titles. CSS sizes the box, so filling it never moves the page. */
    function fillArt(win, el, animate) {
        const cols = Number(el.dataset.cols) || 4;
        const rows = Number(el.dataset.rows) || 1;
        const seed = Number(el.dataset.seed) || [...win.location.pathname].reduce((sum, char) => sum * 31 % 99991 + char.charCodeAt(0), 7);
        const tiles = mosaicTiles({ cols, rows, seed }).map((tile, i) => {
            const cell = win.document.createElement('span');
            cell.style.cssText = `left:calc(var(--s)*${tile.col});bottom:calc(var(--s)*${rows - 1 - tile.row});background:${tile.color};--i:${i};${shapeStyle(tile.shape)}`;
            el.appendChild(cell);
            return { cell, tile };
        });
        if (!animate) return;
        let queued = false;
        const update = () => {
            queued = false;
            const progress = Math.min(1, Math.max(0, win.scrollY / 700));
            const reach = 90 * progress;
            tiles.forEach(({ cell, tile }) => {
                cell.style.transform = `translate(${tile.dx * reach}px, ${tile.dy * reach}px) rotate(${tile.rot * progress}deg)`;
            });
        };
        win.addEventListener('scroll', () => {
            if (!queued) { queued = true; win.requestAnimationFrame(update); }
        }, { passive: true });
    }

    function belowFold(elements, viewportHeight) {
        return [...elements].filter((el) => el.getBoundingClientRect().top >= viewportHeight);
    }

    /** Fades in content further down the page. Anything already on screen is left alone. */
    function revealOnScroll(win, elements) {
        const io = new win.IntersectionObserver((entries) => {
            entries.forEach(({ isIntersecting, target }) => {
                if (!isIntersecting) return;
                io.unobserve(target);
                target.classList.add('in');
                // Hand the element back to its own hover transitions once it has settled.
                win.setTimeout(() => {
                    target.classList.remove('reveal', 'in');
                    target.style.transitionDelay = '';
                }, 1100);
            });
        }, { rootMargin: '0px 0px -6% 0px' });
        belowFold(elements, win.innerHeight).forEach((el) => {
            const order = [...el.parentNode.children].indexOf(el) % 4;
            el.classList.add('reveal');
            el.style.transitionDelay = `${order * 70}ms`;
            io.observe(el);
        });
    }

    function headingIds(headings) {
        const used = new Set(headings.map((heading) => heading.id).filter(Boolean));
        return headings.map(({ text, id }) => {
            if (id) return id;
            const base = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
            let next = base;
            for (let n = 2; used.has(next); n++) next = `${base}-${n}`;
            used.add(next);
            return next;
        });
    }

    /** Reading progress for guides, plus an "On this page" list that CSS shows only where the margin has room. */
    function addReadingAids(win, card) {
        const doc = win.document;
        const bar = doc.createElement('div');
        bar.className = 'scroll-progress';
        bar.setAttribute('aria-hidden', 'true');
        doc.body.prepend(bar);

        const headings = [...card.querySelectorAll(':scope > h2')];
        const ids = headingIds(headings.map((h) => ({ text: h.textContent, id: h.id })));
        const links = headings.length < 3 ? [] : headings.map((heading, i) => {
            heading.id = ids[i];
            const link = doc.createElement('a');
            link.href = `#${ids[i]}`;
            link.textContent = heading.textContent;
            return link;
        });
        if (links.length) {
            const nav = doc.createElement('nav');
            nav.className = 'page-toc no-print';
            nav.setAttribute('aria-label', 'On this page');
            const inner = doc.createElement('div');
            const label = doc.createElement('p');
            label.textContent = 'On this page';
            inner.append(label, ...links);
            nav.append(inner);
            card.append(nav);
        }

        let queued = false;
        const update = () => {
            queued = false;
            const rect = card.getBoundingClientRect();
            const distance = rect.height - win.innerHeight * 0.6;
            bar.style.width = `${Math.min(1, Math.max(0, -rect.top / Math.max(1, distance))) * 100}%`;
            let current = -1;
            headings.forEach((heading, i) => { if (heading.getBoundingClientRect().top < 160) current = i; });
            links.forEach((link, i) => {
                if (i === current) link.setAttribute('aria-current', 'location');
                else link.removeAttribute('aria-current');
            });
        };
        win.addEventListener('scroll', () => {
            if (!queued) { queued = true; win.requestAnimationFrame(update); }
        }, { passive: true });
        update();
    }

    function initContentPage(win, animate) {
        const doc = win.document;
        if (!doc.querySelector('.blog-wrap')) return;
        doc.querySelectorAll('.page-art').forEach((el) => fillArt(win, el, animate));
        const guide = doc.querySelector('.article-card[data-guide]');
        if (guide) addReadingAids(win, guide);
        if (animate && win.IntersectionObserver) {
            revealOnScroll(win, doc.querySelectorAll('.blog-card, .hub-group__head, .article-card > blockquote, .blog-cta, .author-box, .blog-related li'));
        }
    }

    function armProblemChips(win, section) {
        const chips = section.querySelectorAll('.problem-chips li');
        chips.forEach((chip, i) => {
            chip.style.setProperty('--dy', `${30 + (i % 3) * 18}px`);
            chip.style.setProperty('--rot', `${(i % 2 ? 1 : -1) * (4 + (i % 4) * 3)}deg`);
            chip.style.transitionDelay = `${i * 70}ms`;
        });
        section.classList.add('is-waiting');
        const io = new win.IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                section.classList.remove('is-waiting');
                io.disconnect();
            });
        }, { threshold: 0.25 });
        io.observe(section);
    }

    function init(win) {
        if (!win || !win.document || !win.matchMedia) return false;
        const reduce = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
        initContentPage(win, !reduce);
        if (reduce) return false;
        const doc = win.document;

        const hero = doc.querySelector('.hero');
        if (hero) buildMosaic(win, hero);

        const problems = doc.querySelector('#problems');
        if (problems && win.IntersectionObserver) armProblemChips(win, problems);

        const steps = doc.querySelector('.steps-grid');
        if (steps && win.matchMedia('(min-width: 960px)').matches) steps.classList.add('is-stacking');

        return true;
    }

    return { PALETTE, mosaicTiles, belowFold, headingIds, init };
});
