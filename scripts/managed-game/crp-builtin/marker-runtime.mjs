// Submit real Camera quads in separate queues of the same forward render pass.
export function markerCommands(cc, config) {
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
    return {
        passes(reverse) {
            // Register the later event first to rule out registration order.
            return [
                { event: 'afterOpaque', enqueue: enqueue(reverse ? beforeOpaque : afterOpaque) },
                { event: 'beforeOpaque', enqueue: enqueue(reverse ? afterOpaque : beforeOpaque) },
            ];
        },
        dispose() { material.destroy(); },
    };
}

export function createMarkers(cc, camera, config, addBuiltinOpaquePass) {
    const commands = markerCommands(cc, config);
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
            for (const { event, enqueue } of commands.passes(order === 'reversed')) {
                handles.push(addBuiltinOpaquePass(camera, event, enqueue));
            }
        },
        dispose() {
            clear();
            removeOther();
            other.destroy();
            commands.dispose();
        },
    };
}
