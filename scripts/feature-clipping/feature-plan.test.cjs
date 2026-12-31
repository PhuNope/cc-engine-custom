'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {planFeatures} = require('./feature-plan.cjs');
const catalog = require('./feature-catalog.json');
const plan = options => planFeatures({version:1,target:'web-webgl2',...options});
test('catalog dependencies are known and acyclic for all features',()=>{
    const visit=(id,ancestors=[])=>{
        assert.ok(Object.hasOwn(catalog.features,id));
        assert.ok(!ancestors.includes(id),'cycle: '+[...ancestors,id].join(' -> '));
        for(const dep of catalog.features[id].requires??[]) visit(dep,[...ancestors,id]);
    };
    for(const id of Object.keys(catalog.features)) visit(id);
});
test('UI particles and text retain only their required closure, including future DLC',()=>{
    const result=plan({enable:['particle-cpu','particle-ui','text-input'],preserve:['light-2d']});
    for(const id of ['core','serialization','content','ui','input-ui','text-core','particle-core','light-2d','renderer-2d','shader-custom']) assert.ok(result.included.includes(id),id);
    for(const id of ['renderer-3d','physics-3d','particle-gpu','vfx-graph']) assert.ok(result.excluded.includes(id),id);
    assert.deepEqual(result.reasons['renderer-2d'],[{kind:'preserve',root:'light-2d',chain:['light-2d','renderer-2d']}]);
    assert.equal(result.buildQualified,false);
});
test('disabling mandatory or required dependencies fails with reason chain',()=>{
    assert.throws(()=>plan({disable:['core']}),/mandatory.*core/);
    assert.throws(()=>plan({required:['text-input'],disable:['ui']}),/required.*text-input.*ui/);
    assert.throws(()=>plan({preserve:['vfx-graph'],disable:['particle-gpu'],target:'web-webgpu'}),/preserve.*vfx-graph.*particle-gpu/);
});
test('capability ceilings deny compute and mobile code updates, permit candidates without qualification',()=>{
    assert.throws(()=>plan({enable:['vfx-graph']}),/compute.*web-webgl2.*vfx-graph/);
    assert.throws(()=>plan({target:'android-gles3',enable:['particle-gpu']}),/compute/);
    for(const target of ['android-vulkan','ios-metal']) assert.throws(()=>plan({target,required:['gameplay-update']}),/remote-code/);
    const gpu=plan({target:'web-webgpu',enable:['vfx-graph','gameplay-update']});
    assert.ok(gpu.included.includes('particle-gpu'));assert.equal(gpu.status,'planning-only');
});
test('canonical request order and dedup are deterministic; invalid input fails closed',()=>{
    assert.deepEqual(plan({enable:['ui','audio','ui']}),plan({enable:['audio','ui']}));
    assert.notEqual(plan({enable:['ui']}).fingerprint,plan({enable:['ui'],target:'web-webgpu'}).fingerprint);
    assert.throws(()=>plan({enable:['constructor']}),/Unknown feature/);
    assert.throws(()=>plan({target:'toString'}),/Invalid feature plan/);
    assert.throws(()=>plan({enable:null}),/Invalid enable/);
    assert.throws(()=>plan({assumeQualified:true}),/Invalid feature plan/);
});
test('2D physics debug is an explicit optional render dependency closure',()=>{
    const game=plan({enable:['physics-2d']});
    for(const id of ['physics-debug-2d','runtime-debug','render-core'])assert.ok(game.excluded.includes(id),id);
    const debug=plan({enable:['physics-debug-2d']});
    for(const id of ['physics-debug-2d','runtime-debug','physics-2d','render-core','core'])assert.ok(debug.included.includes(id),id);
    assert.throws(()=>plan({enable:['physics-debug-2d'],disable:['runtime-debug']}),/physics-debug-2d.*runtime-debug/);
    assert.equal(debug.buildQualified,false);
});

test('EV6 clips generated event capability only without local/remote roots or preservation',()=>{
    const {planNativeEvents}=require('./plan-native-events.cjs');
    const empty={target:'web-webgl2',authoredRoots:[],remoteBundleRoots:[],preserveRemoteEvents:false};
    assert(!planNativeEvents(empty).included.includes('serialized-events'));
    assert(planNativeEvents({...empty,authoredRoots:['scene']}).included.includes('serialized-events'));
    assert(planNativeEvents({...empty,remoteBundleRoots:['bundle']}).included.includes('serialized-event-content'));
    assert(planNativeEvents({...empty,preserveRemoteEvents:true}).included.includes('serialized-event-content'));
    assert.throws(()=>planNativeEvents({...empty,preserveRemoteEvents:true,disable:['serialized-events']}),/Disabled required/);
});
