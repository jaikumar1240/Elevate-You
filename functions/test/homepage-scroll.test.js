const { test } = require('node:test');
const assert = require('node:assert/strict');
const { start } = require('../../scroll.js');

function page({ reduce = false, mouse = true, modal = false } = {}) {
    return {
        matchMedia: (q) => ({ matches: /reduced-motion/.test(q) ? reduce : mouse }),
        document: { body: { classList: { contains: (c) => modal && c === 'lead-modal-open' } } }
    };
}
class FakeLenis { constructor(options) { this.options = options; } }

test('mouse wheels glide, touch and reduced motion stay native, and an open booking dialog is never hijacked', () => {
    const desktop = page();
    assert.ok(start(desktop, FakeLenis) instanceof FakeLenis);
    assert.equal(desktop.DYCScroll.options.prevent({}), false);
    assert.ok(!desktop.DYCScroll.options.syncTouch);

    const booking = page({ modal: true });
    start(booking, FakeLenis);
    assert.equal(booking.DYCScroll.options.prevent({}), true);

    assert.equal(start(page({ mouse: false }), FakeLenis), null);
    assert.equal(start(page({ reduce: true }), FakeLenis), null);
});
