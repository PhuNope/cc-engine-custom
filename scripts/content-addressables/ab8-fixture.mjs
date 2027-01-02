// TEST ONLY: derive nonempty raw boot/lazy/shared/DLC fixture from an
// independently pinned real compiled FC8 WebGL2 export, never user project.
// Rebuild exact FC4/FC5 raw resource metadata. Engine/scene bytes unchanged;
// no claim new user gameplay was compiled or that fixture data is a project.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,dirname} from 'node:path';
import {loadExport} from '../managed-game/export-server.mjs';
import {buildInstalled} from '../managed-game/fc5-contract.mjs';
import {digest as physicalDigest} from '../feature-clipping/physical-selection.mjs';
import {hash,canonical,check} from './ab2-archive.mjs';
import {fixtureRequest} from './ab2-demo.mjs';
const order=(a,b)=>a<b?-1:a>b?1:0;
const id=n=>'ab800000-0000-4000-8000-'+String(n).padStart(12,'0');
const fixture=[
 {n:1,path:'assets/ab8boot.txt',bundle:'main',text:'AB8 boot configuration'},
 {n:2,path:'assets/ab8ui/ui.txt',bundle:'ui',text:'AB8 lazy UI menu'},
 {n:3,path:'assets/ab8levels/level.txt',bundle:'levels',text:'AB8 lazy level data'},
 {n:4,path:'assets/ab8ui/shared.txt',bundle:'ui',text:'AB8 shared table unchanged'},
 {n:5,path:'assets/ab8levels/shared.txt',bundle:'levels',text:'AB8 shared table unchanged'},
 {n:6,path:'assets/ab8dlc/season.txt',bundle:'dlc',text:'AB8 data-only DLC season 1'},
];
export const DLC_ID=id(6)+':';
export async function deriveFixture(root,pin,out){
 const original=await loadExport(root,pin),files=new Map(original.files),receipt=structuredClone(original.receipt);
 const p=JSON.parse(files.get('fc4-plan.json'));check(p.status==='physical-resource-plan','AB8 fixture requires actual FC4 plan');
 const existing=new Set(p.rows.flatMap(r=>[r.uuid,r.path]));check(fixture.every(f=>!existing.has(id(f.n))&&!existing.has(f.path)),'AB8 fixture identities collide');
 for(const f of fixture){const b=Buffer.from(f.text),sha256=hash(b),artifact='resources/shared/'+sha256+'.bin';files.set(artifact,b);p.rows.push({path:f.path,uuid:id(f.n),bundle:f.bundle,bytes:b.length,sha256,kind:'asset',decision:'keep',reason:{kind:'preserved-asset',via:null,root:f.path},artifact,dependencies:[]});}
 p.rows.sort((a,b)=>order(a.path,b.path));// Original pack policy retained; new fixture rows explicitly preserved.
 const kept=p.rows.filter(r=>r.decision==='keep'),objects=new Map(kept.map(r=>[r.sha256,r.bytes])),sum=rows=>rows.reduce((n,r)=>n+r.bytes,0);
 p.summary={sourceBytes:sum(p.rows),retainedBytes:sum(kept),physicalBytes:[...objects.values()].reduce((a,b)=>a+b,0),prunedBytes:sum(p.rows)-sum(kept),deduplicatedBytes:sum(kept)-[...objects.values()].reduce((a,b)=>a+b,0),sourceCount:p.rows.length,retainedCount:kept.length,objectCount:objects.size};
 delete p.fingerprint;p.fingerprint=physicalDigest(p);
 const manifest=kept.map(r=>({uuid:r.uuid,url:'db://'+r.path,bundle:r.bundle,path:r.artifact,bytes:r.bytes,sha256:r.sha256})).sort((a,b)=>order(a.uuid,b.uuid));
 files.set('resource-manifest.json',Buffer.from(JSON.stringify(manifest)));files.set('fc4-plan.json',Buffer.from(JSON.stringify(p)));
 const rows=()=>[...files].sort(([a],[b])=>order(a,b)).map(([path,b])=>({path,bytes:b.length,sha256:hash(b)}));
 const physical=JSON.parse(files.get('fc3-receipt.json')),installed=buildInstalled(physical,p,rows(),hash(files.get('resource-manifest.json')),hash(files.get('fc4-plan.json')));
 files.set('fc5-installed.json',Buffer.from(JSON.stringify(installed)));
 const cfg=JSON.parse(files.get('config.json'));if(installed.enabled){cfg.fc5InstalledSha256=hash(files.get('fc5-installed.json'));files.set('config.json',Buffer.from(JSON.stringify(cfg)));}
 // Distinct synthetic source ID, same original compiler/engine ABI and baked scene.
 receipt.source_sha256=hash(canonical({fixture:'ab8-derived-data-v1',base:pin,rows:p.rows}));
 const context=JSON.parse(files.get('fc6-context.json'));context.sourceSha256=receipt.source_sha256;files.set('fc6-context.json',Buffer.from(JSON.stringify(context)));
 receipt.files=rows();receipt.total_bytes=receipt.files.reduce((n,r)=>n+r.bytes,0);
 await mkdir(out);for(const [path,b] of files){await mkdir(dirname(join(out,path)),{recursive:true});await writeFile(join(out,path),b,{flag:'wx'});}
 const raw=Buffer.from(JSON.stringify(receipt)),sourcePin=hash(raw);await writeFile(join(out,'export-receipt.json'),raw,{flag:'wx'});
 const verified=await loadExport(out,sourcePin);check(verified.files.get('engine/cc.js').equals(original.files.get('engine/cc.js'))&&verified.files.get('scene.json').equals(original.files.get('scene.json')),'AB8 changed compiled engine/scene');
 await loadExport(root,pin);return{sealed:verified,pin:sourcePin,basePin:pin};
}
export function requestFixture(sealed,mode){
 const r=fixtureRequest(sealed,mode),p=r.config.profiles[0];p.packageId='ab8-fixture';p.id='ab8';r.config.selected=p.id;r.profileId=p.id;
 p.archiveGroups=mode==='custom'?[{id:'frontend',bundleIds:['main','ui']}]:[];
 r.config.entries=fixture.map(f=>({uuid:id(f.n),kind:'text',address:f.bundle+'/'+f.path.split('/').at(-1).split('.')[0],labels:[f.bundle]})).sort((a,b)=>order(a.uuid,b.uuid));
 return r;
}
