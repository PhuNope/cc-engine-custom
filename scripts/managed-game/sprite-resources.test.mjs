import test from 'node:test';
import assert from 'node:assert/strict';
import { compileSpriteResources, assertSpriteTarget } from './sprite-resources.mjs';

const pass = kind => ({ kind, items: [] });
const base = { passes: [pass('base')] };
const group = (stencil, ...kinds) => ({ feature: { stencil }, passes: kinds.map(pass) });
const masked = group(1, 'writer', 'redraw'), outside = group(2, 'writer', 'redraw');
const plain = group(0, 'redraw');

test('declares resource access and one scratch bit per ordered stencil pair', () => {
    const plan = compileSpriteResources([plain, base, masked, outside]);
    assert.deepEqual(plan.target, { color: 'rgb8+', stencilBits: 1 });
    assert.deepEqual(plan.passes.map(p => [p.group, p.kind, p.color, p.depth, p.stencil]), [
        [0, 'redraw', 'blend', 'none', 'none'],
        [1, 'base', 'blend', 'none', 'none'],
        [2, 'writer', 'none', 'none', 'clear-write-bit0'],
        [2, 'redraw', 'blend', 'none', 'read-bit0'],
        [3, 'writer', 'none', 'none', 'clear-write-bit0'],
        [3, 'redraw', 'blend', 'none', 'read-bit0'],
    ]);
    assert.equal(compileSpriteResources([base, plain]).target.stencilBits, 0);
});

test('rejects missing, reordered, extra or cross-feature stencil producers', () => {
    for (const groups of [
        [base, group(1, 'redraw')],
        [base, group(1, 'redraw', 'writer')],
        [base, group(1, 'writer'), group(2, 'redraw')],
        [base, group(0, 'writer', 'redraw')],
        [base, group(1, 'writer', 'redraw', 'redraw')],
        [base, group(3, 'writer', 'redraw')],
        [base, { passes: [pass('post')] }],
        [base, base],
        [masked],
    ]) assert.throws(() => compileSpriteResources(groups), /Sprite resource plan/);
});

function gl({ rgb = [8, 8, 8], stencil = 8, bound = null, complete = true } = {}) {
    const tokens = { DRAW_FRAMEBUFFER: 1, DRAW_FRAMEBUFFER_BINDING: 2, FRAMEBUFFER_COMPLETE: 3,
        RED_BITS: 4, GREEN_BITS: 5, BLUE_BITS: 6, STENCIL_BITS: 7 };
    const parameters = new Map([[2, bound], [4, rgb[0]], [5, rgb[1]], [6, rgb[2]], [7, stencil]]);
    return { ...tokens,
        checkFramebufferStatus(target) { assert.equal(target, 1); return complete ? 3 : 0; },
        getParameter(key) { return parameters.get(key); },
    };
}
test('checks actual default color target and only requires stencil for a masked pair', () => {
    const unmasked = compileSpriteResources([base]).target;
    const stencil = compileSpriteResources([base, masked]).target;
    assert.doesNotThrow(() => assertSpriteTarget(gl({ stencil: 0 }), unmasked));
    assert.doesNotThrow(() => assertSpriteTarget(gl(), stencil));
    assert.throws(() => assertSpriteTarget(gl({ stencil: 0 }), stencil), /stencil/i);
    assert.throws(() => assertSpriteTarget(gl({ rgb: [5, 6, 5] }), stencil), /RGB8/);
    assert.throws(() => assertSpriteTarget(gl({ complete: false }), stencil), /incomplete/);
    assert.throws(() => assertSpriteTarget(gl({ bound: {} }), stencil), /default/);
});
