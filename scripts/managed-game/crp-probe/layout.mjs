// Test-only LayoutGraphData archive for the shaderless clear probe. Mirrors
// the Engine's BinaryOutputArchive and saveLayoutGraphData field order.
// This is NOT an Effect compiler, Builtin CRP package, or general graph loader.
export function clearProbeLayout({ withPassSet = true } = {}) {
    const attributes = ['cc_environment', 'cc_diffuseMap', 'cc_shadowMap', 'cc_spotShadowMap'];
    const constants = ['cc_time', 'cc_screenSize', 'cc_nativeSize', 'cc_debug_view_mode'];
    const bytes = [];
    const n = value => { const b = Buffer.alloc(8); b.writeDoubleLE(value); bytes.push(b); };
    const s = value => { n(value.length); bytes.push(Buffer.from(value, 'ascii')); };
    const count = values => { for (const value of values) n(value); };

    count([2, 1, 1, 1]); // vertices, edges, render stages, render phases
    count([0, 0xffffffff]); s('default'); n(3); // RenderStage, root, PER_PASS
    n(Number(withPassSet)); // PipelineLayoutData.descriptorSets.size
    if (withPassSet) {
        n(3); // PER_PASS
        count([0, 0, 0, 0, 0, 0, 0]); // empty DescriptorSetLayoutData, slot 0
        n(0); // DescriptorSetLayoutInfo.bindings
    }
    count([0, 0]); // descriptorGroups, RenderStageData.descriptorVisibility
    count([1, 0]); s('default'); count([2, 0, 0]); // RenderPhase, parent 0, PER_PHASE, sets, groups
    s(''); count([0, 0]); // root signature, programs, shader index

    const names = [...attributes, ...constants];
    n(names.length);
    names.forEach(s);
    n(attributes.length);
    attributes.forEach((name, id) => { s(name); n(id); });
    n(constants.length);
    constants.forEach((name, id) => { s(name); n(attributes.length + id); });
    count([0, 0]); // shaderLayoutIndex, effects
    return Buffer.concat(bytes);
}
