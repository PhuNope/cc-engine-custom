'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),{join}=require('node:path'),{createHash}=require('node:crypto');
const {discoverShaderVariants}=require('./shader-variant-discovery.cjs');
const {planShaders}=require('./shader-plan.cjs');
const hash=b=>createHash('sha256').update(b).digest('hex');
const assets=join(__dirname,'../../editor/assets');
function fixture() {
    const data=new Map(),reads=[];
    const put=b=>{const bytes=Buffer.from(b),id=hash(bytes);data.set(id,bytes);return id;};
    const uuid=JSON.parse(readFileSync(join(assets,'effects/for2d/builtin-sprite.effect.meta'),'utf8')).uuid;
    const effect=put(readFileSync(join(assets,'effects/for2d/builtin-sprite.effect')));
    const normal=put(readFileSync(join(assets,'default_materials/ui-sprite-material.mtl')));
    const gray=put(readFileSync(join(assets,'default_materials/ui-sprite-gray-material.mtl')));
    const request={version:1,features:{version:1,target:'linux-vulkan',enable:['ui']},toolchainSha256:'a'.repeat(64),
        boot:['shared'],onDemand:['dlc'],packages:[{id:'shared',dependencies:[],variants:[]},
            {id:'dlc',dependencies:['shared'],variants:[]},{id:'unused',dependencies:[],variants:[]}]};
    const catalog={version:1,effects:[{uuid,descriptor:{package:'shared',id:'sprite',sha256:effect,externals:[]},
        requires:['ui'],defaults:{USE_LOCAL:false,SAMPLE_FROM_RT:false,USE_PIXEL_ALIGNMENT:false,USE_ALPHA_TEST:false}}],
        materials:[{package:'shared',id:'normal',sha256:normal},{package:'dlc',id:'normal-copy',sha256:normal},
            {package:'dlc',id:'gray',sha256:gray},{package:'unused',id:'unselected',sha256:'f'.repeat(64)}],
        retained:[{package:'dlc',id:'runtime-gray',effectUuid:uuid,technique:0,defines:[{USE_TEXTURE:true,IS_GRAY:true,CC_USE_EMBEDDED_ALPHA:false}]}]};
    const run=()=>discoverShaderVariants(request,catalog,id=>{reads.push(id);return data.get(id);});
    return {request,catalog,data,reads,run,put,uuid};
}
test('actual Cocos sprite materials discover observed variants and explicit retained variants',()=>{
    const f=fixture(),result=f.run();
    assert.deepEqual(result.counts,{consumers:4,activePassUses:4,uniquePassVariants:2,uniqueShaderVariants:4,disabledPassUses:0});
    assert.equal(result.buildQualified,false);
    assert.equal(f.reads.length,3);assert.ok(!f.reads.includes('f'.repeat(64)));
    const normal=result.groups.find(g=>g.defines.IS_GRAY===false),gray=result.groups.find(g=>g.defines.IS_GRAY===true);
    assert.equal(normal.consumers.length,2);assert.equal(gray.consumers.length,2);
    assert.equal(normal.stages.vertex.entryPoint,'vert');assert.equal(gray.stages.fragment.entryPoint,'frag');
    assert.equal(gray.defines.USE_LOCAL,false);
    const plan=planShaders(result.request);
    assert.equal(plan.fingerprint,result.planFingerprint);
    assert.ok(plan.jobs.every(j=>j.phase==='boot'));
    assert.ok(result.groups.every(g=>Object.values(g.stages).every(s=>plan.jobs.some(j=>j.key===s.planKey))));
    f.catalog.materials.reverse();f.catalog.retained.reverse();f.request.packages.reverse();
    assert.deepEqual(f.run(),result);
});
test('propertyIndex inherits prior pass mutations, embedded macros win and switches use authored values',()=>{
    const f=fixture();
    const effect=f.put('CCEffect %{\n  techniques:\n  - passes:\n    - compute: kernel\n      embeddedMacros: { X: 2 }\n    - compute: kernel\n      propertyIndex: 0\n      embeddedMacros: { Y: 3 }\n      switch: ON\n    - compute: kernel\n      switch: OFF\n}%\nCCProgram kernel %{\nvoid main() {}\n}%\n');
    f.catalog.effects[0].descriptor.sha256=effect;
    f.catalog.effects[0].defaults={OFF:true,X:99};
    f.catalog.materials=[];
    f.catalog.retained=[{package:'dlc',id:'runtime',effectUuid:f.uuid,technique:0,
        defines:[{X:1,ON:true},{X:4,Y:1},{}]}];
    const result=f.run(),second=result.groups.find(g=>g.pass===1);
    assert.deepEqual(second.defines,{OFF:true,ON:true,X:2,Y:3});
    assert.deepEqual(result.skipped.map(s=>[s.pass,s.macro]),[[2,'OFF']]);
    assert.equal(result.groups.length,2);
});
test('discovery rejects inaccessible effects, invalid macros, unknown technique and corrupt material bytes',()=>{
    let f=fixture();f.request.packages.find(p=>p.id==='dlc').dependencies=[];
    assert.throws(f.run,/undeclared material effect dependency/);
    f=fixture();f.catalog.retained[0].defines=[{BAD:'a b'}];assert.throws(f.run,/Invalid material macro/);
    f=fixture();f.catalog.retained[0].technique=1;assert.throws(f.run,/Unknown technique/);
    f=fixture();f.data.get(f.catalog.materials[0].sha256)[0]^=1;assert.throws(f.run,/SHA-256 mismatch/);
    f=fixture();f.catalog.retained.push({...f.catalog.retained[0]});assert.throws(f.run,/Duplicate shader consumer/);
});
test('discovery respects feature clipping and compute backend support',()=>{
    let f=fixture();f.catalog.effects[0].requires=['physics'];
    assert.throws(f.run,/clipped feature|Unknown shader feature/);
    f=fixture();f.request.features.target='web-webgl2';
    f.catalog.materials=[];f.catalog.effects[0].descriptor.sha256=f.put('CCEffect %{\n  techniques:\n  - passes:\n    - compute: kernel\n}%\nCCProgram kernel %{\nvoid main() {}\n}%\n');
    assert.throws(f.run,/unsupported shader kind/i);
});
