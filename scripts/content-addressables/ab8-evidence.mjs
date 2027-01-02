// Combine separately measured same-source fixture observations; never infer
// total game network from the archive payload or GPU from Chromium RSS.
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const root=process.argv[2],read=async n=>JSON.parse(await readFile(join(root,n)));
const plan=await read('report.json'),packed=await read('browser.json'),signed=await read('signed-browser.json'),loose=await read('loose-browser.json'),cacheToggle=await read('cache-toggle.json');
assert.equal(plan.sourceReceiptSha256,packed.sourceReceiptSha256);assert.equal(plan.sourceReceiptSha256,loose.receiptSha256);
assert.equal(cacheToggle.durableCachePreserved,true);assert.equal(cacheToggle.offGets,1);assert.equal(cacheToggle.onAgainGets,0);
assert.equal(signed.cases.length,30);assert.equal(packed.results.length,3);
const rows=packed.results.map(r=>{
 const p=plan.results.find(x=>x.mode===r.mode),v=signed.cases.filter(x=>x.mode===r.mode);
 assert.equal(v.length,10);const two=v.find(x=>x.name==='v1-v2'),three=v.find(x=>x.name==='v2-v3'),offline=v.find(x=>x.name==='offline-idb-restore');
 assert.equal(two.bytes,p.updates[0].downloadBytes);assert.equal(three.bytes,p.updates[1].downloadBytes);assert.equal(offline.dataRequests,0);assert.equal(v.find(x=>x.name==='process-restart-offline-and-replay').dataRequests,0);
 return{mode:r.mode,installedPayloadBytes:p.totals.installedBytes,rawFullPayloadBytes:p.totals.rawTransferBytes,bootArchiveGets:r.bootGets,bootArchiveBytes:r.bootBytes,bootMs:r.bootMs,coldAllArchiveGets:r.coldGets,coldAllArchiveBytes:r.coldBytes,lazyMs:r.lazyMs,warmAllArchiveGets:r.warmGets,warmBootMs:r.warmBootMs,actualPatchGets:two.dataRequests,actualPatchBytes:two.bytes,secondPatchBytes:three.bytes,offlineContentRequests:offline.dataRequests,sharedArchiveGets:r.sharedArchiveGets,jsHeapPeakSampledBytes:r.memory.jsHeapPeakSampledBytes,chromiumResidentPeakSampledBytes:r.memory.residentPeakSampledBytes,gpuAllocationBytes:null,frameSha256:r.frameSha256};
});
const result={version:1,scope:'actual same derived raw fixture, same compiled ESM and scene; loose baseline boot-only vs packed archive closure and all content',sourceReceiptSha256:plan.sourceReceiptSha256,originalSourcePin:plan.originalSourcePin,enginePin:plan.enginePin,browser:packed.browser,rows,cacheToggle:{coldGets:cacheToggle.coldGets,offGets:cacheToggle.offGets,onAgainGets:cacheToggle.onAgainGets,durableCachePreserved:true},looseBoot:loose.passes.map(x=>({phase:x.phase,successfulGetCount:x.successfulGetCount,servedBodyBytes:x.servedBodyBytes,content:x.groups['runtime-resource']})),limits:['loose only measures boot; do not compare its entire game request count to .data-only totals','sampled heap/RSS, not unique memory, GPU unavailable','local test fixture not arbitrary authored gameplay/device qualification']};
await writeFile(join(root,'benchmark.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(rows));
