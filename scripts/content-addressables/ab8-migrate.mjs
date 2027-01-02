// Explicit migration of a pinned, already sealed GD15 / FC4 loose export.
// The existing artifact is not changed/deleted. No legacy runtime fallback.
import {lstat,readFile,readdir,realpath,mkdir,mkdtemp,rename,rm,writeFile} from 'node:fs/promises';
import {resolve,join,dirname,basename,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadExport} from '../managed-game/export-server.mjs';
import {stageBuild,verifyBuild,serveBuild} from './ab5-build.mjs';
import {hash,canonical,check,cancel} from './ab2-archive.mjs';
import {parseCanonical,LIMITS} from './ab0-contract.mjs';
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const same=(a,b)=>canonical(a).equals(canonical(b));
const outside=(a,b)=>{const d=relative(a,b);return d==='..'||d.startsWith('..'+sep)||isAbsolute(d);};
const slug=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(x);
async function dir(p){const m=await lstat(p);check(m.isDirectory()&&!m.isSymbolicLink(),'AB8 plain directory required');}
async function plain(p,max){const m=await lstat(p);check(m.isFile()&&!m.isSymbolicLink()&&m.size<=max,'AB8 plain bounded file');const b=await readFile(p);check(b.length===m.size,'AB8 file drift');return b;}
async function absent(p){try{await lstat(p);return false;}catch(e){if(e.code==='ENOENT')return true;throw e;}}
function record(build){
 const r=build.report;
 check(r.kind==='player'&&r.qualification?.budget.passed,'AB8 requires measured archive-backed player');
 return {version:1,status:'verified-loose-to-archive-migration',sourceReceiptSha256:r.sourceReceiptSha256,sourceFingerprint:r.sourceFingerprint,configFingerprint:r.configFingerprint,buildReportSha256:build.reportSha256,playerReceiptSha256:r.playerReceiptSha256,archiveReceiptSha256:r.archiveReceiptSha256,packingMode:r.packingMode,legacySourceRetained:true,looseFallback:false,payload:r.qualification.totals};
}
export async function verifyMigration(root,pin,{signal}={}){
 cancel(signal);await dir(root);check(sha(pin),'AB8 independent migration pin required');const raw=await plain(join(root,'migration.json'),LIMITS.index);check(hash(raw)===pin,'AB8 migration pin mismatch');
 check(same((await readdir(root)).sort(),['migration.json','player']),'AB8 unexpected migration entry');const m=parseCanonical(raw),b=await verifyBuild(join(root,'player'),m.buildReportSha256,{signal});
 check(same(m,record(b)),'AB8 migration receipt mismatch');cancel(signal);return {manifest:m,manifestSha256:pin,build:b.report,buildReportSha256:b.reportSha256};
}
export async function migrateLoose({source,sourcePin,requestPath,output},{signal}={}){
 cancel(signal);check([source,requestPath,output].every(isAbsolute)&&sha(sourcePin)&&slug(basename(output)),'AB8 exact source pin and new output name');
 await dir(source);await dir(dirname(output));const src=await realpath(source),parent=await realpath(dirname(output)),dest=join(parent,basename(output));
 check(outside(src,dest)&&outside(dest,src),'AB8 source/output overlap');const request=await plain(requestPath,LIMITS.index),original=await loadExport(src,sourcePin);
 check(original.files.has('fc3-receipt.json')&&original.files.has('fc4-plan.json')&&original.files.has('fc5-installed.json'),'AB8 legacy export is not archive-qualified: rebuild clipped WebGL2');
 const lock=dest+'.ab8-lock';await mkdir(lock);let stage,published=false;
 try{
  check(await absent(dest),'AB8 migration output already exists; preserve it');
  stage=await mkdtemp(join(parent,'.ab8-stage-'));await mkdir(join(stage,'player'));
  const built=await stageBuild({source:src,sourcePin,requestPath,output:join(stage,'player'),action:'player'},{signal});
  const manifest=record(built),raw=canonical(manifest),pin=hash(raw);await writeFile(join(stage,'migration.json'),raw,{flag:'wx'});
  await verifyMigration(stage,pin,{signal});check((await plain(requestPath,LIMITS.index)).equals(request),'AB8 stale request');await loadExport(src,sourcePin);
  cancel(signal);check(await absent(dest),'AB8 destination appeared');await rename(stage,dest);published=true;
  return await verifyMigration(dest,pin);
 }catch(e){if(published){await rename(dest,stage);published=false;}throw e;}
 finally{if(stage&&!published)await rm(stage,{recursive:true,force:true});await rm(lock,{recursive:true,force:true});}
}
export async function serveMigration(root,pin,options={}){const m=await verifyMigration(root,pin);return serveBuild(join(root,'player'),m.buildReportSha256,options);}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const ctl=new AbortController();for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>ctl.abort());
 try{const [verb,...args]=process.argv.slice(2);let r;
  if(verb==='migrate'&&args.length===4){const [source,sourcePin,requestPath,output]=args;r=await migrateLoose({source,sourcePin,requestPath,output},{signal:ctl.signal});}
  else if(verb==='verify'&&args.length===2)r=await verifyMigration(...args,{signal:ctl.signal});
  else if(verb==='serve'&&args.length===2){const {server,url}=await serveMigration(...args);console.log('AB8 migrated verified player '+url);ctl.signal.addEventListener('abort',()=>{server.closeAllConnections();server.close()},{once:true});}
  else throw Error('AB8 migrate <loose-root> <source-pin> <saved-request> <new-output> | verify/serve <migration> <migration-pin>');
  if(r)console.log(canonical(r).toString());
 }catch(e){console.error(e.message);process.exitCode=1;}
}
