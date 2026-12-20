import assert from 'node:assert/strict';
import { gfx, globalDescriptorSetLayout, graph, UpdateFrequency } from './layout-tools.mjs';
import { descriptors } from './effects.mjs';

// The asset-free Camera has no surface shaders. Supply its default stage's
// global bindings directly from the Engine, without inventing a drawable.
function cameraLayout() {
    const sets = descriptors();
    const pass = sets[UpdateFrequency.PER_PASS];
    for (const layout of Object.values(globalDescriptorSetLayout.layouts)) {
        const { name, binding, members, type, count } = layout;
        const { stageFlags } = globalDescriptorSetLayout.bindings[binding];
        if (members) pass.blocks.push({ name, binding, stageFlags, members });
        else pass.samplerTextures.push({ name, binding, stageFlags, type, count, sampleType: gfx.SampleType.FLOAT });
    }
    return { techniques: [{ passes: [{ program: 'camera-layout' }] }], shaders: [{ name: 'camera-layout', descriptors: sets }] };
}

function buildGraph(inputs) {
    const visibility = new graph.VisibilityGraph();
    for (const input of inputs) visibility.mergeEffect(input);
    const info = new graph.LayoutGraphInfo(visibility);
    for (const input of inputs) info.addEffect(input);
    assert.equal(info.build(), 0, 'Builtin layout build failed');
    const layout = new graph.LayoutGraphData();
    graph.buildLayoutGraphData(info.lg, layout);
    return layout;
}

function indexBindings(layout) {
    // The editor builder emits ordered blocks but leaves the reverse index empty.
    for (const id of layout.v()) {
        for (const { descriptorSetLayoutData: set } of layout.getLayout(id).getSets().values()) {
            for (const block of set.descriptorBlocks) {
                let slot = block.offset;
                for (const descriptor of block.descriptors) {
                    set.bindingMap.set(descriptor.descriptorID, slot);
                    slot += descriptor.count;
                }
            }
        }
    }
    graph.createGfxDescriptorSetsAndPipelines(null, layout);
}

export function compileLayout(effects) {
    const inputs = [cameraLayout(), ...effects];
    const layout = buildGraph(inputs);
    indexBindings(layout);
    const archive = new graph.BinaryOutputArchive();
    graph.saveLayoutGraphData(archive, layout);
    const data = archive.data;
    const decoded = new graph.LayoutGraphData();
    graph.loadLayoutGraphData(new graph.BinaryInputArchive(data), decoded);
    for (const input of inputs) {
        for (const pass of input.techniques[0].passes) {
            const id = graph.getCustomPassID(decoded, pass.pass);
            assert.notEqual(id, graph.INVALID_ID);
            assert.notEqual(graph.getCustomPhaseID(decoded, id), graph.INVALID_ID);
            const set = decoded.getLayout(id).getSets().get(UpdateFrequency.PER_PASS);
            const shader = input.shaders.find(s => s.name === pass.program);
            const expected = shader.descriptors[UpdateFrequency.PER_PASS];
            for (const resource of [...expected.blocks, ...expected.samplerTextures]) {
                const key = decoded.attributeIndex.get(resource.name);
                assert.ok(set.descriptorSetLayoutData.bindingMap.has(key), 'Missing binding ' + resource.name);
                if (pass.pass) assert.equal(set.descriptorSetLayoutData.bindingMap.get(key), resource.binding);
                for (const member of resource.members ?? []) assert.ok(decoded.constantIndex.has(member.name));
            }
        }
    }
    return Buffer.from(data);
}
