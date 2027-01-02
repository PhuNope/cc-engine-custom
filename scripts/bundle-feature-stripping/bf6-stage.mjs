// Saved BF6 worker, bound to same Rust queue capture as AB5, intermediate
// compiler/receipt directories exist only inside the owned stage.
import {spawnSync} from 'node:child_process';
import {writeFile,readFile,mkdir,rm} from 'node:fs/promises';
import {join,isAbsolute,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {buildSaved} from './bf3-compiled-cli.mjs';
import {verifyBF3} from './bf3-compiled-build.mjs';
import {qualifySaved} from './bf4-qualify-cli.mjs';
import {validatePlan} from './bf2-split.mjs';
import {hash,canonical,check} from '../content-addressables/ab2-archive.mjs';
const here=dirname(fileURLToPath(import.meta.url));
export async function prepareBF6({project,typescript,savedRevision,request,presetId,out,action,archive,archivePin}){
 check([project,typescript,out].every(isAbsolute)&&/^[a-f0-9]{64}$/.test(savedRevision),'BF6 trusted saved project/TS/revision required');
 const selected=request.config.profiles.find(p=>p.id===request.profileId),policy=selected?.engineFeatures;
 check(policy,'BF6 explicit saved policy required');
 const dir=join(out,'bf6-stage');await mkdir(dir);const input=join(dir,'request.json');
 await writeFile(input,canonical({version:1,target:'web-webgl2',presetId,savedRevision,addressables:request}),{flag:'wx'});
 const scan=()=>{const r=spawnSync(process.execPath,[join(here,'../feature-clipping/plan-project-cli.mjs'),'--bundle-split',project,typescript,input],{encoding:'utf8',maxBuffer:9*1024*1024,timeout:180000,env:{...process.env,NODE_OPTIONS:'',NODE_PATH:''}});check(r.status===0,'BF6 fresh Analyze blocked '+(r.stderr??r.error??''));const p=validatePlan(JSON.parse(r.stdout));check(p.status==='split-source-advisory'&&p.bf6?.status==='policy-checked'&&p.pins.savedRevision===savedRevision&&p.pins.configFingerprint===hash(canonical(request.config)),'BF6 Unknown/Strip conflict; no fallback');return p;};
 const first=scan();if(action==='content'){check(scan().fingerprint===first.fingerprint,'BF6 stale saved policy');return {summary:{version:1,status:'saved-engine-features-content',baseline:policy.baseline,policySha256:hash(canonical(policy)),savedRevision,bf2Fingerprint:first.fingerprint,playerBuildQualified:false,remoteExecutableAllowed:false},cleanup:()=>rm(dir,{recursive:true,force:true})};}
 const compiledRoot=join(dir,'compiled'),compiled=await buildSaved(project,typescript,input,compiledRoot,{compare:false});await verifyBF3(compiledRoot,compiled.fingerprint);
 const plan=JSON.parse(await readFile(join(compiledRoot,'bf2-plan.json')));check(plan.fingerprint===first.fingerprint,'BF6 Analyze changed during compiler');
 const installed=join(dir,'installed'),r=await qualifySaved(compiledRoot,compiled.fingerprint,typescript,null,installed,{sealOnly:true});
 return {args:{installed,installedPin:r.fingerprint,archive,archivePin,plan,compiled,policy,savedRevision},recheck:()=>check(scan().fingerprint===first.fingerprint,'BF6 saved policy changed before publish'),cleanup:()=>rm(dir,{recursive:true,force:true})};
}
