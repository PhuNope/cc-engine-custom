import test from 'node:test';
import assert from 'node:assert/strict';
import {classify} from './ab0-source-audit.mjs';
test('AB0 cannot count loose actual scene/CRP/sprite/audio data as bootstrap or raw source extras',()=>{
 for(const path of ['scene.json','builtin-meta.json','effects.json','effect-settings.bin','sprite-material.json','sprite-pass.json','sprite.rgba','audio.wavpack'])assert.equal(classify(path),'runtime-resource');
 for(const [path,expected] of [['index.html','bootstrap'],['config.json','bootstrap'],['engine/cc.js','executable-runtime'],['runtime-audio.mjs','executable-runtime'],['resources/shared/xyz.bin','bundle-source-object'],['fc5-installed.json','receipt-metadata'],['types/cc.d.ts','receipt-metadata'],['unknown.bin','unclassified']])assert.equal(classify(path),expected,path);
});
