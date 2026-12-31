/**
 * DebugYourCareer — the scroll story.
 *
 * One canvas world, drawn in code: a student walks home on a dark road and books
 * a call on his phone. His window lights up and opens into a video call with Jai.
 * The lamps come on, the sun rises and he walks out to the office.
 * The hero maps scroll to progress; the footer reuses the same world at night.
 */
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.DYCScene = api;
    if (typeof window !== 'undefined' && window.document) api.init(window);
})(typeof window !== 'undefined' ? window : this, function () {
    'use strict';

    // home: where he stops outside his building. His front door is `entry` further on.
    const WORLD = { home: 1180, entry: 63, door: 2760, lampGap: 250 };

    const clamp = (n, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n));
    const span = (p, from, to) => clamp((p - from) / (to - from));
    const smooth = (t) => t * t * (3 - 2 * t);
    const pulse = (p, a, b, c, d) => Math.min(span(p, a, b), 1 - span(p, c, d));

    /** Everything the picture needs to know at scroll progress p (0 to 1). */
    function storyState(progress) {
        const p = clamp(progress);
        const toHome = smooth(span(p, 0.05, 0.32));
        const toDoor = smooth(span(p, 0.45, 0.49));
        const toWork = smooth(span(p, 0.73, 0.94));
        return {
            x: toHome * WORLD.home + toDoor * WORLD.entry + toWork * (WORLD.door - WORLD.home - WORLD.entry),
            beat: p < 0.12 ? 0 : p < 0.38 ? 1 : p < 0.62 ? 2 : p < 0.88 ? 3 : 4,
            sky: span(p, 0.1, 0.36) + smooth(span(p, 0.64, 0.82)) + smooth(span(p, 0.8, 0.97)),
            lamps: span(p, 0.7, 0.86),
            mood: smooth(span(p, 0.62, 0.68)),
            phone: pulse(p, 0.34, 0.37, 0.44, 0.46),
            booked: smooth(span(p, 0.37, 0.4)),
            indoors: pulse(p, 0.47, 0.49, 0.72, 0.74),
            homeLight: pulse(p, 0.48, 0.5, 0.74, 0.78),
            call: smooth(pulse(p, 0.5, 0.55, 0.68, 0.72)),
            talk: span(p, 0.55, 0.57),
            clock: span(p, 0.5, 0.72),
            dressed: p >= 0.71 ? 1 : 0,
            offer: smooth(span(p, 0.94, 0.99))
        };
    }

    /** The footer: his street at night, lamps switching on as he walks home to a lit window. */
    function endState(progress) {
        const p = clamp(progress);
        return {
            x: WORLD.home - 420 * (1 - smooth(p)), beat: 0, sky: 0.9, lamps: span(p, 0, 0.75), trail: span(p, 0.2, 0.85),
            mood: 0.75, phone: 0, booked: 0, indoors: 0, homeLight: 1, call: 0, talk: 0, clock: 0, dressed: 0, offer: 0
        };
    }

    const LEG = 37;

    /** Side-view skeleton. Angles are radians, positive is forward; y is 0 at the road and negative upwards. */
    function walkPose(phase, amp, mood) {
        const leg = (ph, rest) => {
            const hip = amp * 0.52 * Math.sin(ph) + (1 - amp) * rest;
            const bend = amp * 0.95 * Math.pow(Math.max(0, Math.cos(ph)), 1.2) + 0.04;
            const knee = { x: Math.sin(hip) * LEG, y: Math.cos(hip) * LEG };
            const foot = { x: knee.x + Math.sin(hip - bend) * LEG, y: knee.y + Math.cos(hip - bend) * LEG };
            return { hip, bend, knee, foot };
        };
        const near = leg(phase, 0.05);
        const far = leg(phase + Math.PI, -0.05);
        const hipY = -Math.max(near.foot.y, far.foot.y);
        [near, far].forEach((l) => { l.knee.y += hipY; l.foot.y += hipY; });
        return {
            hip: { x: 0, y: hipY }, near, far,
            nearArm: -amp * 0.5 * Math.sin(phase),
            farArm: amp * 0.5 * Math.sin(phase),
            lean: 0.2 * (1 - mood) + 0.02 + amp * 0.04
        };
    }

    // ------------------------------------------------------------------ colour
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mixRgb = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
    const css = (c, alpha = 1) => `rgba(${c.map((v) => Math.round(v)).join(',')},${alpha})`;
    const ramp = (stops) => {
        const rgb = stops.map(hex);
        return (sky) => {
            const i = Math.min(stops.length - 2, Math.floor(sky));
            return mixRgb(rgb[i], rgb[i + 1], sky - i);
        };
    };
    const level = (stops) => (sky) => {
        const i = Math.min(stops.length - 2, Math.floor(sky));
        return stops[i] + (stops[i + 1] - stops[i]) * (sky - i);
    };

    // Stops: dusk, deep night, first light, morning
    const SKY = {
        top: ramp(['#151a3c', '#080b1f', '#27336f', '#2f78c4']),
        mid: ramp(['#43386f', '#141a40', '#8d5b93', '#86bfe6']),
        low: ramp(['#c06a5c', '#2b2e5e', '#ff9a6b', '#ffe6bf']),
        verge: ramp(['#1d1b36', '#0d1024', '#3b2f4d', '#7f9a55']),
        road: ramp(['#211f38', '#0f1226', '#42374f', '#8b8a92']),
        deep: ramp(['#0e0f22', '#060816', '#1e1a30', '#4b4f5c']),
        shade: level([0.46, 0.66, 0.36, 0.02])
    };
    const NIGHT = hex('#11142f');
    const INK = '#131312';
    const LIME = '#c6e83c';

    function rng(seed) {
        let n = seed;
        return () => { n = (n * 16807) % 2147483647; return (n - 1) / 2147483646; };
    }

    // ------------------------------------------------------------------ painter
    function createPainter(win, canvas) {
        const g = canvas.getContext('2d');
        if (!g) return null;
        const doc = win.document;
        let W = 0, H = 0, S = 1, ground = 0, anchor = 0, dpr = 1, wide = false;
        let far = null, mid = null, stars = [], glow = null;
        let room = 0; // everything above this line belongs to the headline

        const sheet = (w, h, draw) => {
            const c = doc.createElement('canvas');
            c.width = Math.max(1, Math.round(w * dpr));
            c.height = Math.max(1, Math.round(h * dpr));
            const k = c.getContext('2d');
            k.scale(dpr, dpr);
            draw(k, w, h);
            return { c, w, h };
        };
        const box = (k, x, y, w, h, r) => {
            const q = Math.min(r, w / 2, h / 2);
            k.beginPath();
            k.moveTo(x + q, y);
            k.arcTo(x + w, y, x + w, y + h, q);
            k.arcTo(x + w, y + h, x, y + h, q);
            k.arcTo(x, y + h, x, y, q);
            k.arcTo(x, y, x + w, y, q);
            k.closePath();
        };

        function skyline(k, w, h, day) {
            const r = rng(41);
            for (let row = 0; row < 2; row++) {
                let x = -10;
                while (x < w) {
                    const bw = (row ? 30 : 40) + r() * 46;
                    const bh = h * ((row ? 0.24 : 0.42) + r() * (row ? 0.3 : 0.5));
                    k.fillStyle = day ? (row ? '#8db0cd' : '#a9c7dd') : (row ? '#1b2047' : '#242a58');
                    k.fillRect(x, h - bh, bw, bh);
                    if (r() > 0.6) k.fillRect(x + bw * 0.42, h - bh - 14, 3, 14);
                    for (let wy = h - bh + 9; wy < h - 8; wy += 11) {
                        for (let wx = x + 6; wx < x + bw - 7; wx += 9) {
                            const lit = r();
                            if (day) { k.fillStyle = 'rgba(255,255,255,0.28)'; k.fillRect(wx, wy, 4, 5); } else if (lit > 0.62) {
                                k.fillStyle = lit > 0.9 ? 'rgba(255,214,130,0.95)' : 'rgba(255,196,110,0.4)';
                                k.fillRect(wx, wy, 4, 5);
                            }
                        }
                    }
                    x += bw + 2 + r() * 12;
                }
            }
        }

        function town(k, w, h, day) {
            const r = rng(97);
            const walls = day ? ['#e8b48f', '#d9c7a1', '#b9cbb4', '#c98f7d', '#9fb7c7'] : ['#1a1836', '#1d1b3c', '#17183a', '#211c3c', '#181c3e'];
            let x = -20;
            while (x < w) {
                if (r() > 0.68) {
                    const th = h * (0.42 + r() * 0.3);
                    k.fillStyle = day ? '#6b5340' : '#12122a';
                    k.fillRect(x + 16, h - th * 0.55, 5, th * 0.55);
                    k.fillStyle = day ? '#5f8a4c' : '#141a35';
                    [[18, 0.72, 22], [4, 0.58, 17], [33, 0.6, 18], [18, 0.95, 15]].forEach(([dx, dy, rad]) => {
                        k.beginPath(); k.arc(x + dx, h - th * dy, rad, 0, 7); k.fill();
                    });
                    x += 46 + r() * 14;
                    continue;
                }
                const bw = 62 + r() * 70;
                const bh = h * (0.36 + r() * 0.42);
                k.fillStyle = walls[Math.floor(r() * walls.length)];
                k.fillRect(x, h - bh, bw, bh);
                k.fillStyle = day ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.04)';
                k.fillRect(x, h - bh, bw, 5);
                // rooftop water tank
                k.fillStyle = day ? '#3f4650' : '#0f1028';
                if (r() > 0.4) { k.fillRect(x + 12, h - bh - 6, 2, 6); k.fillRect(x + 28, h - bh - 6, 2, 6); box(k, x + 8, h - bh - 22, 26, 17, 4); k.fill(); }
                for (let wy = h - bh + 16; wy < h - 22; wy += 26) {
                    for (let wx = x + 10; wx < x + bw - 16; wx += 24) {
                        const lit = r();
                        k.fillStyle = day ? 'rgba(40,60,80,0.45)' : lit > 0.72 ? 'rgba(255,190,104,0.75)' : 'rgba(0,0,0,0.28)';
                        k.fillRect(wx, wy, 11, 14);
                    }
                }
                x += bw + 3 + r() * 8;
            }
        }

        function resize(options) {
            const w = canvas.clientWidth;
            const h = canvas.clientHeight;
            if (!w || !h) return false;
            W = w; H = h;
            wide = W >= 900;
            dpr = Math.min(win.devicePixelRatio || 1, wide ? 1.75 : 2);
            canvas.width = Math.round(W * dpr);
            canvas.height = Math.round(H * dpr);
            S = clamp(H / (wide ? 770 : 820), 0.66, 1.45);
            ground = options && options.ground ? options.ground : H * 0.76;
            S = Math.min(S, Math.max(0.6, (ground - (options && options.headroom || 0)) / 190));
            anchor = (options && options.anchor) || (wide ? 0.55 : 0.34);
            const run = WORLD.door * S;
            const farH = Math.min(ground * 0.34, 250 * S);
            const midH = 170 * S;
            const farW = W + run * 0.07 + 40;
            const midW = W + run * 0.32 + 60;
            far = [0, 1].map((day) => sheet(farW, farH, (k, a, b) => skyline(k, a, b, day)));
            mid = [0, 1].map((day) => sheet(midW, midH, (k, a, b) => town(k, a, b, day)));
            glow = sheet(128, 128, (k) => {
                const grad = k.createRadialGradient(64, 64, 0, 64, 64, 64);
                grad.addColorStop(0, 'rgba(255,214,140,0.95)');
                grad.addColorStop(0.18, 'rgba(255,196,110,0.5)');
                grad.addColorStop(0.5, 'rgba(255,170,90,0.14)');
                grad.addColorStop(1, 'rgba(255,170,90,0)');
                k.fillStyle = grad;
                k.fillRect(0, 0, 128, 128);
            });
            const r = rng(7);
            stars = Array.from({ length: wide ? 130 : 70 }, () => ({ x: r() * W, y: r() * ground * 0.72, r: 0.5 + r() * 1.1, p: r() * 6 }));
            return true;
        }

        const halo = (x, y, radius, alpha) => {
            if (alpha <= 0.01) return;
            g.save();
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = Math.min(1, alpha);
            g.drawImage(glow.c, x - radius, y - radius, radius * 2, radius * 2);
            g.restore();
        };
        const limb = (pts, width, colour) => {
            g.strokeStyle = colour;
            g.lineWidth = width;
            g.lineCap = 'round';
            g.lineJoin = 'round';
            g.beginPath();
            pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
            g.stroke();
        };
        const words = (text, x, y, size, colour, weight = 700, align = 'center') => {
            g.fillStyle = colour;
            g.font = `${weight} ${size}px "Inter Tight", Inter, system-ui, sans-serif`;
            g.textAlign = align;
            g.textBaseline = 'middle';
            g.fillText(text, x, y);
        };

        function backdrop(st, time) {
            const { sky } = st;
            const grad = g.createLinearGradient(0, 0, 0, ground);
            grad.addColorStop(0, css(SKY.top(sky)));
            grad.addColorStop(0.55, css(SKY.mid(sky)));
            grad.addColorStop(1, css(SKY.low(sky)));
            g.fillStyle = grad;
            g.fillRect(0, 0, W, ground + 2);

            const night = clamp(1.9 - sky);
            if (night > 0.02) {
                g.fillStyle = '#fff';
                stars.forEach((s) => {
                    g.globalAlpha = night * (0.35 + 0.45 * Math.sin(time * 0.0012 + s.p) ** 2) * (sky < 0.5 ? 0.55 : 1);
                    g.fillRect(s.x, s.y, s.r * 1.6, s.r * 1.6);
                });
                g.globalAlpha = night * clamp(sky + 0.25);
                const mx = W * (wide ? 0.86 : 0.82), my = Math.max(ground * (wide ? 0.3 : 0.5), wide ? 0 : room + 26 * S);
                g.fillStyle = '#f4ecd6';
                g.beginPath();
                g.arc(mx, my, 15 * S, -1.366, 2.543);
                g.arc(mx - 6 * S, my - 4 * S, 14 * S, 2.046, -0.868, true);
                g.fill();
                g.globalAlpha = 1;
            }
            const rise = clamp((sky - 1.45) / 1.55);
            if (rise > 0) {
                const sx = W * (wide ? 0.4 : 0.2), sy = ground + 30 * S - rise * ground * 0.36;
                halo(sx, sy, 340 * S, rise * 1.1);
                g.fillStyle = css(mixRgb([255, 150, 90], [255, 244, 214], rise));
                g.beginPath(); g.arc(sx, sy, 30 * S, 0, 7); g.fill();
            }
            // long soft clouds
            const tint = mixRgb(SKY.low(sky), [255, 255, 255], sky > 2 ? (sky - 2) * 0.8 : 0.08);
            [[0.1, 0.44, 170], [0.62, 0.36, 210], [0.92, 0.56, 150], [0.3, 0.64, 190]].forEach(([cx, cy, len], i) => {
                const x = ((cx * W + time * 0.004 * (i + 1) - st.x * S * 0.03) % (W + 400) + W + 400) % (W + 400) - 200;
                const y = cy * ground;
                g.save();
                g.translate(x, y);
                g.scale(1, 0.13);
                const c = g.createRadialGradient(0, 0, 0, 0, 0, len * S);
                c.addColorStop(0, css(tint, 0.42));
                c.addColorStop(1, css(tint, 0));
                g.fillStyle = c;
                g.beginPath(); g.arc(0, 0, len * S, 0, 7); g.fill();
                g.restore();
            });
        }

        function strip(pair, shift, top, day) {
            g.drawImage(pair[0].c, -shift, top, pair[0].w, pair[0].h);
            if (day > 0.01) { g.globalAlpha = day; g.drawImage(pair[1].c, -shift, top, pair[1].w, pair[1].h); g.globalAlpha = 1; }
        }

        function city(st) {
            const day = smooth(clamp((st.sky - 1.5) / 1.5));
            const run = Math.max(0, st.x) * S;
            strip(far, run * 0.07, ground - far[0].h + 2, day);
            // haze between the city and the town
            const haze = g.createLinearGradient(0, ground - far[0].h, 0, ground);
            haze.addColorStop(0, css(SKY.low(st.sky), 0));
            haze.addColorStop(1, css(SKY.low(st.sky), 0.5));
            g.fillStyle = haze;
            g.fillRect(0, ground - far[0].h, W, far[0].h);
            strip(mid, run * 0.32, ground - mid[0].h + 3, day);
        }

        function road(st, camera) {
            const { sky } = st;
            g.fillStyle = css(SKY.verge(sky));
            g.fillRect(0, ground, W, 16 * S);
            const grad = g.createLinearGradient(0, ground, 0, H);
            grad.addColorStop(0, css(SKY.road(sky)));
            grad.addColorStop(1, css(SKY.deep(sky)));
            g.fillStyle = grad;
            g.fillRect(0, ground + 16 * S, W, H - ground);
            // kerb stones, black and white like every Indian road
            const kerb = 34 * S;
            const from = -(((camera * S) % (kerb * 2)) + kerb * 2) % (kerb * 2);
            for (let x = from, i = 0; x < W + kerb; x += kerb, i++) {
                g.fillStyle = css(mixRgb(i % 2 ? [30, 30, 34] : [236, 230, 214], NIGHT, SKY.shade(sky)));
                g.fillRect(x, ground + 16 * S, kerb, 7 * S);
            }
            g.fillStyle = css(mixRgb([244, 236, 210], SKY.road(sky), 0.35), 0.75);
            const dash = 120 * S;
            const start = -((camera * S * 1.25) % dash + dash) % dash;
            for (let x = start; x < W + dash; x += dash) g.fillRect(x, ground + 78 * S, 58 * S, 5 * S);
        }

        function lampLight(index, st, time) {
            const firstLit = Math.ceil(WORLD.home / WORLD.lampGap);
            const off = clamp((st.sky - 2.55) / 0.35);
            if (index === 0) return (1 - off) * (Math.sin(time * 0.013) + Math.sin(time * 0.0071) > 1.35 ? 0.12 : 0.5) * clamp(1.3 - st.sky * 0.5);
            if (index < firstLit) return clamp((st.trail || 0) * 3 - (index - firstLit + 3));
            const count = Math.ceil(WORLD.door / WORLD.lampGap) - firstLit;
            return clamp(st.lamps * (count + 1) - (index - firstLit)) * (1 - off);
        }

        function lamps(st, sx, time) {
            const paint = tinter(st);
            const last = Math.floor((WORLD.door - 60) / WORLD.lampGap);
            for (let i = -1; i <= last; i++) {
                const wx = i * WORLD.lampGap + 48;
                if (wx > WORLD.home - 60 && wx < WORLD.home + 262) continue;
                const x = sx(wx);
                if (x < -160 * S || x > W + 160 * S) continue;
                const lit = i < 0 ? 0 : lampLight(i, st, time);
                const top = ground - 206 * S;
                limb([{ x, y: ground + 6 * S }, { x, y: top + 14 * S }], 5 * S, paint('#3a3d4d'));
                g.beginPath();
                g.moveTo(x, top + 14 * S);
                g.quadraticCurveTo(x, top - 6 * S, x + 30 * S, top - 4 * S);
                g.stroke();
                g.fillStyle = lit > 0.05 ? css(mixRgb([90, 86, 80], [255, 236, 190], lit)) : paint('#2c2e3b');
                box(g, x + 22 * S, top - 6 * S, 26 * S, 8 * S, 4 * S);
                g.fill();
                if (lit > 0.02) {
                    const lx = x + 35 * S;
                    const cone = g.createLinearGradient(0, top, 0, ground + 14 * S);
                    cone.addColorStop(0, `rgba(255,214,140,${0.36 * lit})`);
                    cone.addColorStop(1, 'rgba(255,190,110,0.02)');
                    g.save();
                    g.globalCompositeOperation = 'lighter';
                    g.fillStyle = cone;
                    g.beginPath();
                    g.moveTo(lx - 9 * S, top + 2 * S); g.lineTo(lx + 9 * S, top + 2 * S);
                    g.lineTo(lx + 82 * S, ground + 14 * S); g.lineTo(lx - 82 * S, ground + 14 * S);
                    g.fill();
                    g.restore();
                    halo(lx, top + 2 * S, 58 * S, lit);
                    reflect(lx, lit * 0.8);
                }
            }
        }

        /** A wet-road streak under a light. */
        function reflect(x, alpha) {
            if (alpha < 0.02) return;
            g.save();
            g.globalCompositeOperation = 'lighter';
            g.globalAlpha = Math.min(0.55, alpha * 0.5);
            g.drawImage(glow.c, x - 34 * S, ground + 12 * S, 68 * S, (H - ground) * 0.95);
            g.restore();
        }

        const tinter = (st, lit = 0) => {
            const k = SKY.shade(st.sky) * (1 - 0.72 * lit);
            const warm = lit * SKY.shade(st.sky) * 0.35;
            return (h, alpha = 1) => css(mixRgb(mixRgb(hex(h), NIGHT, k), [255, 190, 110], warm), alpha);
        };

        const BOARDS = [
            { x: 418, title: '0 calls', note: '40 applications sent', red: true },
            { x: 668, title: 'Position filled', note: 'Thank you for applying' },
            { x: 918, title: 'Freshers wanted', note: 'Minimum 3 years experience' }
        ];
        function boards(st, sx) {
            const paint = tinter(st, 0.42);
            BOARDS.forEach((b) => {
                const x = sx(b.x);
                if (x < -130 * S || x > W + 130 * S) return;
                const w = 150 * S, h = 62 * S, y = ground - 226 * S;
                [-0.34, 0.34].forEach((o) => limb([{ x: x + w * o, y: ground + 4 * S }, { x: x + w * o, y: y + h }], 5 * S, paint('#57483c')));
                g.fillStyle = paint('#efe6d2');
                box(g, x - w / 2, y, w, h, 7 * S); g.fill();
                g.strokeStyle = paint('#57483c'); g.lineWidth = 3 * S; g.stroke();
                words(b.title, x, y + 25 * S, 17 * S, paint(b.red ? '#c4342a' : INK), 800);
                words(b.note, x, y + 45 * S, 10 * S, paint('#5c554a'), 600);
            });
        }

        /** His building: a peach block with a lit stairwell. His room is the window above the entrance. */
        function homeBox(sx, headroom) {
            const h = Math.min(300 * S, ground - headroom - 4 * S);
            return { x0: sx(WORLD.home + 24), w: 228 * S, h, top: ground - h };
        }
        function homeWindow(sx, headroom) {
            const x0 = homeBox(sx, headroom).x0;
            return { x: x0 + 18 * S, y: ground - 148 * S, w: 38 * S, h: 40 * S };
        }

        function home(st, sx, time, headroom) {
            const u = (n) => n * S;
            const { x0, w, h, top } = homeBox(sx, headroom);
            if (x0 > W + u(40) || x0 + w < -u(40)) return;
            const paint = tinter(st, 0.3);
            const night = clamp(2.3 - st.sky);
            g.fillStyle = paint('#d39a76'); g.fillRect(x0, top, w, h + u(4));
            g.fillStyle = paint('#b27758'); g.fillRect(x0 + w - u(16), top, u(16), h + u(4));
            g.fillStyle = paint('#efe3cf'); g.fillRect(x0 - u(5), top - u(6), w + u(10), u(8));
            if (h >= u(296)) {
                g.fillStyle = paint('#3f4650');
                g.fillRect(x0 + u(156), top - u(12), u(3), u(8)); g.fillRect(x0 + u(184), top - u(12), u(3), u(8));
                box(g, x0 + u(150), top - u(34), u(42), u(24), u(5)); g.fill();
            }
            const r = rng(5);
            for (let f = 0; ground - u(160 + f * 64) >= top - 1; f++) {
                const floor = ground - u(96 + f * 64);
                g.fillStyle = paint('#efe3cf'); g.fillRect(x0, floor - u(3), w - u(16), u(5));
                for (let c = 0; c < 3; c++) {
                    const wx = x0 + u(18 + c * 70), wy = floor - u(52);
                    const mine = f === 0 && c === 0;
                    const on = mine ? st.homeLight : (r() > 0.55 ? night : 0);
                    g.fillStyle = paint('#3c2f2a'); box(g, wx - u(3), wy - u(3), u(44), u(46), u(3)); g.fill();
                    g.fillStyle = on > 0.02 ? css(mixRgb(hex(mine ? '#1d2240' : '#2a2c48'), [255, 214, 150], on)) : paint('#1d2240');
                    g.fillRect(wx, wy, u(38), u(40));
                    if (mine && on > 0.02) {
                        g.fillStyle = `rgba(150,205,255,${0.55 * on})`; g.fillRect(wx + u(10), wy + u(20), u(18), u(12));
                        halo(wx + u(19), wy + u(20), u(70), on * (0.35 + 0.5 * night));
                    }
                    g.fillStyle = paint('#3c2f2a');
                    g.fillRect(wx + u(18), wy, u(2), u(40)); g.fillRect(wx, wy + u(19), u(38), u(2));
                    if (f > 0 || c > 0) { g.fillRect(wx - u(6), wy + u(44), u(50), u(3)); for (let b = 0; b < 6; b++) g.fillRect(wx - u(4) + b * u(9), wy + u(34), u(2), u(10)); }
                }
            }
            // the entrance and its stairwell light
            const dx = x0 + u(16), dw = u(46), dh = u(80);
            const well = g.createLinearGradient(0, ground - dh, 0, ground);
            well.addColorStop(0, '#ffe7b6'); well.addColorStop(1, '#f6b768');
            g.fillStyle = paint('#3c2f2a'); g.fillRect(dx - u(4), ground - dh - u(4), dw + u(8), dh + u(4));
            g.fillStyle = well; g.fillRect(dx, ground - dh, dw, dh);
            g.fillStyle = paint('#c98f62');
            for (let s = 0; s < 4; s++) g.fillRect(dx + u(6 + s * 8), ground - u(14 + s * 12), dw - u(6 + s * 8), u(4));
            g.fillStyle = paint('#5a3a2a'); g.fillRect(dx + dw - u(14), ground - dh, u(14), dh);
            g.fillStyle = paint('#efe3cf'); g.fillRect(dx - u(10), ground - u(4), dw + u(20), u(8));
            const bulb = { x: dx + dw / 2, y: ground - dh - u(14) };
            g.fillStyle = '#ffe7b0'; g.beginPath(); g.arc(bulb.x, bulb.y, u(4), 0, 7); g.fill();
            halo(bulb.x, bulb.y, u(80), 0.9 * night);
            halo(dx + dw / 2, ground - dh / 2, u(90), 0.45 * night);
            reflect(dx + dw / 2, 0.7 * night);
        }

        /** "Booked" pops up over his phone. */
        function bookedCard(st, x) {
            const a = Math.min(st.booked, st.phone);
            if (a < 0.02) return;
            const k = Math.max(S, 0.86);
            const w = 196 * k, h = 52 * k;
            const left = clamp(x - w * 0.28, 10, W - w - 10);
            const top = Math.max(wide ? 0 : room + 8, ground - 172 * S - h);
            g.save();
            g.globalAlpha = a;
            g.translate(0, (1 - a) * 12);
            g.fillStyle = '#fffdf6';
            box(g, left, top, w, h, 15 * k); g.fill();
            const tip = clamp(x + 18 * S, left + 18 * k, left + w - 18 * k);
            g.beginPath(); g.moveTo(tip - 8 * k, top + h - 1); g.lineTo(tip + 8 * k, top + h - 1); g.lineTo(tip, top + h + 10 * k); g.fill();
            const cx = left + 26 * k, cy = top + h / 2;
            g.fillStyle = LIME; g.beginPath(); g.arc(cx, cy, 15 * k, 0, 7); g.fill();
            limb([{ x: cx - 6 * k, y: cy }, { x: cx - 1.5 * k, y: cy + 5 * k }, { x: cx + 7 * k, y: cy - 5 * k }], 3 * k, INK);
            words('Booked', left + 50 * k, cy - 9 * k, 15 * k, INK, 800, 'left');
            words('15-min video call with Jai', left + 50 * k, cy + 10 * k, 12 * k, '#5c554a', 600, 'left');
            g.restore();
        }

        /** Where the call ends up once his window has opened into it. */
        function callRect(headroom) {
            if (wide) {
                const w = Math.min(W * 0.38, 600), h = w / 1.5;
                return { x: Math.min(W * 0.56, W - w - 32), y: clamp((headroom + ground) / 2 - h / 2, headroom + 8, ground - h - 8), w, h };
            }
            const avail = ground - headroom + 8;
            const w = Math.min(W - 28, avail * 1.5), h = w / 1.5;
            return { x: (W - w) / 2, y: headroom + 6 + (avail - h) / 2, w, h };
        }

        /** His window grows into the call: his back, his laptop, Jai on screen next to the resume. */
        function callPanel(st, sx, time, headroom) {
            const e = st.call;
            if (e < 0.005) return;
            const from = homeWindow(sx, headroom), to = callRect(headroom);
            const mix = (a, b) => a + (b - a) * e;
            const x = mix(from.x, to.x), y = mix(from.y, to.y), w = mix(from.w, to.w), h = mix(from.h, to.h), r = mix(2, 18);
            g.fillStyle = `rgba(6,8,22,${0.62 * e})`;
            g.fillRect(0, 0, W, H);
            g.save();
            g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = 34 * e; g.shadowOffsetY = 14 * e;
            g.fillStyle = '#2b2546'; box(g, x, y, w, h, r); g.fill();
            g.restore();
            g.save();
            box(g, x, y, w, h, r); g.clip();
            const k = Math.max(w / 300, h / 200);
            g.translate(x + w / 2, y + h / 2); g.scale(k, k); g.translate(-150, -100);
            insideRoom(st, time, k);
            g.restore();
            if (e < 0.5) {
                g.fillStyle = `rgba(60,47,42,${1 - e * 2})`;
                g.fillRect(x + w / 2 - 1, y, 2, h); g.fillRect(x, y + h / 2 - 1, w, 2);
            }
            g.strokeStyle = `rgba(198,232,60,${0.8 * e})`; g.lineWidth = 2;
            box(g, x, y, w, h, r); g.stroke();
        }

        /** Inside his room, in a 300 x 200 box. */
        function insideRoom(st, time, k) {
            const wall = g.createLinearGradient(0, 0, 0, 200);
            wall.addColorStop(0, '#2a2348'); wall.addColorStop(1, '#40305a');
            g.fillStyle = wall; g.fillRect(0, 0, 300, 200);
            halo(36, 62, 110, 0.55);
            g.fillStyle = '#4a3a52'; g.fillRect(14, 58, 64, 4);
            ['#f2683c', '#a7c8de', LIME, '#f2a35e', '#fbfbf9', '#a7c8de'].forEach((c, i) => { g.fillStyle = c; g.fillRect(18 + i * 9, 58 - 16 - (i % 3) * 3, 7, 16 + (i % 3) * 3); });
            [[264, 22, LIME, -0.08], [282, 40, '#f2a35e', 0.1]].forEach(([nx, ny, c, a]) => { g.save(); g.translate(nx, ny); g.rotate(a); g.fillStyle = c; g.fillRect(-9, -9, 18, 18); g.restore(); });
            // desk and laptop
            g.fillStyle = '#8d5f42'; g.fillRect(0, 150, 300, 7);
            g.fillStyle = '#6b4632'; g.fillRect(0, 157, 300, 43);
            g.fillStyle = '#16161a'; box(g, 92, 38, 172, 106, 7); g.fill();
            g.fillStyle = '#1f2230'; g.fillRect(98, 44, 160, 94);
            g.fillStyle = '#b9bcc4';
            g.beginPath(); g.moveTo(86, 144); g.lineTo(270, 144); g.lineTo(282, 153); g.lineTo(74, 153); g.closePath(); g.fill();
            halo(178, 92, 120, 0.22);
            // Jai's video
            g.save();
            g.beginPath(); g.rect(102, 48, 86, 74); g.clip();
            const tile = g.createLinearGradient(0, 48, 0, 122);
            tile.addColorStop(0, '#525a70'); tile.addColorStop(1, '#30364a');
            g.fillStyle = tile; g.fillRect(102, 48, 86, 74);
            g.translate(145, 86); g.scale(1.3, 1.3);
            jai(0, 0, time, st.talk * (1 - st.mood));
            g.restore();
            g.fillStyle = 'rgba(0,0,0,0.45)'; box(g, 105, 111, 20, 9, 3); g.fill();
            words('Jai', 115, 115.6, 6.5, LIME, 700);
            // his resume, shared on screen
            g.fillStyle = '#fbfbf9'; box(g, 193, 48, 60, 74, 2); g.fill();
            g.fillStyle = '#2f4a7a'; g.fillRect(199, 54, 30, 4);
            for (let i = 0; i < 7; i++) {
                const flagged = i === 3;
                g.fillStyle = flagged ? css(mixRgb(hex('#e0523f'), hex('#8bb21c'), st.mood)) : '#c9c7bf';
                g.fillRect(199, 64 + i * 8, flagged ? 46 : 30 + ((i * 7) % 16), flagged ? 3 : 2);
            }
            const ring = st.talk * (1 - 0.5 * st.mood);
            if (ring > 0.02) {
                g.strokeStyle = `rgba(198,232,60,${ring})`; g.lineWidth = 1.6;
                g.beginPath(); g.ellipse(222, 89.5, 29, 6.5, -0.04, 0, Math.PI * 2 * ring); g.stroke();
            }
            if (st.mood > 0.5) limb([{ x: 241, y: 99 }, { x: 244, y: 102 }, { x: 250, y: 95 }], 1.8, '#8bb21c');
            // call bar
            const secs = Math.round(st.clock * 900);
            words(`${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`, 104, 130, 7, '#e4e2ef', 600, 'left');
            [[206, '#4a4e58'], [217, '#4a4e58']].forEach(([cx, c]) => { g.fillStyle = c; g.beginPath(); g.arc(cx, 130, 3.6, 0, 7); g.fill(); });
            g.fillStyle = '#e0523f'; box(g, 226, 126.4, 20, 7.2, 3.6); g.fill();
            // him, from behind, sitting up as it clicks
            const up = 5 * st.mood;
            g.fillStyle = '#9dbb25';
            g.beginPath(); g.moveTo(6, 204); g.quadraticCurveTo(10, 150 - up, 52, 146 - up); g.quadraticCurveTo(94, 150 - up, 100, 204); g.fill();
            g.fillStyle = LIME;
            g.beginPath(); g.moveTo(14, 204); g.quadraticCurveTo(18, 156 - up, 52, 152 - up); g.quadraticCurveTo(88, 156 - up, 92, 204); g.fill();
            g.fillStyle = '#a96c45'; g.fillRect(45, 130 - up, 14, 18);
            g.fillStyle = '#9dbb25'; g.beginPath(); g.ellipse(52, 150 - up, 20, 8, 0, Math.PI, 0); g.fill();
            g.fillStyle = '#17120f'; g.beginPath(); g.ellipse(53, 118 - up, 17, 19, 0.15, 0, 7); g.fill();
            g.fillStyle = '#a96c45'; g.beginPath(); g.ellipse(70, 121 - up, 3.5, 5.5, 0, 0, 7); g.fill();
            // what Jai says
            const size = Math.max(10, 10.5 / k);
            const say = (text, alpha) => {
                if (alpha < 0.02) return;
                const lines = text.split('\n');
                g.font = `600 ${size}px "Inter Tight", Inter, system-ui, sans-serif`;
                const bw = Math.max(...lines.map((l) => g.measureText(l).width)) + 18, bh = lines.length * size * 1.25 + 9;
                g.globalAlpha = alpha;
                g.fillStyle = '#fffdf6';
                box(g, 294 - bw, 4, bw, bh, 9); g.fill();
                g.beginPath(); g.moveTo(294 - bw + 14, 3 + bh); g.lineTo(294 - bw + 28, 3 + bh); g.lineTo(294 - bw + 12, 13 + bh); g.fill();
                lines.forEach((l, i) => words(l, 294 - bw / 2, 4 + 4.5 + size * 1.25 * (i + 0.5), size, INK, 600));
                g.globalAlpha = 1;
            };
            say("Found it.\nLet's fix this line.", st.talk * (1 - span(st.mood, 0.25, 0.55)));
            say('That reads right.\nNow apply again.', span(st.mood, 0.6, 0.95));
        }

        /** Jai on camera: swept black hair, beard, charcoal overshirt. */
        function jai(x, y, time, talking) {
            const skin = '#b9794f', hair = '#15120f';
            const nod = Math.sin(time * 0.0021) * 0.8;
            g.fillStyle = '#2b2e36';
            g.beginPath(); g.moveTo(x - 38, y + 44); g.quadraticCurveTo(x - 36, y + 20, x - 13, y + 17); g.lineTo(x + 13, y + 17); g.quadraticCurveTo(x + 36, y + 20, x + 38, y + 44); g.closePath(); g.fill();
            g.fillStyle = '#4a4e58'; g.beginPath(); g.moveTo(x - 9, y + 17); g.lineTo(x, y + 30); g.lineTo(x + 9, y + 17); g.fill();
            g.fillStyle = skin; g.fillRect(x - 5, y + 7, 10, 12);
            const hy = y + nod;
            [-12, 12].forEach((o) => { g.beginPath(); g.ellipse(x + o, hy + 1, 2.6, 4, 0, 0, 7); g.fill(); });
            g.beginPath(); g.ellipse(x, hy, 11.5, 14, 0, 0, 7); g.fill();
            g.fillStyle = hair;
            g.beginPath(); g.moveTo(x - 11.6, hy); g.quadraticCurveTo(x - 11, hy + 15.5, x, hy + 16.5); g.quadraticCurveTo(x + 11, hy + 15.5, x + 11.6, hy); g.lineTo(x + 9, hy + 2); g.quadraticCurveTo(x, hy + 10, x - 9, hy + 2); g.closePath(); g.fill();
            const open = talking * (0.6 + 1.6 * Math.abs(Math.sin(time * 0.017)));
            g.fillStyle = '#5a2a22'; g.beginPath(); g.ellipse(x, hy + 8.2, 3.4, 0.9 + open, 0, 0, 7); g.fill();
            g.fillStyle = hair;
            g.beginPath(); g.moveTo(x - 12, hy - 3); g.quadraticCurveTo(x - 14.5, hy - 20, x - 1, hy - 21); g.quadraticCurveTo(x + 14, hy - 21.5, x + 12.4, hy - 4); g.quadraticCurveTo(x + 9, hy - 13, x + 1, hy - 12.5); g.quadraticCurveTo(x - 7, hy - 12, x - 12, hy - 3); g.fill();
            [-4.6, 4.6].forEach((o) => {
                g.fillStyle = '#fbfbf9'; g.beginPath(); g.arc(x + o, hy - 2, 1.9, 0, 7); g.fill();
                g.fillStyle = hair; g.beginPath(); g.arc(x + o, hy - 1.8, 1.15, 0, 7); g.fill();
                g.fillRect(x + o - 2.6, hy - 6.4, 5.2, 1.3);
            });
        }

        function student(x, st, motion, time, lit) {
            const u = (n) => n * S;
            const pose = walkPose(motion.phase, motion.amp, st.mood);
            const paint = tinter(st, lit);
            const breath = Math.sin(time * 0.0022) * (1 - motion.amp) * 0.8;
            const cheer = st.offer;
            g.save();
            g.translate(x, ground + u(9));
            g.fillStyle = `rgba(5,6,18,${0.42 - st.sky * 0.06})`;
            g.beginPath(); g.ellipse(0, u(1), u(30), u(5), 0, 0, 7); g.fill();
            g.scale(motion.face * S, S);
            g.translate(0, -6);
            const suit = st.dressed > 0.5;
            const jeans = paint(suit ? '#3a3d4d' : '#2f4a7a'), jeansFar = paint(suit ? '#2c2f3c' : '#22375d');
            const hoodie = paint(suit ? '#eef2f6' : LIME), hoodieFar = paint(suit ? '#c3ccd6' : '#9dbb25');
            const skin = paint('#a96c45'), shoe = paint('#fbfbf9'), hair = paint('#17120f'), bag = paint('#e2572c'), bagDark = paint('#a83b1a');
            const drawLeg = (leg, colour, width) => {
                limb([pose.hip, leg.knee, { x: leg.foot.x, y: leg.foot.y - 2 }], width, colour);
                g.save();
                g.translate(leg.foot.x, leg.foot.y);
                g.rotate(clamp(-(leg.hip - leg.bend) * 0.8, -0.2, 0.9));
                g.fillStyle = shoe; box(g, -6, -4, 21, 9, 4); g.fill();
                g.fillStyle = paint('#c9c7bf'); g.fillRect(-6, 3.4, 20, 2);
                g.restore();
            };
            const shoulder = { x: Math.sin(pose.lean) * 46, y: pose.hip.y - Math.cos(pose.lean) * 46 + breath };
            const arm = (angle, colour, up, hold = 0) => {
                const swing = angle * (1 - up) + up * 2.2;
                const raised = swing + (0.28 - swing) * hold;
                const elbow = { x: shoulder.x + Math.sin(raised) * 21, y: shoulder.y + 5 + Math.cos(raised) * 21 };
                const fore = (raised + 0.35 + (1 - st.mood) * 0.1 + up * 0.1) * (1 - hold) + 2.25 * hold;
                const hand = { x: elbow.x + Math.sin(fore) * 20, y: elbow.y + Math.cos(fore) * 20 };
                limb([{ x: shoulder.x, y: shoulder.y + 5 }, elbow, hand], 10, colour);
                g.fillStyle = skin; g.beginPath(); g.arc(hand.x, hand.y, 5, 0, 7); g.fill();
                return hand;
            };
            const farHand = arm(pose.farArm, hoodieFar, cheer);
            if (cheer > 0.05) {
                g.save(); g.translate(farHand.x + 3, farHand.y - 14); g.rotate(0.12 + Math.sin(time * 0.006) * 0.06);
                g.fillStyle = '#fffdf6'; g.fillRect(-12, -17, 25, 32);
                g.fillStyle = '#8bb21c'; g.fillRect(-8, -12, 17, 4);
                g.fillStyle = '#c9c7bf'; [-4, 1, 6].forEach((dy) => g.fillRect(-8, dy, 14, 2));
                g.restore();
            }
            drawLeg(pose.far, jeansFar, 13);
            // backpack
            g.save();
            g.translate(pose.hip.x, pose.hip.y); g.rotate(pose.lean);
            g.fillStyle = bagDark; box(g, -27, -47, 20, 40, 8); g.fill();
            g.fillStyle = bag; box(g, -29, -45, 18, 34, 7); g.fill();
            g.fillStyle = bagDark; box(g, -29, -26, 13, 13, 4); g.fill();
            g.restore();
            drawLeg(pose.near, jeans, 14.5);
            // hoodie
            g.save();
            g.translate(pose.hip.x, pose.hip.y); g.rotate(pose.lean);
            g.fillStyle = hoodie;
            g.beginPath();
            g.moveTo(-13, 5); g.lineTo(-13.5, -34);
            g.quadraticCurveTo(-12, -50, 1, -51 + breath);
            g.quadraticCurveTo(13, -49, 13.5, -34);
            g.lineTo(13, 5); g.quadraticCurveTo(0, 9, -13, 5);
            g.fill();
            g.fillStyle = paint(suit ? '#dde3ea' : '#a8c82c'); g.fillRect(-13, 1, 26, 4);
            if (suit) limb([{ x: 3, y: -48 }, { x: 5, y: -27 }], 4, paint('#2f4a7a'));
            limb([{ x: -9, y: -46 }, { x: 2, y: -30 }, { x: -8, y: -12 }], 3.4, bagDark);
            g.restore();
            // head: looks at the road first, up at the world later
            const look = (0.42 * (1 - st.mood) - 0.06 * st.mood) * (1 - st.phone) + 0.55 * st.phone;
            g.save();
            g.translate(shoulder.x + 1, shoulder.y - 4); g.rotate(look);
            g.fillStyle = skin; g.fillRect(-5, -11, 9, 13);
            g.beginPath(); g.ellipse(1, -21, 11.5, 13, 0, 0, 7); g.fill();
            g.beginPath(); g.moveTo(11, -23); g.lineTo(16, -18); g.lineTo(11, -16.5); g.fill();
            g.fillStyle = hair;
            g.beginPath(); g.moveTo(11.5, -26); g.quadraticCurveTo(14, -37, 2, -37.5); g.quadraticCurveTo(-13, -38, -12.5, -22); g.quadraticCurveTo(-12, -13, -7, -12); g.lineTo(-4, -19); g.quadraticCurveTo(-3, -27, 4, -28); g.closePath(); g.fill();
            g.fillStyle = skin; g.beginPath(); g.arc(-2.5, -19, 2.8, 0, 7); g.fill();
            g.fillStyle = hair; g.beginPath(); g.arc(8, -21.5, 1.5, 0, 7); g.fill();
            g.strokeStyle = hair; g.lineWidth = 1.5; g.beginPath();
            g.moveTo(7, -13.2 + (1 - st.mood) * 0.8);
            g.quadraticCurveTo(9, -13.2 + st.mood * 2.6 - (1 - st.mood) * 1.4, 11.5, -14 + (1 - st.mood) * 1.2);
            g.stroke();
            if (suit) { g.fillStyle = paint('#fbfbf9'); g.beginPath(); g.moveTo(-4, -1); g.lineTo(4, -2); g.lineTo(1, 5); g.fill(); } else { g.fillStyle = paint('#a8c82c'); g.beginPath(); g.ellipse(-7, 0, 9, 6, 0.5, 0, 7); g.fill(); }
            g.restore();
            const nearHand = arm(pose.nearArm, hoodie, cheer * 0.96, st.phone);
            if (st.phone > 0.05) {
                g.save();
                g.translate(nearHand.x + 2, nearHand.y - 6); g.rotate(-0.5);
                g.fillStyle = '#1c1c1b'; box(g, -4.5, -8, 9, 16, 2); g.fill();
                g.fillStyle = '#dff3ff'; g.fillRect(-3.3, -6.6, 6.6, 12.4);
                g.restore();
                halo(nearHand.x + 4, nearHand.y - 12, 30, st.phone * 0.75);
            }
            g.restore();
        }

        function office(st, sx, time, headroom) {
            const x0 = sx(WORLD.door + 34);
            if (x0 > W + 20) return;
            const u = (n) => n * S;
            const paint = tinter(st);
            const w = u(wide ? 460 : 400);
            const h = Math.min(u(wide ? 470 : 380), ground - headroom);
            const top = ground - h;
            const glass = g.createLinearGradient(x0, top, x0 + w, ground);
            glass.addColorStop(0, paint('#8fc0df')); glass.addColorStop(0.5, paint('#cfe8f4')); glass.addColorStop(1, paint('#7fb0d2'));
            g.fillStyle = glass; g.fillRect(x0, top, w, h + u(4));
            g.fillStyle = paint('#fbfbf9'); g.fillRect(x0 - u(5), top - u(7), w + u(10), u(10));
            g.strokeStyle = paint('#ffffff', 0.75); g.lineWidth = u(2);
            g.beginPath();
            for (let c = 1; c < 9; c++) { g.moveTo(x0 + (w * c) / 9, top); g.lineTo(x0 + (w * c) / 9, ground - u(140)); }
            for (let y = top + u(38); y < ground - u(140); y += u(38)) { g.moveTo(x0, y); g.lineTo(x0 + w, y); }
            g.stroke();
            // lobby
            g.fillStyle = paint('#2b3440'); g.fillRect(x0, ground - u(140), w, u(144));
            const lobby = g.createLinearGradient(0, ground - u(112), 0, ground);
            lobby.addColorStop(0, '#fff1cf'); lobby.addColorStop(1, '#ffd28a');
            g.fillStyle = lobby; g.fillRect(x0 + u(22), ground - u(108), u(112), u(112));
            const open = smooth(clamp((st.x - WORLD.door + 260) / 240)) * u(46);
            g.fillStyle = paint('#a9d3ea', 0.85);
            g.fillRect(x0 + u(22), ground - u(108), u(56) - open, u(112));
            g.fillRect(x0 + u(78) + open, ground - u(108), u(56) - open, u(112));
            g.fillStyle = LIME; box(g, x0 + u(8), ground - u(136), u(140), u(23), u(6)); g.fill();
            words('Welcome to day one', x0 + u(78), ground - u(124), u(13), INK, 800);
            halo(x0 + u(78), ground - u(50), u(130), 0.4 + 0.3 * st.offer);
            [168, 226, 284, 342].forEach((o) => { g.fillStyle = paint('#7fa9c4'); g.fillRect(x0 + u(o), ground - u(104), u(42), u(74)); });
            [-8, 152].forEach((o) => {
                g.fillStyle = paint('#c96f4a'); box(g, x0 + u(o), ground - u(16), u(18), u(20), u(3)); g.fill();
                g.fillStyle = paint('#4f8a3f');
                [[-4, -26, -0.5], [9, -34, 0], [20, -26, 0.5]].forEach(([dx, dy, a]) => { g.beginPath(); g.ellipse(x0 + u(o + dx), ground + u(dy), u(5), u(15), a, 0, 7); g.fill(); });
            });
        }

        function letters(st, time) {
            const show = 1 - smooth(clamp((st.mood - 0.1) / 0.6));
            if (show < 0.02) return;
            const r = rng(23);
            for (let i = 0; i < (wide ? 16 : 10); i++) {
                const depth = 0.55 + r() * 0.9, lane = r(), off = r(), spin = r() * 6;
                const loop = W + 160;
                const x = loop - ((off * loop + time * (0.028 + 0.03 * depth) + st.x * S * 0.45 * depth) % loop) - 80;
                const high = Math.max(ground * 0.42, wide ? 0 : room + 34 * S);
                const y = high + (ground * 0.94 - high) * lane + Math.sin(time * 0.0011 + spin) * 22 * S;
                g.save();
                g.translate(x, y);
                g.rotate(Math.sin(time * 0.0009 + spin) * 0.9);
                g.scale(depth * S, depth * S * (0.35 + 0.65 * Math.abs(Math.cos(time * 0.0013 + spin))));
                g.globalAlpha = show * (0.55 + depth * 0.3);
                g.fillStyle = css(mixRgb([250, 246, 232], NIGHT, SKY.shade(st.sky) * 0.45));
                g.fillRect(-10, -13, 20, 26);
                g.fillStyle = '#d8503f'; g.fillRect(-7, -9, 9, 3);
                g.fillStyle = 'rgba(40,40,60,0.35)'; [-3, 1, 5].forEach((yy) => g.fillRect(-7, yy, 13, 1.6));
                g.restore();
            }
        }

        function confetti(st, time, x) {
            if (st.offer < 0.05) return;
            const r = rng(61);
            const palette = [LIME, '#f2683c', '#a7c8de', '#f2a35e', '#fbfbf9'];
            for (let i = 0; i < (wide ? 70 : 44); i++) {
                const a = r(), b = r(), c = r(), d = r();
                const t = (time * (0.00016 + 0.0001 * b) + a) % 1;
                g.save();
                g.globalAlpha = st.offer * (1 - t * t);
                g.translate(x + (c - 0.5) * W * 0.95 + Math.sin(t * 7 + a * 9) * 16, ground - 330 * S + t * 340 * S);
                g.rotate(t * 9 + d * 6);
                g.fillStyle = palette[i % palette.length];
                g.scale(1, Math.cos(t * 14 + d * 5));
                g.fillRect(-4 * S, -2.5 * S, 8 * S, 5 * S);
                g.restore();
            }
        }

        function bubble({ text, tail, alpha, dark, clear }, x, y) {
            if (alpha < 0.02) return;
            const size = 15 * S;
            g.font = `600 ${size}px "Inter Tight", Inter, system-ui, sans-serif`;
            const lines = text.split('\n');
            const w = Math.max(...lines.map((l) => g.measureText(l).width)) + 28 * S;
            const h = lines.length * size * 1.25 + 18 * S;
            if (!wide && !clear && y - h < room) return;
            const left = clamp(x - w * (tail < 0 ? 0.7 : 0.3), 10, W - w - 10);
            g.save();
            g.globalAlpha = alpha;
            g.translate(0, (1 - alpha) * 12);
            g.fillStyle = dark ? INK : '#fffdf6';
            box(g, left, y - h, w, h, 16 * S); g.fill();
            g.beginPath(); g.moveTo(x - 8 * S, y - 2); g.lineTo(x + 8 * S, y - 2); g.lineTo(x + tail * 7 * S, y + 11 * S); g.fill();
            lines.forEach((l, i) => words(l, left + w / 2, y - h + 9 * S + size * 1.25 * (i + 0.5), size, dark ? LIME : INK, 600));
            g.restore();
        }

        function draw(st, motion, time, options = {}) {
            if (!W) return;
            g.setTransform(dpr, 0, 0, dpr, 0, 0);
            g.globalAlpha = 1;
            const camera = st.x - (W * anchor) / S;
            const sx = (wx) => (wx - camera) * S;
            const headroom = options.headroom || 0;
            room = headroom;
            backdrop(st, time);
            city(st);
            office(st, sx, time, headroom);
            road(st, camera);
            if (st.trail === undefined) boards(st, sx);
            // the unlit road ahead
            const gloom = (1 - st.lamps) * 0.8 * clamp(0.35 + st.sky * 0.7);
            if (gloom > 0.02) {
                const d = g.createLinearGradient(sx(st.x + 60), 0, W + 60 * S, 0);
                d.addColorStop(0, 'rgba(6,8,22,0)');
                d.addColorStop(1, `rgba(6,8,22,${gloom})`);
                g.fillStyle = d;
                g.fillRect(0, 0, W, H);
            }
            lamps(st, sx, time);
            home(st, sx, time, headroom);
            letters(st, time);
            const nearHome = clamp(1 - Math.abs(st.x - WORLD.home - WORLD.entry) / 220) * clamp(2.3 - st.sky);
            let lit = Math.max(nearHome * 0.8, st.phone * 0.7, st.sky > 2 ? st.sky - 2 : 0);
            const index = Math.round((st.x - 83) / WORLD.lampGap);
            if (index >= 0) lit = Math.max(lit, lampLight(index, st, time) * clamp(1.15 - Math.abs(st.x - index * WORLD.lampGap - 83) / 130));
            if (st.indoors < 0.98) {
                g.globalAlpha = 1 - st.indoors;
                student(sx(st.x), st, motion, time, clamp(0.3 + lit * 0.7));
                g.globalAlpha = 1;
            }
            bookedCard(st, sx(st.x));
            confetti(st, time, sx(st.x));
            if (options.lines) {
                options.lines.forEach((l) => {
                    if (l.at !== 'window') return bubble(l, sx(st.x) + l.dx * S, ground - l.up * S);
                    const w = homeWindow(sx, headroom);
                    bubble(l, w.x + w.w / 2, w.y - 8 * S);
                });
            }
            callPanel(st, sx, time, headroom);
        }

        return { resize, draw, size: () => ({ W, H, S, ground, wide }) };
    }

    // ------------------------------------------------------------------ playback
    const STRIDE = 147;
    // Stars, clouds and talking only need ~20 fps when the scroll is still; phones keep their battery.
    const IDLE_GAP = 45;

    /** Glides towards the scroll position and repaints while the scene is on screen. */
    function play(win, box, painter, { target, stateAt, options, onFrame }) {
        let shown = target();
        let last = 0, drawn = 0, phase = 0, amp = 0, face = 1, heading = 1;
        let visible = false, queued = false;

        const tick = (now) => {
            queued = false;
            if (!visible) return;
            const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
            last = now;
            const from = stateAt(shown).x;
            const goal = target();
            shown += (goal - shown) * (1 - Math.exp(-dt * 7));
            if (Math.abs(goal - shown) < 0.0002) shown = goal;
            const st = stateAt(shown);
            const step = st.x - from;
            const walking = Math.abs(step) / dt > 8;
            if (walking) heading = Math.sign(step);
            amp += ((walking ? 1 : 0) - amp) * (1 - Math.exp(-dt * 9));
            face += (heading - face) * (1 - Math.exp(-dt * 12));
            // Legs keep a human pace even when the page is flicked.
            phase += Math.min(Math.abs(step) / STRIDE, dt * 2.2) * Math.PI * 2;
            onFrame(shown, st);
            if (shown !== goal || amp > 0.02 || now - drawn > IDLE_GAP) {
                drawn = now;
                painter.draw(st, { phase, amp, face }, now, options(shown, st));
            }
            request();
        };
        const request = () => {
            if (queued || !visible) return;
            queued = true;
            win.requestAnimationFrame(tick);
        };
        new win.IntersectionObserver((entries) => {
            visible = entries[entries.length - 1].isIntersecting;
            request();
        }, { rootMargin: '10% 0px' }).observe(box);
    }


    function heroLines(p) {
        return [
            { text: 'What am I\ndoing wrong?', dx: 26, up: 182, tail: -1, alpha: pulse(p, 0.21, 0.235, 0.31, 0.335) },
            { text: 'Mummy, I got it!', dx: 6, up: 204, tail: -1, alpha: span(p, 0.965, 0.99), dark: true, clear: true }
        ];
    }

    function mountHero(win, reduce) {
        const doc = win.document;
        const stage = doc.querySelector('.hero-scroll');
        const hero = doc.querySelector('.hero');
        const canvas = hero && hero.querySelector('.hero-canvas');
        const painter = stage && canvas && createPainter(win, canvas);
        if (!painter) return false;
        const dock = hero.querySelector('.hero-dock');
        const words = hero.querySelector('.hero-words');
        const content = hero.querySelector('.hero-content');
        let headroom = 0, fitted = '';
        // Phone toolbars fire resize constantly and fonts arrive late, so only a real change in the layout re-measures.
        const fit = () => {
            const width = hero.clientWidth, height = hero.clientHeight;
            const wide = width >= 900;
            headroom = wide ? 96 : words.offsetTop + content.offsetHeight + 12;
            const layout = [width, height, headroom, dock.offsetTop].join();
            if (layout === fitted) return;
            fitted = layout;
            painter.resize({ headroom, ground: Math.min(height * 0.78, dock.offsetTop - (wide ? 26 : 22)) });
        };
        const still = () => painter.draw(storyState(0.6), { phase: 0, amp: 0, face: 1 }, 5200, { headroom });
        const refit = () => { fit(); if (reduce) still(); };
        refit();
        win.addEventListener('resize', refit);
        if (win.ResizeObserver) {
            const watcher = new win.ResizeObserver(refit);
            [dock, content].forEach((el) => watcher.observe(el));
        }
        if (reduce) return true;

        stage.classList.add('is-playing');
        if (win.location.hash) {
            const goal = doc.getElementById(win.location.hash.slice(1));
            if (goal) goal.scrollIntoView();
        }
        play(win, hero, painter, {
            target: () => clamp(-stage.getBoundingClientRect().top / Math.max(1, stage.offsetHeight - hero.clientHeight)),
            stateAt: storyState,
            options: (p) => ({ headroom, lines: heroLines(p) }),
            onFrame: (p, st) => { if (hero.dataset.beat !== String(st.beat)) hero.dataset.beat = String(st.beat); }
        });
        return true;
    }

    function mountEnd(win, reduce) {
        const box = win.document.querySelector('.end-scene');
        const canvas = box && box.querySelector('.end-canvas');
        const painter = canvas && createPainter(win, canvas);
        if (!painter) return;
        let width = 0;
        const fit = () => {
            width = box.clientWidth;
            painter.resize({ ground: box.clientHeight * 0.84, headroom: box.clientHeight * 0.4, anchor: width >= 900 ? 0.6 : 0.3 });
        };
        const lines = (p) => ({ headroom: box.clientHeight * 0.4, lines: [{ text: "Your call's waiting.", at: 'window', tail: 1, alpha: span(p, 0.86, 0.98) }] });
        fit();
        if (reduce) {
            const still = () => painter.draw(endState(1), { phase: 0, amp: 0, face: 1 }, 5200, lines(1));
            still();
            win.addEventListener('resize', () => { fit(); still(); });
            return;
        }
        win.addEventListener('resize', () => { if (box.clientWidth !== width) fit(); });
        play(win, box, painter, {
            target: () => { const r = box.getBoundingClientRect(); return clamp((win.innerHeight - r.top) / Math.max(1, r.height)); },
            stateAt: endState,
            options: lines,
            onFrame() {}
        });
    }

    function init(win) {
        if (!win || !win.document || !win.IntersectionObserver || !win.matchMedia) return false;
        const reduce = win.matchMedia('(prefers-reduced-motion: reduce)').matches;
        mountEnd(win, reduce);
        return mountHero(win, reduce);
    }

    return { WORLD, storyState, endState, walkPose, createPainter, init };
});
