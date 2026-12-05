'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {extractEffectSource}=require('./effect-source.cjs');
const root=path.resolve(__dirname,'../../editor/assets/effects');
const fixtures=[
    ['for2d/builtin-sprite.effect',['sprite-vs','sprite-fs'],'builtin/internal/embedded-alpha',/vert:\s*sprite-vs:vert/],
    ['pipeline/cluster-build.effect',['cluster-main'],'common/math/coordinates',/compute:\s*cluster-main/],
    ['pipeline/post-process/bloom.effect',['bloom-vs','prefilter-fs','downsample-fs','upsample-fs','combine-fs'],'common/color/gamma',/frag:\s*downsample-fs/],
    ['particles/builtin-particle-gpu.effect',['tinted-fs','no-tint-fs'],'builtin/internal/embedded-alpha',/vert:\s*builtin\/internal\/particle-vs-gpu:gpvs_main/],
];
for(const [file,programs,include,metadataPattern] of fixtures) {
    test('extract repository effect: '+file,()=>{
        const bytes=fs.readFileSync(path.join(root,file)),result=extractEffectSource(bytes);
        assert.equal(result.effectSha256,createHash('sha256').update(bytes).digest('hex'));
        assert.deepEqual(result.programs.map(p=>p.id),programs);
        assert.ok(result.programs.some(p=>p.includes.includes(include)));
        assert.match(result.metadata.source,metadataPattern);
        const lines=bytes.toString('utf8').split(/(?<=\n)/);
        for(const block of [result.metadata,...result.programs]){
            assert.equal(block.source,lines.slice(block.startLine-1,block.endLineExclusive-1).join(''));
            assert.equal(block.sha256,createHash('sha256').update(block.source,'utf8').digest('hex'));
        }
    });
}
