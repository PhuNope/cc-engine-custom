// BF6 packed player assembly from verified BF3/BF4 installed output and
// existing AB2 content. No ordinary cc.js import or executable update route.
import {readFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonical,hash,check} from '../content-addressables/ab2-archive.mjs';
import {verifySaved} from './bf4-qualify-cli.mjs';
import {createBinding} from './bf5-binding-cli.mjs';
import {graphicsFixtureEffect} from './bf4-graphics-effect.mjs';
const here=dirname(fileURLToPath(import.meta.url)),sha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function edit(text,a,b){check(text.split(a).length===2,'BF6 trusted shell anchor differs '+a.slice(0,50));return text.replace(a,b);}
export async function applyBF6(files,cfg,{installed,installedPin,archive,archivePin,plan,compiled,policy,savedRevision}){
 check(plan.bf6?.status==='policy-checked'&&compiled.pins.bf2Fingerprint===plan.fingerprint&&sha(savedRevision)&&plan.pins.savedRevision===savedRevision,'BF6 exact saved source plan required');
 check(canonical(plan.bf6.baseline).equals(canonical(policy.baseline)),'BF6 baseline mismatch');
 const r=await verifySaved(installed,installedPin),binding=await createBinding(installed,installedPin,archive,archivePin),m=JSON.parse(await readFile(join(installed,'bf4-admission.json')));
 check(r.bf3Fingerprint===compiled.fingerprint&&m.compiledAbiSha256===compiled.abi.compiledAbiSha256&&binding.binding.compiledAbiSha256===m.compiledAbiSha256,'BF6 compiled admission mismatch');
 check(files.has('engine/cc.js')&&files.has('game-entry.mjs'),'BF6 expected normal managed shell');
 for(const p of [...files.keys()])if(p.startsWith('engine/')||p.startsWith('ab6-'))files.delete(p);
 delete cfg.ab6;delete cfg.fc5InstalledSha256;
 for(const f of m.files){const b=await readFile(join(installed,f.path));check(b.length===f.bytes&&hash(b)===f.sha256,'BF6 executable drift');files.set(f.path,b);}
 for(const n of ['bf4-admission.json','bf4-runtime.mjs'])files.set(n,await readFile(join(installed,n)));
 files.set('bf5-binding.json',binding.raw);files.set('bf5-addressables.mjs',Buffer.from(edit(await readFile(join(here,'bf5-addressables.mjs'),'utf8'),"'../content-addressables/ab0-wire.mjs'","'./ab0-wire.mjs'")));
 const boot=m.chunks.find(c=>c.id==='boot');cfg.entry='/'+boot.entry;let graphicsSha256=null;
 if(m.featureOwners.some(f=>f.id==='graphics')){check(files.has('camera-pipeline.mjs')&&files.has('builtin.mjs'),'BF6 Graphics requires managed Builtin camera');const b=canonical(await graphicsFixtureEffect(resolve(here,'../..')));files.set('bf6-graphics.json',b);graphicsSha256=hash(b);}
 const summary={version:1,status:'saved-engine-features-player',baseline:policy.baseline,policySha256:hash(canonical(policy)),savedRevision,bf2Fingerprint:plan.fingerprint,bf3Fingerprint:compiled.fingerprint,compiledAbiSha256:m.compiledAbiSha256,admissionSha256:r.admissionSha256,bindingSha256:binding.pin,archiveAbi:binding.binding.archiveAbi,graphicsSha256,bootBytes:m.files.filter(f=>boot.files.includes(f.path)).reduce((n,f)=>n+f.bytes,0),totalEngineBytes:m.files.reduce((n,f)=>n+f.bytes,0),bootFiles:boot.files.length,engineFiles:m.files.length,remoteExecutableAllowed:false,playerBuildQualified:false};
 cfg.bf6=summary;
 let entry=files.get('game-entry.mjs').toString('utf8');
 entry=edit(entry,'let archivedPackage;','let archivedPackage, bf6Provider, bf6Registry, bf6Graphics;');
 entry=edit(entry,'archivedPackage=new ResourcePackage(provider);','bf6Provider=provider; archivedPackage=new ResourcePackage(provider);');
 entry=edit(entry,"for(const row of policies.filter(p=>p.activation==='boot'))bootLeases.push(await archivedPackage.LoadBundle(row.bundleId));","// BF6 boot leases are admitted after verified Engine initialization.");
 entry=edit(entry,'cc = await import(config.entry);',`const {RuntimeFeatureRegistry}=await import('/bf4-runtime.mjs');
    bf6Registry=await RuntimeFeatureRegistry.Open({base:location.origin+'/',expectedManifestSha256:config.bf6.admissionSha256,expectedCompiledAbi:config.bf6.compiledAbiSha256});
    cc=await bf6Registry.Boot();globalThis.__BF6_CC=cc;
    if(config.bf6.graphicsSha256){const {sha256}=await import('/ab3-metadata.mjs');const b=new Uint8Array(await(await fetch('/bf6-graphics.json')).arrayBuffer());if(await sha256(b)!==config.bf6.graphicsSha256)throw Error('BF6 Graphics effect digest');bf6Graphics=JSON.parse(new TextDecoder().decode(b));globalThis.__BF6_GRAPHICS=bf6Graphics.effect;}`);
 entry=edit(entry,"if(archivedPackage?.Describe().catalog.assets.some(a=>a.type.startsWith('source:native-')||a.type.startsWith('source:imported-')))archivedPackage.BindNative(cc,new URL('/content/native-import',location.href).href);",`if(bf6Graphics){const effect=cc.EffectAsset.get(bf6Graphics.material.effectName);if(!effect)throw Error('BF6 Graphics effect missing');const material=new cc.Material();material.initialize({effectAsset:effect,technique:0});cc.builtinResMgr.addAsset(bf6Graphics.material.key,material);}
    await bf6Registry.CompleteBoot();
    const {AddressableFeatureAdmission}=await import('/bf5-addressables.mjs');
    const bindingBytes=new Uint8Array(await(await fetch('/bf5-binding.json')).arrayBuffer());
    const admission=await AddressableFeatureAdmission.Open({registry:bf6Registry,provider:bf6Provider,cc,bindingBytes,expectedBindingSha256:config.bf6.bindingSha256});
    archivedPackage.BindNative(cc,new URL('/content/native-import',location.href).href,{featureAdmission:admission});
    for(const row of archivedPackage.Describe().receipt.bundlePolicies.filter(p=>p.activation==='boot'))bootLeases.push(await archivedPackage.LoadBundle(row.bundleId));
    await bf6Registry.AdmitBundle({bundleId:'startup',compiledAbiSha256:config.bf6.compiledAbiSha256});`);
 files.set('game-entry.mjs',Buffer.from(entry));
 if(files.has('builtin.mjs'))files.set('builtin.mjs',Buffer.from(edit(files.get('builtin.mjs').toString('utf8'),"import * as cc from './engine/cc.js';",'const cc=globalThis.__BF6_CC;')));
 if(files.has('camera-pipeline.mjs'))files.set('camera-pipeline.mjs',Buffer.from(edit(files.get('camera-pipeline.mjs').toString('utf8'),'await initBuiltin(cc, design, effects, layout);','await initBuiltin(cc, design, globalThis.__BF6_GRAPHICS?[...effects,globalThis.__BF6_GRAPHICS]:effects, layout);')));
 return summary;
}
export function verifyBF6Player(files,cfg,receipt,catalog){
 const b=cfg.bf6;check(b?.version===1&&b.status==='saved-engine-features-player'&&['full-engine','project-clipped','bundle-lazy'].includes(b.baseline)&&b.remoteExecutableAllowed===false&&b.playerBuildQualified===false&&catalog.abi===b.archiveAbi&&!cfg.ab6&&!files.has('engine/cc.js'),'BF6 installed player scope');
 for(const k of ['policySha256','savedRevision','bf2Fingerprint','bf3Fingerprint','compiledAbiSha256','admissionSha256','bindingSha256','archiveAbi'])check(sha(b[k]),'BF6 invalid pin '+k);
 const raw=files.get('bf4-admission.json'),bindingRaw=files.get('bf5-binding.json');check(raw&&bindingRaw&&hash(raw)===b.admissionSha256&&hash(bindingRaw)===b.bindingSha256,'BF6 admission/binding bytes');
 const m=JSON.parse(raw),p=JSON.parse(bindingRaw),boot=m.chunks.find(c=>c.id==='boot');
 check(m.compiledAbiSha256===b.compiledAbiSha256&&m.bf3Fingerprint===b.bf3Fingerprint&&p.archiveReceiptSha256===receipt.archiveReceiptSha256&&p.admissionSha256===b.admissionSha256&&p.compiledAbiSha256===b.compiledAbiSha256&&p.archiveAbi===b.archiveAbi&&cfg.entry==='/'+boot.entry,'BF6 cross-pin mismatch');
 check(m.files.length===b.engineFiles&&boot.files.length===b.bootFiles&&m.files.reduce((n,f)=>n+f.bytes,0)===b.totalEngineBytes&&m.files.filter(f=>boot.files.includes(f.path)).reduce((n,f)=>n+f.bytes,0)===b.bootBytes,'BF6 executable metrics');
 const expected=new Set(m.files.map(f=>f.path));check([...files].filter(([k])=>k.startsWith('engine/')).length===expected.size,'BF6 executable inventory');
 for(const f of m.files)check(files.get(f.path)?.length===f.bytes&&hash(files.get(f.path))===f.sha256,'BF6 executable file pin '+f.path);
 check(b.graphicsSha256===null?!files.has('bf6-graphics.json'):sha(b.graphicsSha256)&&hash(files.get('bf6-graphics.json'))===b.graphicsSha256,'BF6 Graphics resource pin');
 return b;
}
