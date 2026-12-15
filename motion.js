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
        if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
        const doc = win.document;

        const hero = doc.querySelector('.hero');
        if (hero) buildMosaic(win, hero);

        const problems = doc.querySelector('#problems');
        if (problems && win.IntersectionObserver) armProblemChips(win, problems);

        const steps = doc.querySelector('.steps-grid');
        if (steps && win.matchMedia('(min-width: 960px)').matches) steps.classList.add('is-stacking');

        return true;
    }

    return { PALETTE, mosaicTiles, init };
});
