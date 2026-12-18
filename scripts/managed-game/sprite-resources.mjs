// Managed Camera V2 only. Derive the plan from scheduled passes; authored
// packets cannot introduce a target, a depth dependency or stencil lifetime.
export function compileSpriteResources(groups) {
    const plan = [];
    let baseCount = 0, stencilBits = 0;
    for (const [group, { feature, passes }] of groups.entries()) {
        const mode = feature?.stencil;
        if (feature && ![0, 1, 2].includes(mode)) throw Error('Sprite resource plan: invalid stencil mode');
        const expected = !feature ? ['base'] : mode ? ['writer', 'redraw'] : ['redraw'];
        if (passes.length !== expected.length || passes.some((pass, i) => pass.kind !== expected[i])) {
            throw Error('Sprite resource plan: masked redraw requires an adjacent local stencil writer');
        }
        if (!feature) baseCount++;
        if (mode) stencilBits = 1;
        for (const { kind } of passes) {
            const writer = kind === 'writer';
            plan.push({ group, kind, color: writer ? 'none' : 'blend', depth: 'none',
                stencil: writer ? 'clear-write-bit0' : mode ? 'read-bit0' : 'none' });
        }
    }
    if (baseCount !== 1) throw Error('Sprite resource plan: expected one base pass');
    return { passes: plan, target: { color: 'rgb8+', stencilBits } };
}

// Call while the default draw framebuffer is bound, before any managed draw.
// A depth attachment and an alpha channel are not required by this profile.
export function assertSpriteTarget(gl, target) {
    if (gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING) !== null) {
        throw Error('Sprite resource plan requires the default draw framebuffer');
    }
    if (gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw Error('Sprite color target is incomplete');
    }
    if (target.color !== 'rgb8+' || [gl.RED_BITS, gl.GREEN_BITS, gl.BLUE_BITS].some(key => !(gl.getParameter(key) >= 8))) {
        throw Error('Sprite color target requires RGB8 or better');
    }
    if (target.stencilBits && !(gl.getParameter(gl.STENCIL_BITS) >= target.stencilBits)) {
        throw Error('Render Objects requires stencil bit 0 on the default draw framebuffer');
    }
}
