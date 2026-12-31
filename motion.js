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

    const clamp01 = (n) => Math.round(Math.min(1, Math.max(0, n)) * 1000) / 1000;

    function stackCover(top, nextTop, height) {
        if (!(height > 0)) return 0;
        return clamp01((top + height - nextTop) / height);
    }

    function storyGlow(top, height, vh) {
        return clamp01((vh * 0.85 - top) / (height + vh * 0.4));
    }

    function fanSpread(top, height, vh) {
        const p = (vh - top) / (vh * 0.4 + height / 2);
        return Math.round(Math.min(1, Math.max(0, p)) * 1000) / 1000;
    }

    function armPathChooser(win, section) {
        const rows = Array.from(section.querySelectorAll('.path-option'));
        const nav = win.document.querySelector && win.document.querySelector('.navbar');
        if (nav && section.style) section.style.setProperty('--stack-top', `${Math.round(nav.getBoundingClientRect().bottom + 12)}px`);
        let ticking = false;
        const update = () => {
            ticking = false;
            const boxes = rows.map((row) => row.getBoundingClientRect());
            rows.forEach((row, i) => {
                const next = boxes[i + 1];
                const cover = next ? stackCover(boxes[i].top, next.top, boxes[i].height) : 0;
                row.style.setProperty('--cover', String(cover));
            });
        };
        update();
        win.addEventListener('scroll', () => {
            if (!ticking) { ticking = true; win.requestAnimationFrame(update); }
        }, { passive: true });
        win.addEventListener('resize', update);

        const io = new win.IntersectionObserver((entries) => {
            entries.forEach((entry) => entry.target.classList.toggle('is-live', entry.isIntersecting));
        }, { threshold: 0.2 });
        rows.forEach((row) => io.observe(row));
    }

    function armFans(win, fans) {
        let ticking = false;
        const update = () => {
            ticking = false;
            fans.forEach((fan) => {
                const r = fan.getBoundingClientRect();
                fan.style.setProperty('--spread', String(fanSpread(r.top, r.height, win.innerHeight)));
            });
        };
        fans.forEach((fan) => fan.classList.add('is-scrubbed'));
        update();
        win.addEventListener('scroll', () => {
            if (!ticking) { ticking = true; win.requestAnimationFrame(update); }
        }, { passive: true });
        win.addEventListener('resize', update);
    }

    function armReelRow(win, row) {
        row.classList.add('is-armed');
        const io = new win.IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                row.classList.add('is-nudging');
                io.disconnect();
            });
        }, { threshold: 0.5 });
        io.observe(row);
        if (!row.addEventListener) return;
        const cards = Array.from(row.querySelectorAll('li'));
        let ticking = false;
        const focusCentre = () => {
            ticking = false;
            const box = row.getBoundingClientRect();
            const mid = box.left + box.width / 2;
            let best = null;
            let bestDist = Infinity;
            cards.forEach((card) => {
                const r = card.getBoundingClientRect();
                const d = Math.abs(r.left + r.width / 2 - mid);
                if (d < bestDist) { bestDist = d; best = card; }
            });
            cards.forEach((card) => card.classList.toggle('is-active', card === best));
        };
        row.addEventListener('scroll', () => {
            row.classList.remove('is-nudging');
            if (!ticking) { ticking = true; win.requestAnimationFrame(focusCentre); }
        }, { passive: true });
        focusCentre();
    }

    function splitWords(win, el) {
        const doc = win.document;
        let i = 0;
        const walk = (node) => {
            Array.from(node.childNodes).forEach((child) => {
                if (child.nodeType === 3) {
                    const frag = doc.createDocumentFragment();
                    child.textContent.split(/(\s+)/).forEach((part) => {
                        if (!part) return;
                        if (/^\s+$/.test(part)) { frag.appendChild(doc.createTextNode(part)); return; }
                        const word = doc.createElement('span');
                        word.className = 'w';
                        word.style.setProperty('--wi', String(i++));
                        word.textContent = part;
                        frag.appendChild(word);
                    });
                    child.replaceWith(frag);
                } else if (child.nodeType === 1) {
                    walk(child);
                }
            });
        };
        walk(el);
        el.classList.add('is-split');
    }

    /** Arms an entrance: .is-armed holds the start pose and `shown` is added when the element scrolls in. */
    function once(win, el, shown, threshold) {
        el.classList.add('is-armed');
        const io = new win.IntersectionObserver((entries) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            el.classList.add(shown);
            io.disconnect();
        }, { threshold });
        io.observe(el);
    }

    /** Plans deck: picker buttons built from the rendered cards, plus how far each card sits from the centre. */
    function armDeck(win, grid, picker, calm = false) {
        const behavior = calm ? 'auto' : 'smooth';
        let cards = [];
        let buttons = [];
        let ticking = false;
        const update = () => {
            ticking = false;
            const box = grid.getBoundingClientRect();
            const centre = box.left + box.width / 2;
            const offs = cards.map((card) => {
                const r = card.getBoundingClientRect();
                return (r.left + r.width / 2 - centre) / (r.width || 1);
            });
            const best = offs.reduce((near, off, i) => (Math.abs(off) < Math.abs(offs[near]) ? i : near), 0);
            cards.forEach((card, i) => card.style.setProperty('--off', String(Math.round(Math.min(1, Math.max(-1, offs[i])) * 100) / 100)));
            buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === best)));
            const active = buttons[best];
            if (active && picker.scrollTo) picker.scrollTo({ left: active.offsetLeft - picker.clientWidth / 2 + active.offsetWidth / 2, behavior });
        };
        const build = () => {
            cards = Array.from(grid.children);
            buttons = cards.map((card, i) => {
                const button = win.document.createElement('button');
                button.setAttribute('type', 'button');
                button.textContent = card.querySelector('h3').textContent;
                button.addEventListener('click', () => {
                    grid.scrollTo({ left: Math.max(0, card.offsetLeft - (grid.clientWidth - card.offsetWidth) / 2), behavior });
                });
                card.style.setProperty('--i', String(i));
                return button;
            });
            picker.replaceChildren(...buttons);
            picker.hidden = cards.length < 2;
            update();
        };
        new win.MutationObserver(build).observe(grid, { childList: true });
        const queue = () => { if (!ticking) { ticking = true; win.requestAnimationFrame(update); } };
        grid.addEventListener('scroll', queue, { passive: true });
        win.addEventListener('resize', queue);
    }

    function armHeadlines(win, titles) {
        const io = new win.IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                entry.target.classList.add('words-in');
                io.unobserve(entry.target);
            });
        }, { threshold: 0.35 });
        titles.forEach((title) => { splitWords(win, title); io.observe(title); });
    }

    function armAbout(win, story, stage) {
        if (story) splitWords(win, story);
        const words = story ? story.querySelectorAll('.w').length : 0;
        let ticking = false;
        const update = () => {
            ticking = false;
            const vh = win.innerHeight;
            if (story) {
                const r = story.getBoundingClientRect();
                story.style.setProperty('--lit', String(Math.round(storyGlow(r.top, r.height, vh) * words * 10) / 10));
            }
            if (stage) {
                const r = stage.getBoundingClientRect();
                stage.style.setProperty('--ab', String(storyGlow(r.top, r.height, vh)));
            }
        };
        update();
        win.addEventListener('scroll', () => {
            if (!ticking) { ticking = true; win.requestAnimationFrame(update); }
        }, { passive: true });
        win.addEventListener('resize', update);
    }

    function init(win) {
        if (!win || !win.document || !win.matchMedia) return false;
        const reduce = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
        const doc = win.document;
        initContentPage(win, !reduce);
        const plans = doc.querySelector('#plansGrid');
        const picker = doc.querySelector('#planPicker');
        if (plans && picker && win.MutationObserver) armDeck(win, plans, picker, reduce);
        if (reduce) return false;
        if (plans && win.IntersectionObserver) once(win, plans, 'is-dealt', 0.1);
        const faq = doc.querySelector('.faq-list');
        if (faq && win.IntersectionObserver) once(win, faq, 'is-dealt', 0.2);
        const postcard = doc.querySelector('.postcard');
        if (postcard && win.IntersectionObserver) once(win, postcard, 'is-dealt', 0.15);

        const problems = doc.querySelector('#problems');
        if (problems && win.IntersectionObserver) armPathChooser(win, problems);

        const story = doc.querySelector('.my-story__text');
        const aboutStage = doc.querySelector('.about-stage');
        if (story || aboutStage) armAbout(win, story, aboutStage);

        const fans = Array.from(doc.querySelectorAll('.fan'));
        if (fans.length) armFans(win, fans);

        const reelRow = doc.querySelector('.reel-row');
        if (reelRow && win.IntersectionObserver) armReelRow(win, reelRow);

        if (win.IntersectionObserver && doc.querySelector('.hero')) {
            armHeadlines(win, Array.from(doc.querySelectorAll('.section-title')));
        }

        return true;
    }

    return { armDeck, PALETTE, mosaicTiles, belowFold, headingIds, fanSpread, stackCover, storyGlow, init };
});
