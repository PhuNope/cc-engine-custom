import test from 'node:test';
import assert from 'node:assert/strict';
import {makeMatrix,checks,blockedWeb} from './smoke-matrix.mjs';
const sample={version:1,target:'web-webgl2',mode:'release',receiptSha256:'a'.repeat(64),engineSha256:'b'.repeat(64),compilerSourceSha256:'c'.repeat(64),screenshotSha256:'d'.repeat(64),browser:'fixture',passed:checks.slice(0,6).map(([id])=>id)};
test('FC7 no evidence never means passed; exact supported and blocked cases remain separate',()=>{
 const x=makeMatrix();assert.equal(x.targets.length,8);assert.ok(x.targets.every(t=>t.cases.every(c=>c.status!=='passed')));
 const actual=makeMatrix(sample),web=actual.targets.find(t=>t.target==='web-webgl2');
 assert.equal(web.status,'partial-actual');assert.equal(web.cases.filter(c=>c.status==='passed').length,6);
 assert.equal(web.cases.filter(c=>c.status==='blocked').length,blockedWeb.length);assert.equal(web.cases.find(c=>c.id==='remote-data-dlc').status,'separate-fc5-gate');
 assert.ok(actual.targets.filter(t=>t.target!=='web-webgl2').every(t=>t.status==='unqualified'&&t.cases.every(c=>c.status==='blocked')));
 for(const e of [{...sample,passed:[]},{...sample,passed:[...sample.passed,'gpu-vfx']},{...sample,receiptSha256:'bad'},{...sample,target:'windows-vulkan'},{...sample,mode:'debug'}])assert.throws(()=>makeMatrix(e),/invalid actual evidence/);
});
