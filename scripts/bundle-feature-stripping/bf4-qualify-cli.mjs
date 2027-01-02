import {mkdir,mkdtemp,lstat,rename,rm,realpath,writeFile,readFile,readdir} from 'node:fs/promises';
import {join,resolve,dirname,basename,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {canonical,digest} from './bf1-discovery.mjs';
import {createAdmission} from './bf4-admission-plan.mjs';
import {qualifyBF4} from './bf4-browser.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex'),here=dirname(fileURLToPath(import.meta.url));
async function copyVerifiedEngine(root,stage,admission){
 for(const f of admission.files){const b=await readFile(join(root,f.path));if(b.length!==f.bytes||hash(b)!==f.sha256)throw Error('BF4 executable changed '+f.path);const dst=join(stage,f.path);await mkdir(dirname(dst),{recursive:true});await writeFile(dst,b,{flag:'wx'});}
}
async function inventory(stage){
 const files=[];let total=0;
 async function walk(dir){for(const name of (await readdir(dir)).sort()){const p=join(dir,name),m=await lstat(p),path=relative(stage,p).split(sep).join('/');if(m.isSymbolicLink())throw Error('BF4 symlink');if(m.isDirectory()){await walk(p);continue;}if(!m.isFile()||m.size<=0||m.size>32*1024*1024||files.length>=1024)throw Error('BF4 file quota');const b=await readFile(p);total+=b.length;if(total>128*1024*1024)throw Error('BF4 total quota');files.push({path,bytes:b.length,sha256:hash(b)});}}
 await walk(stage);return files.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
}
export async function verifySaved(out,pin){
 const raw=await readFile(join(out,'bf4-receipt.json')),r=JSON.parse(raw),{fingerprint,...body}=r;
 if(raw.toString('utf8')!==canonical(r)||digest(body)!==fingerprint||pin&&pin!==fingerprint||r.version!==1||r.target!=='web-webgl2'||r.playerBuildQualified!==false||r.nativeQualified!==false||!['runtime-feature-admission-qualified-fixture','installed-admission-sealed'].includes(r.status)||r.runtimeQualified!==(r.status==='runtime-feature-admission-qualified-fixture'))throw Error('BF4 receipt pin');
 const actual=(await inventory(out)).filter(f=>f.path!=='bf4-receipt.json');if(canonical(actual)!==canonical(r.files)||hash(await readFile(join(out,'bf4-admission.json')))!==r.admissionSha256)throw Error('BF4 output pin');
 const m=JSON.parse(await readFile(join(out,'bf4-admission.json')));if(m.bf3Fingerprint!==r.bf3Fingerprint||m.compiledAbiSha256!==r.compiledAbiSha256||m.files.some(f=>!actual.some(a=>a.path===f.path&&a.sha256===f.sha256&&a.bytes===f.bytes)))throw Error('BF4 installed file/ABI mismatch');return r;
}
export async function qualifySaved(root,pin,typescript,chrome,out,{sealOnly=false}={}){
 if(![root,typescript,out,...(sealOnly?[]:[chrome])].every(isAbsolute)||!/^[a-f0-9]{64}$/.test(pin))throw Error('BF4 trusted absolute paths and exact BF3 pin required');
 const parentInput=dirname(resolve(out)),pInfo=await lstat(parentInput);if(!pInfo.isDirectory()||pInfo.isSymbolicLink())throw Error('BF4 nonplain output parent');const parent=await realpath(parentInput);out=join(parent,basename(out));if(await lstat(out).catch(e=>{if(e.code==='ENOENT')return null;throw e;}))throw Error('BF4 fresh plain output directory required');
 const stage=await mkdtemp(join(parent,'.bf4-stage-'));let published=false;
 try{
  const admission=await createAdmission(root,pin,typescript);let report;
  if(sealOnly){await writeFile(join(stage,'bf4-admission.json'),admission.raw,{flag:'wx'});await writeFile(join(stage,'bf4-runtime.mjs'),await readFile(join(here,'bf4-runtime.mjs')),{flag:'wx'});}
  else report=await qualifyBF4({root,pin,typescript,chrome,out:stage});
  await copyVerifiedEngine(root,stage,admission.manifest);
  const files=await inventory(stage),body={version:1,status:sealOnly?'installed-admission-sealed':report.status,target:'web-webgl2',runtimeQualified:!sealOnly,playerBuildQualified:false,nativeQualified:false,bf3Fingerprint:pin,compiledAbiSha256:admission.manifest.compiledAbiSha256,admissionSha256:admission.sha256,browser:report?.browser??null,cases:report?.cases.map(x=>x.name)??[],bootRequests:report?.bootRequests??null,files};
  const receipt={...body,fingerprint:digest(body)};await writeFile(join(stage,'bf4-receipt.json'),canonical(receipt),{flag:'wx'});await verifySaved(stage,receipt.fingerprint);
  if(await lstat(out).catch(e=>{if(e.code==='ENOENT')return null;throw e;}))throw Error('BF4 output collision');await rename(stage,out);published=true;return await verifySaved(out,receipt.fingerprint);
 }finally{if(!published)await rm(stage,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [op,root,pin,typescript,chromeOrOut,out]=process.argv.slice(2);
  if(op==='--verify'){if(typescript)throw Error('usage --verify <absolute output> <receipt pin>');process.stdout.write(canonical(await verifySaved(root,pin))+'\n');}
  else if(op==='--seal'){process.stdout.write(canonical(await qualifySaved(root,pin,typescript,null,chromeOrOut,{sealOnly:true}))+'\n');}
  else if(op==='--qualify'){process.stdout.write(canonical(await qualifySaved(root,pin,typescript,chromeOrOut,out))+'\n');}
  else throw Error('usage --seal <BF3 dir> <pin> <TS> <new output> | --qualify <BF3 dir> <pin> <TS> <Chrome> <new output>');
 }catch(e){console.error(e.stack??e.message);process.exitCode=1;}
}
