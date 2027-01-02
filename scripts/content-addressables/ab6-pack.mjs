// Offline host signer and data-only generation builder. No external publish,
// no private-key transfer, no executable updates.
import {lstat,readFile,writeFile,mkdir,readdir,rm,realpath,mkdtemp,rename} from 'node:fs/promises';
import {join,resolve,isAbsolute,dirname,basename,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPrivateKey,createPublicKey,sign} from 'node:crypto';
import {verifyBuild} from './ab5-build.mjs';
import {verifyPlayer} from './ab4-player.mjs';
import {packageSnapshot} from './ab3-serve.mjs';
import {admitMetadata,validateFull} from './ab3-metadata.mjs';
import {stagePackage} from './ab2-package.mjs';
import {hash,canonical} from './ab2-archive.mjs';
import {parseCanonical,LIMITS} from './ab0-contract.mjs';
import {DOMAIN,MAX_GENERATION,check,sha,bytes,compareArchives,validateTransition,validateCompatibility,validateManifest,validateChangedBytes,signaturePayload,authenticate} from './ab6-contract.mjs';
export async function inspectPackage(root,pin){
 const s=await packageSnapshot(root,pin),f=s.files;
 const meta=await admitMetadata(f.get('ab2-receipt.json'),f.get('catalog.json'),f.get('pins.json'),pin),groups=new Map();
 for(const a of meta.catalog.archives){const p=meta.pins.archives.find(x=>x.id===a.id),b=f.get(a.alias),v=await validateFull(meta,a,p,b);groups.set(a.id,new Map(v.index.objects.map(o=>[o.id,{id:o.id,kind:o.kind,owners:o.owners,bytes:b.subarray(o.offset,o.offset+o.encodedLength),identity:'existing:'+o.id}])));}
 return {meta,groups,files:f};
}
function objects(pkg){const all=new Map();for(const a of pkg.meta.receipt.assets)all.set(a.id,pkg.groups.get(a.archiveId).get(a.objectId).bytes);return all;}
const sorted=xs=>[...new Set(xs)].sort();
function same(a,b){return canonical(a).equals(canonical(b));}
export async function makeGeneration(previousRoot,previousPin,request,dest,{signal}={}){
 const prev=await inspectPackage(previousRoot,previousPin),m=prev.meta;
 check(request&&Object.keys(request).sort().join(',')==='changes,generation,version'&&request.version===1&&Number.isSafeInteger(request.generation)&&request.generation>m.catalog.generation&&Array.isArray(request.changes)&&request.changes.length>0,'generation request');
 const catalog=structuredClone(m.catalog),receipt=structuredClone(m.receipt),groups=prev.groups;catalog.generation=request.generation;
 const ids=new Set(),changed=[];
 for(const c of request.changes){
  check(c&&Object.keys(c).sort().join(',')==='bytes,id,path'&&typeof c.id==='string'&&!ids.has(c.id)&&Buffer.isBuffer(c.bytes)&&c.bytes.length<=16*1024*1024,'changed row');ids.add(c.id);
  const a=catalog.assets.find(a=>a.id===c.id),route=receipt.assets.find(a=>a.id===c.id);check(a&&route,'unknown asset');
  validateChangedBytes({changes:[{id:c.id,path:c.path}]},{catalog:{assets:[a]}},new Map([[c.id,c.bytes]]),['content','audio','text-core']);
  const g=groups.get(route.archiveId),old=g.get(route.objectId),id=hash(c.bytes);check(id!==a.objectId,'unchanged content');
  const existing=g.get(id);check(!existing||existing.kind==='raw'&&receipt.assets.filter(x=>x.archiveId===route.archiveId&&x.objectId===id).every(x=>catalog.assets.find(y=>y.id===x.id)?.type===a.type),'incompatible equal updated object');
  if(existing)existing.owners=sorted([...existing.owners,...old.owners]);else g.set(id,{id,kind:'raw',owners:old.owners.slice(),identity:'updated:'+id,bytes:c.bytes});
  route.objectId=id;a.objectId=id;changed.push({id:c.id,path:c.path,sha256:id});
 }
 // Remove only objects with no remaining catalog/runtime/marker route.
 for(const [archive,g] of groups)for(const [id] of g)if(!receipt.assets.some(a=>a.archiveId===archive&&a.objectId===id)&&!receipt.runtime.some(a=>a.archiveId===archive&&a.objectId===id)&&!receipt.markers.some(a=>a.archiveId===archive&&a.objectId===id))g.delete(id);
 const sourceFingerprint=hash(canonical({previous:m.receipt.sourceFingerprint,changes:changed,generation:catalog.generation})),planFingerprint=hash(canonical({previous:m.receipt.planFingerprint,changes:changed,generation:catalog.generation}));
 const admission={catalog,groups,bundlePolicies:receipt.bundlePolicies,assets:receipt.assets,runtime:receipt.runtime,markers:receipt.markers,sourceReceiptSha256:receipt.sourceReceiptSha256,sourceFingerprint,planFingerprint};
 const v=await stagePackage(dest,admission,{signal});return {pin:v.receiptSha256,changes:changed.sort((a,b)=>a.id<b.id?-1:1)};
}
async function plain(p,max){const s=await lstat(p);check(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'invalid signing input');const b=await readFile(p);check(b.length===s.size,'input changed');return b;}
export async function signUpdate({baseRoot,basePin,previousRoot,previousPin,candidateRoot,candidatePin,compatibility,changes,publisher,channel,sequence,privateKey,output}){
 const base=(await inspectPackage(baseRoot,basePin)).meta,old=(await inspectPackage(previousRoot,previousPin)).meta,next=await inspectPackage(candidateRoot,candidatePin),n=next.meta;
 const logical=await validateCompatibility(compatibility,base);validateTransition(base,old,n);
 const key=createPrivateKey(privateKey),pub=createPublicKey(key).export({format:'der',type:'spki'});check(key.asymmetricKeyType==='ed25519','Ed25519 key required');
 const m={version:1,domain:DOMAIN,publisher,channel,sequence,generation:n.catalog.generation,baseReceiptSha256:basePin,previousReceiptSha256:previousPin,nextReceiptSha256:candidatePin,packageId:n.catalog.packageId,abi:base.catalog.abi,catalogSha256:n.receipt.catalogSha256,pinsSha256:n.receipt.pinsSha256,archives:compareArchives(old,n),changes};
 validateManifest(m,base,old,n,logical);validateChangedBytes(m,n,objects(next),logical);
 const raw=bytes(m),e={version:1,algorithm:'Ed25519',publisher,channel,sequence,keyId:hash(pub),manifestSha256:hash(raw),manifestBytes:raw.length};e.signature=sign(null,signaturePayload(e),key).toString('base64');
 check((await lstat(output)).isDirectory()&&!(await lstat(output)).isSymbolicLink()&&(await readdir(output)).length===0,'signed output needs new empty stage');
 // Every file is immutable; reuse by exact prior pin never duplicated.
 for(const name of ['ab2-receipt.json','catalog.json','pins.json'])await writeFile(join(output,name),next.files.get(name),{flag:'wx'});
 for(const a of m.archives)if(!a.reuse)await writeFile(join(output,a.alias),next.files.get(a.alias),{flag:'wx'});
 await writeFile(join(output,'manifest.json'),raw,{flag:'wx'});await writeFile(join(output,'signature.json'),bytes(e),{flag:'wx'});
 const trust={version:1,publisher,channel,minimumSequence:1,keys:[{keyId:e.keyId,spki:pub.toString('base64')}]};
 await verifySignedUpdate(output,base,old,compatibility,trust);
 return {manifest:m,envelope:e,trust,downloadBytes:m.archives.filter(x=>!x.reuse).reduce((n,a)=>n+a.bytes,0)};
}
export async function verifySignedUpdate(root,base,old,compatibility,trust){
 const raw=await plain(join(root,'manifest.json'),LIMITS.index),sig=await plain(join(root,'signature.json'),4096),{manifest:m}=await authenticate(raw,sig,trust);
 const parts=[];for(const n of ['ab2-receipt.json','catalog.json','pins.json'])parts.push(await plain(join(root,n),LIMITS.index));
 const next=await admitMetadata(...parts,m.nextReceiptSha256),logical=await validateCompatibility(compatibility,base);validateManifest(m,base,old,next,logical);
 const expected=['manifest.json','signature.json','ab2-receipt.json','catalog.json','pins.json',...m.archives.filter(a=>!a.reuse).map(a=>a.alias)].sort();check(same((await readdir(root)).sort(),expected),'unexpected patch files');
 for(const a of m.archives.filter(a=>!a.reuse)){const b=await plain(join(root,a.alias),a.bytes);await validateFull(next,next.routes.get(a.id),next.pins.archives.find(x=>x.id===a.id),b);}
 return m;
}
// Explicit immutable retained version, staged and verified from exact
// AB5 receipt. No delete/replace of a previous version.
async function publishNew(output,operation){
 check(isAbsolute(output)&&/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(basename(output)),'safe new output');
 const parent=await realpath(dirname(output)),dest=join(parent,basename(output)),lock=dest+'.ab6-lock';await mkdir(lock);let stage,moved=false;
 try{try{await lstat(dest);throw Error('AB6 output already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
  stage=await mkdtemp(join(parent,'.ab6-stage-'));const result=await operation(stage);try{await lstat(dest);throw Error('AB6 output appeared');}catch(e){if(e.code!=='ENOENT')throw e;}
  await rename(stage,dest);moved=true;return result;
 }finally{if(stage&&!moved)await rm(stage,{recursive:true,force:true});await rm(lock,{recursive:true});}
}
function outside(a,b){const r=relative(a,b);return r==='..'||r.startsWith('..'+sep)||isAbsolute(r);}
export async function retainBuild(root,pin,output){
 const source=await realpath(root),dest=join(await realpath(dirname(output)),basename(output));check(outside(source,dest)&&outside(dest,source),'retained output overlaps source');
 const verified=await verifyBuild(source,pin);return publishNew(output,async stage=>{
  const files=new Map();
  if(verified.report.kind==='player'){
   const player=await verifyPlayer(join(source,'game'),verified.report.playerReceiptSha256);
   for(const [name,b] of player.files)files.set('game/'+name,b);files.set('game/ab4-player.json',await plain(join(source,'game','ab4-player.json'),LIMITS.index));
  }else{const pkg=await packageSnapshot(verified.content,verified.report.archiveReceiptSha256);for(const [name,b] of pkg.files)files.set('content/'+name,b);}
  files.set('ab5-report.json',await plain(join(source,'ab5-report.json'),LIMITS.index));
  for(const [name,b] of files){await mkdir(dirname(join(stage,name)),{recursive:true});await writeFile(join(stage,name),b,{flag:'wx'});}
  await verifyBuild(stage,pin);await verifyBuild(source,pin);return {reportSha256:pin,report:verified.report};
 });
}
export async function signBuilds({baseRoot,basePin,previousRoot,previousPin,candidateRoot,candidatePin,requestFile,keyFile,output}){
 const b=await verifyBuild(baseRoot,basePin),p=await verifyBuild(previousRoot,previousPin),c=await verifyBuild(candidateRoot,candidatePin);
 check(b.report.kind==='player','installed base must be a player');
 const v=await verifyPlayer(join(baseRoot,'game'),b.report.playerReceiptSha256),cfg=JSON.parse(v.files.get('config.json'));
 check(cfg.ab4.persistData!==false,'AB7 signed update requires persistent IndexedDB');check(cfg.ab6,'NEW_APP_REQUIRED: rebuild base with AB6 runtime');
 const request=parseCanonical(await plain(requestFile,LIMITS.index));check(Object.keys(request).sort().join(',')==='changes,channel,publisher,sequence','sign request schema');
 const dest=join(await realpath(dirname(output)),basename(output));
 for(const r of [baseRoot,previousRoot,candidateRoot]){const real=await realpath(r);check(outside(real,dest)&&outside(dest,real),'signed output overlaps input');}
 const key=await plain(keyFile,8192);
 const result=await publishNew(output,stage=>signUpdate({baseRoot:b.content,basePin:b.report.archiveReceiptSha256,previousRoot:p.content,previousPin:p.report.archiveReceiptSha256,candidateRoot:c.content,candidatePin:c.report.archiveReceiptSha256,compatibility:cfg.ab6,changes:request.changes,publisher:request.publisher,channel:request.channel,sequence:request.sequence,privateKey:key,output:stage}));
 await verifySignedUpdate(output,(await inspectPackage(b.content,b.report.archiveReceiptSha256)).meta,(await inspectPackage(p.content,p.report.archiveReceiptSha256)).meta,cfg.ab6,result.trust);return result;
}
// Directly built raw-content generation, exact installed AB5 player witness.
export async function signContent({baseRoot,basePin,previousRoot,previousPin,candidateRoot,candidatePin,requestFile,keyFile,output}){
 const b=await verifyBuild(baseRoot,basePin);check(b.report.kind==='player','installed base must be player');
 const v=await verifyPlayer(join(baseRoot,'game'),b.report.playerReceiptSha256),cfg=JSON.parse(v.files.get('config.json'));check(cfg.ab4.persistData!==false,'AB7 signed update requires persistent IndexedDB');check(cfg.ab6,'NEW_APP_REQUIRED: rebuild with AB6 runtime');
 const request=parseCanonical(await plain(requestFile,LIMITS.index));check(Object.keys(request).sort().join(',')==='changes,channel,publisher,sequence','sign request schema');
 const dest=join(await realpath(dirname(output)),basename(output));for(const r of [baseRoot,previousRoot,candidateRoot]){const real=await realpath(r);check(outside(real,dest)&&outside(dest,real),'signed output overlaps input');}
 const key=await plain(keyFile,8192);const result=await publishNew(output,stage=>signUpdate({baseRoot:b.content,basePin:b.report.archiveReceiptSha256,previousRoot,previousPin,candidateRoot,candidatePin,compatibility:cfg.ab6,changes:request.changes,publisher:request.publisher,channel:request.channel,sequence:request.sequence,privateKey:key,output:stage}));
 await verifySignedUpdate(output,(await inspectPackage(b.content,b.report.archiveReceiptSha256)).meta,(await inspectPackage(previousRoot,previousPin)).meta,cfg.ab6,result.trust);return result;
}
export async function makeFromFiles(root,pin,requestPath,output){
 const raw=parseCanonical(await plain(requestPath,LIMITS.index));
 check(raw.version===1&&Array.isArray(raw.changes)&&Object.keys(raw).sort().join(',')==='changes,generation,version','generation request schema');
 const changes=[];for(const c of raw.changes){check(Object.keys(c).sort().join(',')==='file,id,path,sha256'&&isAbsolute(c.file)&&sha(c.sha256),'explicit changed file and pin');const b=await plain(c.file,16*1024*1024);check(hash(b)===c.sha256,'changed file pin mismatch');changes.push({id:c.id,path:c.path,bytes:b});}
 const prev=await realpath(root),dest=join(await realpath(dirname(output)),basename(output));check(outside(prev,dest)&&outside(dest,prev),'generation output overlaps input');
 return publishNew(output,async stage=>{const next=join(stage,'next'),r=await makeGeneration(root,pin,{version:1,generation:raw.generation,changes},next);
  for(const f of await readdir(next))await rename(join(next,f),join(stage,f));await rm(next,{recursive:true});await inspectPackage(stage,r.pin);return r;});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [verb,...args]=process.argv.slice(2);
  if(verb==='sign'&&args.length===10){
   const [baseRoot,basePin,previousRoot,previousPin,candidateRoot,candidatePin,witnessFile,requestFile,keyFile,output]=args;
   check([baseRoot,previousRoot,candidateRoot,witnessFile,requestFile,keyFile,output].every(isAbsolute),'absolute paths required');
   const compatibility=parseCanonical(await plain(witnessFile,LIMITS.index)),req=parseCanonical(await plain(requestFile,LIMITS.index));
   const result=await signUpdate({baseRoot,basePin,previousRoot,previousPin,candidateRoot,candidatePin,compatibility,changes:req.changes,publisher:req.publisher,channel:req.channel,sequence:req.sequence,privateKey:await plain(keyFile,8192),output});console.log(JSON.stringify(result));
  }else if(verb==='retain'&&args.length===3){console.log(JSON.stringify(await retainBuild(...args)));}
  else if((verb==='sign-build'||verb==='sign-content')&&args.length===9){const [baseRoot,basePin,previousRoot,previousPin,candidateRoot,candidatePin,requestFile,keyFile,output]=args;const fn=verb==='sign-build'?signBuilds:signContent;console.log(JSON.stringify(await fn({baseRoot,basePin,previousRoot,previousPin,candidateRoot,candidatePin,requestFile,keyFile,output})));}
  else if(verb==='make'&&args.length===4){console.log(JSON.stringify(await makeFromFiles(...args)));}
  else throw Error('AB6 sign <base> <base-pin> <previous> <previous-pin> <candidate> <candidate-pin> <witness> <request> <ed25519-PEM> <new-empty-output>');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
