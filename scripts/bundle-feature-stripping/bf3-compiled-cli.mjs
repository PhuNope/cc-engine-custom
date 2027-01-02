import {spawnSync} from 'node:child_process';
import {lstat,realpath,mkdtemp,rename,rm} from 'node:fs/promises';
import {resolve,relative,dirname,basename,join,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {canonical} from './bf1-discovery.mjs';
import {validatePlan} from './bf2-split.mjs';
import {compileBF3,verifyBF3} from './bf3-compiled-build.mjs';
const here=dirname(fileURLToPath(import.meta.url)),engine=resolve(here,'../..');
const check=(v,m)=>{if(!v)throw Error('BF3 '+m)};
export async function buildSaved(project,typescript,request,out,{compare=true}={}){
 check([project,typescript,request,out].every(isAbsolute),'absolute paths required');
 project=await realpath(project);const parentInput=dirname(resolve(out));const pInfo=await lstat(parentInput);check(pInfo.isDirectory()&&!pInfo.isSymbolicLink(),'nonplain output parent');const parent=await realpath(parentInput);out=join(parent,basename(out));
 const within=relative(project,out).split(sep).join('/');
 check(!within.startsWith('assets/')&&within!=='assets'&&!within.startsWith('settings/')&&within!=='settings','output cannot overwrite authored project inputs');
 check(!((await lstat(out).catch(e=>{if(e.code==='ENOENT')return null;throw e;}))),'output already exists');
 function scan(){
  const r=spawnSync(process.execPath,[join(here,'../feature-clipping/plan-project-cli.mjs'),'--bundle-split',project,typescript,request],{encoding:'utf8',maxBuffer:9*1024*1024,timeout:180000,env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}});
  check(r.status===0,'fresh BF2 failed: '+(r.stderr||r.error||'').toString().slice(-5000));return validatePlan(JSON.parse(r.stdout));
 }
 const first=scan();check(first.status==='split-source-advisory','BF2 review required; no compile or fallback');
 const stage=await mkdtemp(join(parent,'.bf3-stage-'));let published=false;
 try{
  const report=await compileBF3({engine,stage,plan:first,typescript,compare});
  const second=scan();check(canonical(first)===canonical(second),'saved project or Engine source changed during compile');
  await verifyBF3(stage,report.fingerprint);
  check(!(await lstat(out).catch(e=>{if(e.code==='ENOENT')return null;throw e;})),'output collision');
  await rename(stage,out);published=true;return await verifyBF3(out,report.fingerprint);
 }finally{if(!published)await rm(stage,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [op,project,ts,request,out,extra]=process.argv.slice(2);
  if(op==='--verify'){check(project&&isAbsolute(project)&&ts&&!request,'usage --verify <directory> <manifest sha>');process.stdout.write(canonical(await verifyBF3(project,ts))+'\n');}
  else {check(op==='--compile'&&out&&(extra===undefined||extra==='--split-only'),'usage --compile <project> <TS> <request> <new output> [--split-only]');process.stdout.write(canonical(await buildSaved(project,ts,request,out,{compare:extra!=='--split-only'}))+'\n');}
 }catch(e){console.error(e.stack??e.message);process.exitCode=1;}
}
