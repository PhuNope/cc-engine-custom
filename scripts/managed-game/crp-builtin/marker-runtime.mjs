// Submit real Camera quads in separate queues of the same forward render pass.
export function createMarkers(cc, camera, config, addBuiltinOpaquePass) {
    const { beforeOpaque, afterOpaque, effectName } = config;
    if (beforeOpaque === afterOpaque || ![beforeOpaque, afterOpaque].every(i => i === 0 || i === 1)) {
        throw Error('Expected two distinct marker passes');
    }
    const material = new cc.Material();
    material.initialize({ effectName });
    if (material.passes.length !== 2 || material.passes.some(pass => pass.depthStencilState.depthTest
        || pass.depthStencilState.depthWrite || pass.blendState.targets[0].blend)) {
        material.destroy();
        throw Error('Markers must ignore depth and blending');
    }
    const enqueue = index => (pass, current) => {
        pass.addQueue(cc.rendering.QueueHint.OPAQUE).addCameraQuad(current, material, index);
    };
    // During the two clear frames, check isolation and mutation semantics without drawing.
    const other = cc.director.root.createCamera();
    const trace = [];
    const removeOther = addBuiltinOpaquePass(other, 'beforeOpaque', () => trace.push('foreign'));
    const removeLast = addBuiltinOpaquePass(camera, 'afterOpaque', () => trace.push('last'));
    const removeFirst = addBuiltinOpaquePass(camera, 'beforeOpaque', () => {
        trace.push('first');
        removeLast(); // Takes effect on the next camera build, even if called twice.
    });
    const removeSecond = addBuiltinOpaquePass(camera, 'beforeOpaque', () => trace.push('second'));
    const handles = [removeFirst, removeSecond, removeLast];
    function clear() {
        for (const remove of handles) remove();
        handles.length = 0;
    }
    return {
        checkClearFrame(index) {
            const expected = index === 0 ? 'first,second,last' : 'first,second';
            if (trace.join() !== expected) throw Error('Unexpected Camera callback order: ' + trace.join());
            trace.length = 0;
            if (index === 1) clear();
        },
        setOrder(order) {
            clear();
            if (order === 'removed') return;
            const reverse = order === 'reversed';
            // Register the later event first to rule out registration order.
            handles.push(addBuiltinOpaquePass(camera, 'afterOpaque', enqueue(reverse ? beforeOpaque : afterOpaque)));
            handles.push(addBuiltinOpaquePass(camera, 'beforeOpaque', enqueue(reverse ? afterOpaque : beforeOpaque)));
        },
        dispose() {
            clear();
            removeOther();
            other.destroy();
            material.destroy();
        },
    };
}
