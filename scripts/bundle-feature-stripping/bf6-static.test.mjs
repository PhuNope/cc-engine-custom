import test from 'node:test';import assert from 'node:assert/strict';import {mkdir,mkdtemp,rm,cp,writeFile} from 'node:fs/promises';import {join,resolve,isAbsolute} from 'node:path';import {tmpdir} from 'node:os';import {policyFixture,materialize,looseFixture} from './bf6-test-fixture.mjs';import {stageBuild} from '../content-addressables/ab5-build.mjs';import {qualifyBF6} from './bf6-browser.mjs';
const sourceBF3=process.env.COCOS_BF4_BF3,ts=process.env.COCOS_FEATURE_TYPESCRIPT,chrome=process.env.COCOS_TEST_CHROME;
for(const [baseline,mode,label] of [['project-clipped','per-bundle','Project Clipped'],['full-engine','pack-all','Full Engine']])test('BF6 explicitly saved '+label+' compiles as resident WebGL2 player',{timeout:1800000},async t=>{
 assert.ok([sourceBF3,ts,chrome].every(x=>x&&isAbsolute(x)));const root=await mkdtemp(join(tmpdir(),'bf6-static-'));t.after(()=>rm(root,{recursive:true,force:true}));
  const dir=join(root,baseline);await mkdir(dir);const f=policyFixture(mode,baseline,{distinctRaw:mode==='pack-all'}),saved=await materialize(dir,f),source=join(dir,'loose'),sourcePin=await looseFixture(source,f,sourceBF3),output=join(dir,'player');await mkdir(output);
  const built=await stageBuild({source,sourcePin,requestPath:saved.requestPath,output,action:'player',bf6Context:{project:saved.project,typescript:ts,savedRevision:f.request.savedRevision}});
  assert.equal(built.report.bf6.baseline,baseline);assert.equal(built.report.bf6.bootBytes,built.report.bf6.totalEngineBytes);
  const evidence=join(dir,'evidence');await mkdir(evidence);const report=await qualifyBF6(output,built.reportSha256,chrome,evidence);
  for(const c of report.cases){assert.equal(c.stats.cold,false);assert.equal(c.stats.audio,true);assert.equal(c.bootEngineRequests,c.totalEngineRequests);}

  if(process.env.COCOS_BF6_STATIC_EVIDENCE){const dest=join(resolve(process.env.COCOS_BF6_STATIC_EVIDENCE),baseline);await mkdir(dest,{recursive:true});await cp(output,join(dest,'player'),{recursive:true});await cp(evidence,join(dest,'evidence'),{recursive:true});await writeFile(join(dest,'report-pin.txt'),built.reportSha256);}
 console.log('BF6 resident actual '+JSON.stringify({baseline,mode,bytes:built.report.bf6.totalEngineBytes,files:built.report.bf6.engineFiles}));
});
