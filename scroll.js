/** Smooth wheel scrolling for the homepage. Touch keeps the phone's own scrolling, which is already smooth. */
function start(win, Lenis) {
    if (win.matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    if (!win.matchMedia('(hover: hover) and (pointer: fine)').matches) return null;
    win.DYCScroll = new Lenis({
        autoRaf: true,
        lerp: 0.09,
        prevent: () => win.document.body.classList.contains('lead-modal-open')
    });
    return win.DYCScroll;
}

module.exports = { start };

if (typeof window !== 'undefined' && window.document) start(window, require('lenis').default);
