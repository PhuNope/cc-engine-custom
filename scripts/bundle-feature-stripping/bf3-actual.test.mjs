import {spawnSync} from 'node:child_process';
import test from 'node:test';import assert from 'node:assert/strict';import {mkdtemp,mkdir,writeFile,readFile,rm,cp} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join,dirname,resolve,isAbsolute} from 'node:path';
import {fixture} from './bf1-fixture.mjs';import {canonical} from './bf1-discovery.mjs';import {buildSaved} from './bf3-compiled-cli.mjs';import {verifyBF3} from './bf3-compiled-build.mjs';import {qualifyImports} from './bf3-browser.mjs';
const ts=process.env.COCOS_FEATURE_TYPESCRIPT,chrome=process.env.COCOS_TEST_CHROME;
async function make(root,mode,opts={}){const {snapshot,request}=fixture(mode,opts);const project=join(root,'project');for(const f of snapshot.files){const p=join(project,f.path);await mkdir(dirname(p),{recursive:true});await writeFile(p,f.bytes);}const input=join(root,'request.json');await writeFile(input,canonical(request));return{snapshot,project,input};}
test('BF3 real ccbuild split ESM, strict declarations, Chromium boot excludes deferred, exact bytes and rollback', {timeout:1800000},async t=>{
 assert.ok(ts&&chrome&&isAbsolute(ts)&&isAbsolute(chrome),'pinned TS and actual Chromium required');if(process.platform!=='win32'){const version=spawnSync(chrome,['--version'],{encoding:'utf8',timeout:10000});assert.equal(version.status,0,'Chromium executable unavailable: '+version.stderr);}
 const root=await mkdtemp(join(tmpdir(),'bf3-actual-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const {snapshot,project,input}=await make(root,'custom');const out=join(root,'compiled');
 const manifest=await buildSaved(project,ts,input,out,{compare:true});
 if(process.env.COCOS_BF3_EVIDENCE){const dest=resolve(process.env.COCOS_BF3_EVIDENCE);await mkdir(dest,{recursive:true});await cp(out,join(dest,'compiled'),{recursive:true,errorOnExist:true,force:false});}
 assert.equal(manifest.status,'compiled-webgl2-split');assert.equal(manifest.runtimeQualified,false);assert.equal(manifest.lazyEnabled,false);assert.ok(manifest.legacyImportGuards.length>0);
 assert.equal(manifest.abi.compiler.ccbuildCompress,false);assert.equal(manifest.abi.compiler.minifier.mangle,false);assert.equal(manifest.measurements.baseline.length,2);assert.ok(manifest.measurements.startup.bytes<manifest.measurements.total.bytes);assert.ok(manifest.measurements.deferred.bytes>0);
 assert.ok(manifest.chunks.some(c=>c.features.includes('audio')&&c.id!=='boot'));assert.ok(manifest.abi.bootPublic.includes('Node'));assert.ok(!manifest.abi.bootPublic.includes('AudioSource')&&manifest.abi.installedPublic.includes('AudioSource'));
 assert.deepEqual(manifest.typeValidation,{boot:0,installed:0});const browser=await qualifyImports(out,chrome);assert.equal(browser.gameInitialized,false);assert.ok(browser.late.some(x=>x.features.includes('audio')));
 for(const f of snapshot.files)assert.deepEqual(await readFile(join(project,f.path)),f.bytes);
 const victim=join(out,manifest.executableFiles[0].path),before=await readFile(victim);await writeFile(victim,Buffer.concat([before,Buffer.from('\n// tamper')]));await assert.rejects(verifyBF3(out,manifest.fingerprint),/inventory/);await writeFile(victim,before);
 assert.equal((await verifyBF3(out,manifest.fingerprint)).fingerprint,manifest.fingerprint);await assert.rejects(buildSaved(project,ts,input,out),/already exists/);
 const bad=join(root,'unknown');await mkdir(bad);const blocked=await make(bad,'custom',{dynamic:true});await assert.rejects(buildSaved(blocked.project,ts,blocked.input,join(bad,'no-output'),{compare:false}),/review required/);
 if(process.env.COCOS_BF3_EVIDENCE){const dest=resolve(process.env.COCOS_BF3_EVIDENCE);await writeFile(join(dest,'browser.json'),JSON.stringify(browser,null,2));}
 console.log('BF3 actual compiled measurements '+JSON.stringify(manifest.measurements));console.log('BF3 browser requests '+browser.startupRequests.length+' boot / '+browser.late.map(x=>x.requests.length).join(',')+' late');
});
