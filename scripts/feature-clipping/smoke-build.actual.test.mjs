import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,readdir,rm,cp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {smokeFixture} from './smoke-fixture.mjs';
import {makeMatrix} from './smoke-matrix.mjs';
import {probe} from './smoke-browser.mjs';
import {stageGame,validateScene,CAMERA_PROFILE} from '../managed-game/stage.mjs';
import {STACK_PROFILE} from '../managed-game/sprite-source.mjs';
import {physicalSelection,hash} from './physical-selection.mjs';
import {loadExport} from '../managed-game/export-server.mjs';
const here=dirname(fileURLToPath(import.meta.url)),engine=resolve(here,'../..'),ts=process.env.COCOS_FEATURE_TYPESCRIPT;
const baseProfile={version:1,id:'fc7',label:'FC7 fixture',target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',template:'custom',quality:{tier:'medium',renderScalePercent:100,particleBudget:1024,textureBudgetMiB:256},selection:{'renderer-2d':'enable','renderer-3d':'enable','text-input':'enable','particle-ui':'enable','input':'enable'}};
const ccConfig=JSON.parse(await readFile(join(engine,'cc.config.json')));
const source=Buffer.from(JSON.stringify({root:1,nodes:{1:{components:[{type_id:'cc.Camera',enabled:true,props:{}},{type_id:'cc.MeshRenderer',enabled:true,props:{}},{type_id:'cc.Sprite',enabled:true,props:{}}]}},runtime_ui:{controls:{'2':{kind:'text_input'}},texts:{'2':{kind:'input'}},particles:{'3':{capacity:12}}}}));
const dynamic=Buffer.from('export const resolveFeature = (specifier: string) => import(specifier);\n');
const entry='assets/Dynamic.ts';
const row=(path,b)=>({path,bytes:b.length,sha256:hash(b)});
async function inventory(root,prefix=''){
 const files=[];for(const d of await readdir(root,{withFileTypes:true})){const p=prefix+d.name;if(d.isDirectory())files.push(...await inventory(join(root,d.name),p+'/'));else files.push(row(p,await readFile(join(root,d.name))));}return files.sort((a,b)=>a.path<b.path?-1:1);
}
async function seal(out,physical){
 for(const [p,b] of [['resource-manifest.json','[]'],['run-web.cmd','@echo off\r\nnode "%~dp0export-server.mjs" --open\r\n'],['export-server.mjs',await readFile(join(engine,'scripts/managed-game/export-server.mjs'))]])await writeFile(join(out,p),b);
 const files=await inventory(out);await writeFile(join(out,'export-receipt.json'),JSON.stringify({version:1,target:'webgl2',preset:{id:'fc7',mode:'Release'},scene_url:'db://assets/Main.scene',feature_profile:{profile_id:physical.profileId,cache_key:physical.cacheKey},files,total_bytes:files.reduce((n,f)=>n+f.bytes,0)}));
}
test('FC7 real clipped Release mesh/text/particles/input/IME, exact preserve and negative probes',{timeout:900000},async t=>{
 assert.ok(ts&&isAbsolute(ts));const root=await mkdtemp(join(tmpdir(),'fc7-smoke-'));t.after(()=>rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100}));
 const project=join(root,'project'),out=join(root,'build');await mkdir(join(project,'assets'),{recursive:true});await mkdir(join(project,'settings'));await mkdir(out);
 await writeFile(join(project,'assets/Main.scene'),source);await writeFile(join(project,entry),dynamic);
 await mkdir(join(project,'types'));await writeFile(join(project,'types/cc.d.ts'),'declare module "cc" { export class AudioSource {} }');
 const profilePath=join(root,'profile.json');const cli=join(here,'plan-project-cli.mjs');
 const plan=async p=>{await writeFile(profilePath,JSON.stringify(p));const r=spawnSync(process.execPath,[cli,'--profile',project,ts,profilePath],{encoding:'utf8',maxBuffer:4*1024*1024,timeout:120000});assert.equal(r.status,0,r.stderr);return JSON.parse(r.stdout)};
 const unreviewed=await plan(baseProfile);assert.ok(unreviewed.discovery.openFindings>0);assert.throws(()=>physicalSelection(unreviewed,ccConfig),/findings/);
 const reviewPath=join(project,'settings/feature-preserve.json');await writeFile(reviewPath,JSON.stringify({version:1,reviews:[{source:entry,sha256:hash(dynamic),reason:'FC7 exact dynamic audio lookup witness; no user script execution',features:['audio']}]}));
 const advisory=await plan(baseProfile);assert.equal(advisory.discovery.openFindings,0,JSON.stringify(advisory.discovery));assert.ok(advisory.plan.included.includes('audio'));assert.ok(advisory.plan.included.includes('particle-ui'));assert.ok(!advisory.plan.included.includes('particle-cpu'));
 const {table,sprite,ids}=await smokeFixture();const native=Buffer.from(JSON.stringify(table));validateScene(native,STACK_PROFILE);
 const illegal=structuredClone(table);illegal.push({__type__:'cc.RigidBody'});assert.throws(()=>validateScene(Buffer.from(JSON.stringify(illegal)),STACK_PROFILE),/Unsupported/);
 const noCam=structuredClone(table);noCam[11].__type__='cc.Node';assert.throws(()=>validateScene(Buffer.from(JSON.stringify(noCam)),STACK_PROFILE));
 for(const feature of ['light-2d-shadows','particle-gpu','runtime-debug','gameplay-update','physics-3d']){const r=await plan({...baseProfile,selection:{...baseProfile.selection,[feature]:'enable'}});assert.throws(()=>physicalSelection(r,ccConfig,{table,profile:STACK_PROFILE}),/unqualified|findings|conflicts|mismatch/i);}
 const omitted=await plan({...baseProfile,selection:{...baseProfile.selection,'particle-ui':'disable'}});assert.throws(()=>physicalSelection(omitted,ccConfig,{table,profile:STACK_PROFILE}),/not covered|conflict/i);
 await writeFile(join(project,entry),Buffer.concat([dynamic,Buffer.from('// changed')]));
 const stale=await plan(baseProfile);assert.throws(()=>physicalSelection(stale,ccConfig),/findings/);
 await writeFile(join(project,entry),dynamic);
 const snapshot=join(root,'fc2.json');await writeFile(snapshot,JSON.stringify(advisory));
 const scenePath=join(root,'scene.json'),spritePath=join(root,'sprite.rgba');await writeFile(scenePath,native);await writeFile(spritePath,sprite);
 await stageGame({scenePath,spritePath,assets:out,width:640,height:480,profile:STACK_PROFILE,exportRelease:true,featureProfilePath:snapshot,featureTypeScript:ts});
 const physical=JSON.parse(await readFile(join(out,'fc3-receipt.json')));
 assert.equal(physical.cacheKey,advisory.cacheKey);assert.equal(physical.strictConsumerDiagnostics,0);assert.ok(physical.publicExports.includes('AudioSource'));assert.ok(!physical.publicExports.includes('RigidBody'));
 await seal(out,physical);const verified=await loadExport(out);assert.ok([...verified.files.keys()].every(p=>!/editor-debug|debugger|\.map$/.test(p)));
 if(process.env.COCOS_FC7_ARCHIVE){const path=resolve(process.env.COCOS_FC7_ARCHIVE);await cp(out,path,{recursive:true,errorOnExist:true,force:false});}
 const {evidence,screen}=await probe(out,root,physical,ids),report=makeMatrix(evidence);
 console.log('FC7 '+JSON.stringify(evidence));if(process.env.COCOS_FC7_EVIDENCE)await writeFile(process.env.COCOS_FC7_EVIDENCE,JSON.stringify(report,null,2));
 if(process.env.COCOS_FC7_OUTPUT){const output=resolve(process.env.COCOS_FC7_OUTPUT);await mkdir(output,{recursive:true});await cp(out,join(output,'webgl2-release'),{recursive:true,errorOnExist:true,force:false});await writeFile(join(output,'fc7-smoke.json'),JSON.stringify(report,null,2));await writeFile(join(output,'fc7-screenshot.png'),screen);}
});
