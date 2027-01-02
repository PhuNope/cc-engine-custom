// AB5 worker: only verified saved export + canonical AB1 request. The Editor
// owns the outer same-volume publication transaction; never modify previous.
import {lstat,readFile,writeFile,mkdir,rm,readdir,realpath} from 'node:fs/promises';
import {join,resolve,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {loadExport} from '../managed-game/export-server.mjs';
import {buildArchivedExport,verifyPackage} from './ab2-package.mjs';
import {stagePlayer,verifyPlayer,servePlayer} from './ab4-player.mjs';
import {plan} from './ab1-planner.mjs';
import {parseCanonical,LIMITS} from './ab0-contract.mjs';
import {hash,canonical,check,cancel} from './ab2-archive.mjs';
import {prepareBF6} from '../bundle-feature-stripping/bf6-stage.mjs';
import {sourceQualification,measurePacked,validateMeasurement,WEB_DEFAULT} from './ab7-qualification.mjs';
const SHA=/^[a-f0-9]{64}$/;
const sha=s=>typeof s==='string'&&SHA.test(s);
const same=(a,b)=>canonical(a).equals(canonical(b));
const sorted=xs=>[...xs].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
const shape=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.split(',').sort().join(',');
const slug=s=>typeof s==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(s);
async function plain(path,max){const st=await lstat(path);check(st.isFile()&&!st.isSymbolicLink()&&st.size<=max,'AB5 invalid file');const b=await readFile(path);check(b.length===st.size,'AB5 file changed');return b;}
const rawReport=(root)=>plain(join(root,'ab5-report.json'),LIMITS.index);
const outside=(a,b)=>{const r=relative(a,b);return r==='..'||r.startsWith('..'+sep)||isAbsolute(r);};
function compareArchives(before,after){
 const old=new Map(before.archives.map(x=>[x.id,x])),next=new Map(after.archives.map(x=>[x.id,x]));
 const reused=[],changed=[],added=[],removed=[];
 for(const a of after.archives){const b=old.get(a.id);if(!b)added.push(a.id);else if(a.sha256===b.sha256&&a.bytes===b.bytes)reused.push(a.id);else changed.push(a.id);}
 for(const a of before.archives)if(!next.has(a.id))removed.push(a.id);
 return {reused,changed,added,removed,reusedBytes:after.archives.filter(a=>reused.includes(a.id)).reduce((n,a)=>n+a.bytes,0),newBytes:after.archives.filter(a=>!reused.includes(a.id)).reduce((n,a)=>n+a.bytes,0)};
}
export async function verifyBuild(root,expected,{signal}={}){
 cancel(signal);check(isAbsolute(root)&&sha(expected),'AB5 independent report pin required');const st=await lstat(root);check(st.isDirectory()&&!st.isSymbolicLink(),'AB5 output must be plain');
 const bytes=await rawReport(root);check(hash(bytes)===expected,'AB5 report pin mismatch');const r=parseCanonical(bytes);
 check(shape(r,'version,status,kind,action,presetId,profileId,packageId,generation,packingMode,sourceReceiptSha256,sourceFingerprint,configFingerprint,planFingerprint,archiveReceiptSha256,playerReceiptSha256,playerBytes,archives,summary,previous,delta'+(Object.hasOwn(r,'qualification')?',qualification':'')+(Object.hasOwn(r,'bf6')?',bf6':''))&&r.version===1&&r.status==='local-archive-build-candidate'&&['content','player'].includes(r.kind)&&['content','player','update-previous'].includes(r.action)&&(r.action==='content'?r.kind==='content':r.kind==='player')&&slug(r.presetId)&&slug(r.profileId)&&slug(r.packageId)&&Number.isSafeInteger(r.generation)&&r.generation>0&&[r.sourceReceiptSha256,r.sourceFingerprint,r.configFingerprint,r.planFingerprint,r.archiveReceiptSha256].every(sha),'AB5 report schema');
 check(same((await readdir(root)).sort(),['ab5-report.json',r.kind==='content'?'content':'game'].sort()),'AB5 unexpected or missing output');
 let player=null;
 if(r.kind==='player'){check(sha(r.playerReceiptSha256),'AB5 player pin');const v=await verifyPlayer(join(root,'game'),r.playerReceiptSha256);player=v;check(v.receipt.archiveReceiptSha256===r.archiveReceiptSha256&&v.receipt.sourceReceiptSha256===r.sourceReceiptSha256&&r.playerBytes===v.receipt.totalBytes,'AB5 player/source pin');}
 else check(r.playerReceiptSha256===null&&r.playerBytes===null,'AB5 content cannot claim a player');
 if(r.bf6){check(r.bf6.version===1&&r.bf6.playerBuildQualified===false&&r.bf6.remoteExecutableAllowed===false&&[r.bf6.policySha256,r.bf6.savedRevision,r.bf6.bf2Fingerprint].every(sha),'BF6 report scope');if(player)check(same(JSON.parse(player.files.get('config.json')).bf6,r.bf6),'BF6 player/report mismatch');else check(r.bf6.status==='saved-engine-features-content','BF6 content report');}else if(player)check(!JSON.parse(player.files.get('config.json')).bf6,'BF6 missing output report');
 const content=r.kind==='content'?join(root,'content'):join(root,'game','content');
 const p=await verifyPackage(content,r.archiveReceiptSha256,{signal});
 check(p.receipt.sourceReceiptSha256===r.sourceReceiptSha256&&p.catalog.packageId===r.packageId&&p.catalog.generation===r.generation&&p.catalog.packingMode===r.packingMode&&p.receipt.sourceFingerprint===r.sourceFingerprint&&p.receipt.planFingerprint===r.planFingerprint,'AB5 archive identity');
 check(same(r.archives,p.pins.archives)&&same(r.summary,p.summary),'AB5 measured inventory mismatch');
 if(r.action==='update-previous'){
  check(shape(r.previous,'reportSha256,generation,archiveReceiptSha256,archives')&&sha(r.previous.reportSha256)&&sha(r.previous.archiveReceiptSha256)&&Number.isSafeInteger(r.previous.generation)&&r.previous.generation<r.generation&&Array.isArray(r.previous.archives)&&r.previous.archives.length<=128,'AB5 previous generation');
  let last='';for(const a of r.previous.archives){check(shape(a,'id,bytes,sha256,indexSha256')&&slug(a.id)&&a.id>last&&sha(a.sha256)&&sha(a.indexSha256)&&Number.isSafeInteger(a.bytes)&&a.bytes>=64&&a.bytes<=LIMITS.file,'AB5 previous archive row');last=a.id;}
  check(same(r.delta,compareArchives(r.previous,r)),'AB5 delta metrics mismatch');
 }else check(r.previous===null&&r.delta===null,'AB5 unexpected update report');
 if(r.qualification)validateMeasurement(r.qualification,await measurePacked(root,r,r.qualification.source,player,r.qualification));
 return {report:r,reportSha256:expected,content};
}
export async function stageBuild({source,sourcePin,requestPath,output,action,previousRoot=null,previousPin=null,bf6Context=null},{signal}={}){
 cancel(signal);check([source,requestPath,output].every(isAbsolute)&&sha(sourcePin)&&['content','player','update-previous'].includes(action),'AB5 explicit inputs');
 const out=await realpath(output),input=await realpath(source);check(outside(out,input)&&outside(input,out),'AB5 output overlaps input');
 check((await lstat(output)).isDirectory()&&!(await lstat(output)).isSymbolicLink()&&(await readdir(output)).length===0,'AB5 requires empty owned stage');
 const requestBytes=await plain(requestPath,LIMITS.index),request=parseCanonical(requestBytes),advisory=plan(request),p=request.config.profiles.find(p=>p.id===request.profileId);
 check(!!p.engineFeatures===!!bf6Context,'BF6 saved policy requires exact project/revision, no legacy fallback');
 check(!p.policies.some(x=>x.scope==='remote'),'AB5 remote delivery/update belongs to AB6');
 const sealed=await loadExport(source,sourcePin),presetId=sealed.receipt.preset.id;
 check(slug(presetId),'AB5 local managed export required');
 const kind=action==='content'?'content':'player';let previous=null,delta=null,old;
 if(action==='update-previous'){
  check(previousRoot&&isAbsolute(previousRoot)&&sha(previousPin),'AB5 pin previous packed player before update');
  const prior=await realpath(previousRoot);check(outside(out,prior)&&outside(prior,out),'AB5 previous overlaps stage');
  old=await verifyBuild(prior,previousPin,{signal});const r=old.report;
  check(r.kind==='player'&&r.packageId===p.packageId&&r.profileId===p.id&&r.presetId===presetId&&p.generation>r.generation,'AB5 update needs same package/profile/preset and newer generation');
  previous={reportSha256:previousPin,generation:r.generation,archiveReceiptSha256:r.archiveReceiptSha256,archives:r.archives};
 }else check(previousRoot===null&&previousPin===null,'AB5 unexpected previous input');
 const packPath=join(out,kind==='content'?'content':'intermediate-archive');
 const archived=await buildArchivedExport(source,sourcePin,request,packPath,{signal});
 let playerPin=null,playerBytes=null,bf6=null,prepared=null;
 if(p.engineFeatures)prepared=await prepareBF6({...bf6Context,request,presetId,out,action,archive:packPath,archivePin:archived.receiptSha256});
 if(kind==='player'){
  const built=await stagePlayer(source,sourcePin,packPath,archived.receiptSha256,join(out,'game'),{signal,persistData:p.web?.persistData??true,bf6:prepared?.args??null});playerPin=built.pin;playerBytes=built.receipt.totalBytes;
  if(prepared){prepared.recheck();bf6=JSON.parse(await readFile(join(out,'game','config.json'))).bf6;}
  await rm(packPath,{recursive:true}); // owned detached intermediate only
 }
 if(prepared){if(kind==='content')bf6=prepared.summary;await prepared.cleanup();}
 if(previous)delta=compareArchives(previous,{archives:archived.pins.archives});
 const r={version:1,status:'local-archive-build-candidate',kind,action,presetId,profileId:p.id,packageId:p.packageId,generation:p.generation,packingMode:p.packingMode,sourceReceiptSha256:sourcePin,sourceFingerprint:request.sourceFingerprint,configFingerprint:advisory.configFingerprint,planFingerprint:advisory.fingerprint,archiveReceiptSha256:archived.receiptSha256,playerReceiptSha256:playerPin,playerBytes,archives:sorted(archived.pins.archives),summary:archived.summary,previous,delta,...(bf6?{bf6}:{})};
 const qualificationSource=sourceQualification(sealed,p.web??WEB_DEFAULT);if(bf6){qualificationSource.fc8=null;qualificationSource.fc8BlockedReason='BF6 revised installed executable; BF8 production/device qualification separate';}
 r.qualification=await measurePacked(out,r,qualificationSource,kind==='player'?await verifyPlayer(join(out,'game'),playerPin):null);
 // Do not trust original request file after the builder starts.
 cancel(signal);check((await plain(requestPath,LIMITS.index)).equals(requestBytes),'AB5 request changed');await loadExport(source,sourcePin);
 if(old)await verifyBuild(previousRoot,previousPin,{signal});
 const raw=canonical(r),pin=hash(raw);await writeFile(join(out,'ab5-report.json'),raw,{flag:'wx'});
 await verifyBuild(out,pin,{signal});return {report:r,reportSha256:pin};
}
export async function serveBuild(root,pin,{observe,fault}={}){
 const v=await verifyBuild(root,pin);check(v.report.kind==='player','AB5 content-only output has no player');
 return servePlayer(join(root,'game'),v.report.playerReceiptSha256,{observe,fault});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const ctl=new AbortController();for(const e of ['SIGINT','SIGTERM'])process.on(e,()=>ctl.abort());
 try{
  const [verb,...args]=process.argv.slice(2);
  if(verb==='stage'){
   const marker=args.indexOf('--bf6');let bf6Context=null;if(marker!==-1){check(args.length===marker+4,'BF6 exact context args');const [project,typescript,savedRevision]=args.splice(marker+1,3);args.pop();bf6Context={project,typescript,savedRevision};}
   check(args.length===5||args.length===7,'AB5 stage arguments');const [source,sourcePin,requestPath,output,action,previousRoot=null,previousPin=null]=args;
   const r=await stageBuild({source,sourcePin,requestPath,output,action,previousRoot,previousPin,bf6Context},{signal:ctl.signal});process.stdout.write(canonical(r)+'\n');
  }else if(verb==='verify'&&args.length===2){const v=await verifyBuild(...args,{signal:ctl.signal});console.log(canonical({report:v.report,reportSha256:v.reportSha256}).toString());}
  else if(['serve','preview'].includes(verb)&&args.length===2){
   const {server,url}=await serveBuild(...args);console.log('AB5 verified packed player '+url+' (Ctrl+C to stop)');
   if(verb==='preview'&&process.platform==='win32')spawn('cmd.exe',['/d','/c','start','',url],{windowsHide:true,stdio:'ignore'}).unref();
   ctl.signal.addEventListener('abort',()=>{server.closeAllConnections();server.close();},{once:true});
  }else throw Error('AB5 stage <source> <source-pin> <request> <empty-stage> <content|player|update-previous> [previous-root previous-pin] | verify/serve/preview <root> <report-pin>');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
