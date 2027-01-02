// Synthetic saved project for qualification: real BF3 monolithic comparison
// bytes used only as the normal GD15 source staging; BF6 compiles fresh.
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {fixture} from './bf1-fixture.mjs';
import {canonical,digest} from './bf1-discovery.mjs';
import {plan} from '../content-addressables/ab1-planner.mjs';
import {hash} from '../content-addressables/ab2-archive.mjs';
import {verifyBF3} from './bf3-compiled-build.mjs';
import {stageGame} from '../managed-game/stage.mjs';
import {loadExport} from '../managed-game/export-server.mjs';
export function policyFixture(mode='custom',baseline='bundle-lazy',{conflict=false,distinctRaw=false}={}){
 const {snapshot,request}=fixture(mode),config=request.addressables.config;
 config.profiles[0].engineFeatures={version:1,baseline,overrides:[],bundles:[{bundleId:'levels',overrides:[{feature:'tween',mode:'force-boot'}]},{bundleId:'dlc',overrides:[{feature:'audio',mode:conflict?'strip':'auto'}]}]};
 // No arbitrary gameplay TS or unqualified native managed application code in
 // the normal player fixture. Retain real source type witnesses.
 snapshot.files=snapshot.files.filter(f=>!f.path.endsWith('.ts')&&f.path!=='settings/feature-discovery.json'&&f.path!=='assets/levels/Logic.asset');
 const level=snapshot.files.find(f=>f.path==='assets/levels/Level.scene');level.bytes=Buffer.from(JSON.stringify({...(distinctRaw?{name:'BF6 Level distinct isolated content'}:{}),root:1,nodes:{1:{components:[{type_id:'cc.AudioSource',props:{}}]}}}));
 const settings=snapshot.files.find(f=>f.path==='settings/asset-bundles.json'),doc=JSON.parse(settings.bytes);doc.addressables=config;settings.bytes=Buffer.from(JSON.stringify(doc));request.savedRevision=hash(settings.bytes);
 const inv=request.addressables.inventory;inv.assets=inv.assets.filter(a=>snapshot.files.some(f=>'db://'+f.path===a.url));for(const a of inv.assets){const f=snapshot.files.find(f=>'db://'+f.path===a.url);a.bytes=f.bytes.length;a.sourceSha256=hash(f.bytes);}
 inv.edges=inv.edges.filter(e=>inv.assets.some(a=>a.uuid===e.from)&&inv.assets.some(a=>a.uuid===e.to));inv.excludedScripts=0;request.addressables.sourceFingerprint=digest(inv);
 return {snapshot,request};
}
export async function materialize(root,f){
 const project=join(root,'project');await mkdir(project,{recursive:true});for(const x of f.snapshot.files){const p=join(project,x.path);await mkdir(dirname(p),{recursive:true});await writeFile(p,x.bytes);}
 const path=join(root,'request.json');await writeFile(path,canonical(f.request.addressables));return {project,requestPath:path};
}
export async function looseFixture(out,f,bf3){
 const manifest=JSON.parse(await readFile(join(bf3,'bf3-manifest.json')));await verifyBF3(bf3,manifest.fingerprint);
 const staticRow=manifest.measurements.baseline.find(x=>x.mode==='project-clipped'),engine=await readFile(join(bf3,staticRow.path));await mkdir(out);
 const scenePath=new URL('../managed-game/fixtures/camera.scene.json',import.meta.url);
 const {fileURLToPath}=await import('node:url');
 await stageGame({scenePath:fileURLToPath(scenePath),assets:out,width:640,height:480,profile:'managed-game-webgl-camera-v1',exportRelease:true},async({out:dir})=>{await writeFile(join(dir,'cc.js'),engine);return {exports:{cc:'cc.js'},chunkAliases:{},hasCriticalWarns:false};});
 const r=f.request.addressables,selected=plan(r).catalog,selectedUuids=new Set(selected.assets.map(a=>a.uuid)),rows=[];
 for(const a of r.inventory.assets){const file=f.snapshot.files.find(x=>'db://'+x.path===a.url),keep=selectedUuids.has(a.uuid),artifact=keep?'resources/shared/'+a.sourceSha256+'.bin':null;if(keep){const dest=join(out,artifact);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,file.bytes);}
  rows.push({path:file.path,uuid:a.uuid,bundle:a.bundle,bytes:file.bytes.length,sha256:a.sourceSha256,kind:a.kind,decision:keep?'keep':'prune',artifact,dependencies:r.inventory.edges.filter(e=>e.from===a.uuid).map(e=>e.to)});}
 rows.sort((a,b)=>a.path<b.path?-1:1);const kept=rows.filter(x=>x.decision==='keep'),objects=new Map(kept.map(r=>[r.artifact,r.bytes])),sum=x=>x.reduce((n,r)=>n+r.bytes,0),cacheKey='a'.repeat(64),profileId='bf6-fixture';
 const fc4={version:1,status:'physical-resource-plan',target:'web-webgl2',profileId,cacheKey,scene:'assets/Main.scene',packs:[...new Set(kept.map(x=>x.bundle))],conservative:false,rows,summary:{sourceBytes:sum(rows),retainedBytes:sum(kept),physicalBytes:[...objects.values()].reduce((a,b)=>a+b,0),prunedBytes:sum(rows)-sum(kept),deduplicatedBytes:sum(kept)-[...objects.values()].reduce((a,b)=>a+b,0),sourceCount:rows.length,retainedCount:kept.length,objectCount:objects.size}};
 fc4.fingerprint=hash(Buffer.from(JSON.stringify(fc4)));const fc4Raw=Buffer.from(JSON.stringify(fc4));await writeFile(join(out,'fc4-plan.json'),fc4Raw);
 const alias=kept.map(x=>({uuid:x.uuid,url:'db://'+x.path,bundle:x.bundle,path:x.artifact,bytes:x.bytes,sha256:x.sha256})),aliasRaw=Buffer.from(JSON.stringify(alias));await writeFile(join(out,'resource-manifest.json'),aliasRaw);
 const toolchain={target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',catalogFingerprint:manifest.abi.sourceAbiSha256,mappingSha256:manifest.abi.sourceAbiSha256,compilerSourceSha256:manifest.abi.registrySourceSha256,ccConfigSha256:manifest.abi.registrySourceSha256,engineToolVersion:'1.5.7',typescriptVersion:'5.8.3',flags:manifest.abi.compiler.flags},engineFile={path:'engine/cc.js',bytes:engine.length,sha256:hash(engine)},requested=['core','render-core','renderer-3d'],features=manifest.abi.bootFeatures??['base','2d','3d','ui','custom-pipeline','gfx-webgl2'],publicExports=staticRow.publicExports;
 const fc3={...toolchain,profileId,cacheKey,discoveryFingerprint:r.sourceFingerprint,requested,features,publicExports,engineFile,remoteContent:false};await writeFile(join(out,'fc3-receipt.json'),JSON.stringify(fc3));
 const installed={version:1,abi:'cocos-fc5-installed-v1',enabled:false,profileId,cacheKey,discoveryFingerprint:r.sourceFingerprint,toolchain,capabilities:{logical:requested,compiler:features,exports:publicExports},engine:engineFile,loaders:[],resourceManifestSha256:hash(aliasRaw),resourcePlanSha256:hash(fc4Raw),resources:kept.map(x=>({uuid:x.uuid,source:x.path,bundle:x.bundle,bytes:x.bytes,sha256:x.sha256,dependencies:x.dependencies})).sort((a,b)=>a.uuid<b.uuid?-1:1)};await writeFile(join(out,'fc5-installed.json'),JSON.stringify(installed));
 await writeFile(join(out,'export-server.mjs'),await readFile(new URL('../managed-game/export-server.mjs',import.meta.url)));await writeFile(join(out,'run-web.cmd'),'@echo off\r\nnode export-server.mjs\r\n');
 const files=[];async function walk(dir,prefix=''){for(const e of await readdir(dir,{withFileTypes:true})){const path=prefix+e.name;if(e.isDirectory())await walk(join(dir,e.name),path+'/');else{const b=await readFile(join(dir,e.name));files.push({path,bytes:b.length,sha256:hash(b)});}}}await walk(out);files.sort((a,b)=>a.path<b.path?-1:1);
 const receipt={version:1,target:'webgl2',preset:{id:'release',mode:'Release'},scene_url:'db://assets/Main.scene',feature_profile:{profile_id:profileId,cache_key:cacheKey},source_sha256:r.sourceFingerprint,files,total_bytes:files.reduce((n,x)=>n+x.bytes,0)};
 const raw=Buffer.from(JSON.stringify(receipt));await writeFile(join(out,'export-receipt.json'),raw);await loadExport(out,hash(raw));return hash(raw);
}
