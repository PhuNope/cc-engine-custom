import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {join,dirname,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {planResources,nativeArtifact} from './resource-plan.mjs';
import {hash,digest} from './physical-selection.mjs';
import {loadExport,serveExport} from '../managed-game/export-server.mjs';
const require=createRequire(import.meta.url),ts=require(process.env.COCOS_FEATURE_TYPESCRIPT);
const {legacyUuid}=require('./project-feature-plan.cjs'),{fullProject}=require('./full-project-discovery.cjs'),{evaluateProfile}=require('./feature-profiles.cjs');
const profile={version:1,id:'fc4',label:'FC4',target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',template:'custom',quality:{tier:'medium',renderScalePercent:100,particleBudget:1024,textureBudgetMiB:256},selection:{}};
const uuid=p=>legacyUuid('db://'+p);
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGPQiNoCAAHkATfgdGTkAAAAAElFTkSuQmCC','base64');
const unusedPng=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGO4JCcHAALUAQ+xlY3RAAAAAElFTkSuQmCC','base64');
const scene=props=>JSON.stringify({root:1,nodes:{1:{components:[{type_id:'cc.Camera',enabled:true,props}]}}});
const files=()=>[
 ['assets/main.scene',scene({sprite:{t:'asset',v:uuid('assets/live.png')}})],
 ['assets/unused.scene',scene({})],['assets/live.png',png],['assets/alias.png',png],
 ['assets/unneeded.png',unusedPng],
 ['assets/live.fnt','info face="FC4" size=16\npage id=0 file="live-page.png"\nchars count=1\nchar id=65 x=0 y=0 width=1 height=1\n'],
 ['assets/live-page.png',png],['assets/unused.fnt','info face="Unused" size=16\npage id=0 file="unused-page.png"\n'],['assets/unused-page.png',unusedPng],
 ['assets/keep.chunk','// preserved shader chunk\n'],['assets/drop.chunk','// unreferenced shader chunk\n'],
 ['assets/extra/readme.txt','explicit extra pack'],
 ['settings/feature-discovery.json',JSON.stringify({version:1,preserveAssets:['assets/alias.png','assets/live.fnt','assets/keep.chunk']})],
 ['settings/asset-bundles.json',JSON.stringify({version:1,main_dependencies:[],bundles:[{id:'extra',root:{uuid:uuid('assets/extra'),url:'db://assets/extra'},dependencies:[]}]})],
 ['settings/project.json',JSON.stringify({export_presets:{presets:[{id:'selected',scene_uuid:uuid('assets/main.scene')},{id:'other',scene_uuid:uuid('assets/unused.scene')}]}})]
];
function fixture(rows=files(),packs=[],edges=[]){
 const snapshot={target:'web-webgl2',files:rows.map(([path,bytes])=>({path,bytes:Buffer.from(bytes)}))};
 const report=fullProject(snapshot,ts);
 const policy=rows.find(([path])=>path==='settings/feature-preserve.json');
 const advisory=evaluateProfile(profile,report,policy?JSON.parse(policy[1]):{});
 assert.equal(advisory.discovery.openFindings,0,JSON.stringify(report.issues));
 const request={profile,scene:'assets/main.scene',assets:snapshot.files.filter(f=>f.path.startsWith('assets/')&&!f.path.endsWith('.meta')).map(f=>({path:f.path,uuid:uuid(f.path),bytes:f.bytes.length,bundle:f.path.startsWith('assets/extra/')?'extra':'main'})),packs,edges};
 return {snapshot,report,advisory,request,plan:()=>planResources(snapshot,report,advisory,request,ts)};
}
test('FC4 actual captured roots prune unused assets and retain font pages, shader source and identical object aliases',()=>{
 const f=fixture(),p=f.plan(),m=new Map(p.rows.map(r=>[r.path,r]));
 for(const name of ['main.scene','live.png','alias.png','live.fnt','live-page.png','keep.chunk'])assert.equal(m.get('assets/'+name).decision,'keep',name);
 for(const name of ['unused.scene','unneeded.png','unused.fnt','unused-page.png','drop.chunk','extra/readme.txt'])assert.equal(m.get('assets/'+name).decision,'prune',name);
 assert.equal(m.get('assets/live-page.png').kind,'font-page');assert.equal(m.get('assets/live-page.png').reason.kind,'font-page');
 assert.equal(m.get('assets/live.png').artifact,m.get('assets/alias.png').artifact);
 assert.equal(p.summary.deduplicatedBytes,2*png.length);assert.ok(p.summary.prunedBytes>0);
 assert.equal(p.summary.physicalBytes,p.summary.sourceBytes-p.summary.prunedBytes-p.summary.deduplicatedBytes);
 assert.deepEqual(p,f.plan());
 const extra=fixture(files(),['extra'],[{from:'assets/main.scene',to:'assets/drop.chunk'}]).plan();
 assert.equal(extra.rows.find(r=>r.path==='assets/extra/readme.txt').reason.kind,'explicit-pack');
 assert.equal(extra.rows.find(r=>r.path==='assets/drop.chunk').decision,'keep');
});
test('FC4 checked preserve review is conservative, native disguised bytes reject, identity and source drift refuse',()=>{
 const rows=files();rows.push(['assets/unknown.bin',Buffer.from('opaque')],['settings/feature-preserve.json',JSON.stringify({version:1,enable:[],disable:[],preserve:[],reviews:[{source:'assets/unknown.bin',sha256:hash('opaque'),reason:'Dynamic resource lookup reviewed',features:['content']}]})]);
 const p=fixture(rows).plan();assert.equal(p.conservative,true);assert.equal(p.summary.prunedBytes,0);
 const f=fixture();f.request.assets[0].uuid='00000000-0000-0000-0000-000000000000';assert.throws(f.plan,/identity/);
 const mismatch=fixture();mismatch.request.assets.pop();assert.throws(mismatch.plan,/inventory/);
 const bytes=fixture();bytes.snapshot.files.find(f=>f.path==='assets/live.png').bytes=Buffer.alloc(png.length);assert.throws(bytes.plan,/drift/);
 const native=files();native.find(([p])=>p==='assets/live.png')[1]=Buffer.from([0,97,115,109,1,0,0,0]);assert.throws(()=>fixture(native).plan(),/native\/JSB\/WASM/);
 for(const [name,b] of [['x.dll',Buffer.alloc(1)],['x.png',Buffer.from('MZ')],['x.bin',Buffer.from([0x7f,69,76,70])]])assert.ok(nativeArtifact(name,b));
});
test('FC4 exact project CLI binds current FC2 key; sealed physical objects stream only verified ranges and reject resealed alias tampering',async t=>{
 const root=await mkdtemp(join(tmpdir(),'fc4-physical-'));t.after(()=>rm(root,{recursive:true,force:true}));
 const project=join(root,'project'),f=fixture();
 for(const row of f.snapshot.files){const path=join(project,row.path);await mkdir(dirname(path),{recursive:true});await writeFile(path,row.bytes);}
 const cmd=fileURLToPath(new URL('./plan-project-cli.mjs',import.meta.url));
 const profileFile=join(root,'profile.json'),requestFile=join(root,'request.json');await writeFile(profileFile,JSON.stringify(profile));await writeFile(requestFile,JSON.stringify(f.request));
 const run=(...args)=>spawnSync(process.execPath,[cmd,...args],{encoding:'utf8',timeout:120000,maxBuffer:8*1024*1024});
 const first=run('--profile',project,process.env.COCOS_FEATURE_TYPESCRIPT,profileFile);assert.equal(first.status,0,first.stderr);
 const a=JSON.parse(first.stdout);
 const rr=run('--resources',project,process.env.COCOS_FEATURE_TYPESCRIPT,requestFile,a.cacheKey);assert.equal(rr.status,0,rr.stderr);
 const p=JSON.parse(rr.stdout);assert.equal(p.cacheKey,a.cacheKey);assert.equal(p.summary.physicalBytes,f.plan().summary.physicalBytes);
 const out=join(root,'out');await mkdir(out);
 const physical=new Map(['index.html','game-entry.mjs','config.json','scene.json','export-server.mjs','run-web.cmd'].map(n=>[n,Buffer.from('fixture')]));
 const retained=p.rows.filter(r=>r.decision==='keep'),aliases=retained.map(r=>({uuid:r.uuid,url:'db://'+r.path,bundle:r.bundle,path:r.artifact,bytes:r.bytes,sha256:r.sha256}));
 for(const r of retained)physical.set(r.artifact,await readFile(join(project,r.path)));
 physical.set('fc4-plan.json',Buffer.from(rr.stdout.trim()));physical.set('resource-manifest.json',Buffer.from(JSON.stringify(aliases)));
 const seal=async()=>{const files=[];for(const [path,b] of [...physical].sort(([a],[b])=>a<b?-1:1)){await mkdir(dirname(join(out,path)),{recursive:true});await writeFile(join(out,path),b);files.push({path,bytes:b.length,sha256:hash(b)});}await writeFile(join(out,'export-receipt.json'),JSON.stringify({version:1,target:'webgl2',scene_url:'db://assets/main.scene',feature_profile:{profile_id:profile.id,cache_key:a.cacheKey},files,total_bytes:files.reduce((n,x)=>n+x.bytes,0)}));};
 await seal();const loaded=await loadExport(out);assert.equal([...loaded.files.keys()].filter(p=>p.startsWith('resources/')).length,p.summary.objectCount);
 const service=await serveExport(out);try{
  const path=aliases.find(a=>a.url==='db://assets/live.png').path;
  const partial=await fetch(service.url+path,{headers:{Range:'bytes=0-7'}});assert.equal(partial.status,206);assert.equal(partial.headers.get('content-range'),'bytes 0-7/'+png.length);assert.deepEqual(Buffer.from(await partial.arrayBuffer()),png.subarray(0,8));
  assert.equal((await fetch(service.url+path,{headers:{Range:'bytes=0-100000'}})).status,416);
  assert.equal((await fetch(service.url+'resources/shared/'+'0'.repeat(64)+'.bin')).status,404);
 }finally{await new Promise(r=>service.server.close(r));}
 // Even when the outer unsigned inventory is resealed, a mismatched alias
 // cannot pass the inner checked plan. No source or pruned object is served.
 aliases[0].sha256='0'.repeat(64);physical.set('resource-manifest.json',Buffer.from(JSON.stringify(aliases)));await seal();await assert.rejects(loadExport(out),/alias mismatch/);
 await writeFile(join(project,'assets','unneeded.png'),png);
 assert.notEqual(run('--resources',project,process.env.COCOS_FEATURE_TYPESCRIPT,requestFile,a.cacheKey).status,0);
});

test('FC5 local future package declaration preserves explicit roots and feature demand without claiming remote authentication',()=>{
 const rows=files();rows.push(['settings/feature-future-content.json',JSON.stringify({version:1,packages:[{id:'future',assets:['assets/unneeded.png'],features:['audio']}]})]);
 const f=fixture(rows),p=f.plan();
 assert.ok(f.advisory.inputs.preserve.includes('remote-content'));assert.ok(f.advisory.inputs.preserve.includes('audio'));
 assert.equal(p.conservative,false);assert.equal(p.rows.find(r=>r.path==='assets/unneeded.png').reason.kind,'future-content');
 assert.equal(p.rows.find(r=>r.path==='assets/drop.chunk').decision,'prune');
 const r=p.rows.find(r=>r.path==='assets/live.fnt');assert.ok(r.dependencies.includes(uuid('assets/live-page.png')));
});

test('AB1 versioned bundle settings preserve an explicit addressable even without selected pack',()=>{
 const rows=files(),b=JSON.parse(rows.find(([p])=>p==='settings/asset-bundles.json')[1]);
 const meta=require('../content-addressables/ab1-config.cjs').defaults();
 meta.entries.push({uuid:uuid('assets/unneeded.png'),kind:'texture',address:'ui/unused',labels:['ui']});
 rows.find(([p])=>p==='settings/asset-bundles.json')[1]=JSON.stringify({...b,version:2,addressables:meta});
 const f=fixture(rows),p=f.plan(),kept=p.rows.find(r=>r.path==='assets/unneeded.png');
 assert.equal(kept.decision,'keep');assert.equal(kept.reason.kind,'addressable-entry');
 assert.equal(p.rows.find(r=>r.path==='assets/drop.chunk').decision,'prune');
 meta.entries[0].uuid='00000000-0000-4000-8000-000000000099';
 rows.find(([p])=>p==='settings/asset-bundles.json')[1]=JSON.stringify({...b,version:2,addressables:meta});
 assert.throws(()=>fixture(rows),/missing|openFindings|reference|Expected values/i);
});
