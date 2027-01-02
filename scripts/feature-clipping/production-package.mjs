// FC8 local production candidate. The Engine owns the platform policy;
// local package publication is separate from deployment or release approval.
import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {createRequire} from 'node:module';
import {lstat,readFile,readdir,realpath,mkdir,rename,rm,open} from 'node:fs/promises';
import {basename,dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadExport} from '../managed-game/export-server.mjs';
import {mapping,HOST_FEATURES,digest} from './physical-selection.mjs';
import {makeMatrix} from './smoke-matrix.mjs';
const require=createRequire(import.meta.url);
const {profileCatalog}=require('./feature-profiles.cjs');
const {planFeatures}=require('./feature-plan.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const isSha=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const check=(v,m)=>{if(!v)throw Error('FC8: '+m);};
const slug=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sdk={
 'web-webgl2':[['Node.js','node'],['Chromium','COCOS_TEST_CHROME']],
 'web-webgpu':[['Node.js','node'],['WebGPU-capable browser','COCOS_TEST_CHROME']],
 'android-gles3':[['Android SDK','ANDROID_HOME'],['Android NDK','ANDROID_NDK_HOME'],['JDK','JAVA_HOME']],
 'android-vulkan':[['Android SDK','ANDROID_HOME'],['Android NDK','ANDROID_NDK_HOME'],['JDK','JAVA_HOME'],['Vulkan SDK','VULKAN_SDK']],
 'ios-metal':[['Xcode','DEVELOPER_DIR']],
 'windows-vulkan':[['MSVC','VCINSTALLDIR'],['Windows SDK','WindowsSdkDir'],['Vulkan SDK','VULKAN_SDK']],
 'macos-metal':[['Xcode','DEVELOPER_DIR']],
 'linux-vulkan':[['Native compiler','CC'],['Vulkan SDK','VULKAN_SDK']],
};
const requiredEvidence={
 'web-webgl2':['Exact browser/WebGL2 renderer and driver','Actual game input/IME, resource and network-policy smoke','Origin/CORS/CSP and cache policy'],
 'web-webgpu':['Secure context and WebGPU adapter/limits','Actual compute/storage/atomic/indirect and raster smoke','Browser/input/IME and origin policy'],
 'android-gles3':['Versioned SDK/NDK/JDK, real arm64 device and emulator separately','APK/AAB ABI and signing, store data-only policy','GLES3 texture/IME/lifecycle/thermal and memory'],
 'android-vulkan':['Versioned SDK/NDK/JDK plus Vulkan driver/limits','APK/AAB arm64, real device and emulator separately','Compute/lifecycle/IME/memory and store policy'],
 'ios-metal':['Versioned Xcode/SDK, provisioning and real arm64 device','Metal capability, input/IME/lifecycle/memory','App Store signing and data-only policy'],
 'windows-vulkan':['Versioned compiler/SDK, JSB ABI, portable/installer adapter','Real GPU/driver/DPI/input/audio and memory','Distribution signing and executable-delivery policy'],
 'macos-metal':['Versioned Xcode, JSB architecture and real Metal GPU','Input/IME/memory, signing and notarization as applicable','Direct versus store delivery policy'],
 'linux-vulkan':['Versioned compiler/ABI, distro and window/audio dependencies','Real Vulkan GPU, input and memory','Distribution package/signing and executable-delivery policy'],
};
async function plainDirectory(path){
 const m=await lstat(path);check(m.isDirectory()&&!m.isSymbolicLink(),'not a plain directory: '+basename(path));
}
async function bounded(path,max){
 const s=await lstat(path);check(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'invalid bounded file: '+basename(path));
 const b=await readFile(path);check(b.length===s.size,'file changed');return b;
}
async function directoryPresent(path){
 try{await plainDirectory(path);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}
}
async function hint(env){
 if(env==='node')return {state:'observed-host-runtime',version:process.versions.node};
 const p=process.env[env];if(!p)return {state:'not-configured'};
 if(!isAbsolute(p))return {state:'configured-not-absolute'};
 try{const m=await lstat(p);return {state:!m.isSymbolicLink()&&(m.isFile()||m.isDirectory())?'path-observed-not-qualified':'not-plain'};}catch{return {state:'path-unavailable'};}
}
export async function platformMatrix(){
 const catalog=profileCatalog(),smoke=makeMatrix();
 const targets=await Promise.all(catalog.targets.map(async details=>{
  const target=details.id;
  const available=target==='web-webgl2';
  return {target,profile:details,packager:available?'local-static-web-v2':'blocked-no-physical-adapter',
   sdk:await Promise.all((sdk[target]??[]).map(async ([name,env])=>({name,...await hint(env)}))),
   requiredEvidence:requiredEvidence[target],device:'not-qualified',fixtureScope:smoke.targets.find(x=>x.target===target)?.status??'unqualified'};
 }));
 return {version:1,scope:'local-host-discovery-not-device-certification',host:process.platform,targets};
}
function requestOk(p){
 check(p&&Object.keys(p).sort().join(',')==='architecture,distribution,mode,presetId,signing,target,version','invalid production profile');
 check(p.version===1&&slug(p.presetId)&&typeof p.target==='string'&&typeof p.architecture==='string'&&typeof p.distribution==='string'&&['debug','release'].includes(p.mode)&&['unsigned','ed25519'].includes(p.signing),'invalid production profile values');
 check(p.target==='web-webgl2'&&p.architecture==='browser'&&p.distribution==='static-web'&&p.mode==='release','target/profile not admitted; only clipped WebGL2 browser static-web Release; no fallback');
}
export function localProfile(presetId,signing='unsigned'){return {version:1,presetId,target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',signing};}
const record=(path,b)=>({path,bytes:b.length,sha256:sha(b)});
const json=(pkg,p)=>{const b=pkg.files.get(p);check(b,'missing '+p);return JSON.parse(b);};
export function validatePolicy(pkg,p){
 requestOk(p);
 const r=pkg.receipt;
 check(r.preset?.id===p.presetId&&r.preset?.mode==='Release'&&r.feature_profile&&!r.preset.size?.fullBaseline,'requires matching clipped Release, not independent/Debug/full baseline');
 check(isSha(r.source_sha256)&&isSha(r.settings_sha256),'unbound saved inputs');
 const c=json(pkg,'fc3-receipt.json'),installed=json(pkg,'fc5-installed.json'),context=json(pkg,'fc6-context.json');
 const {fingerprint,...body}=c;
 check(isSha(fingerprint)&&digest(body)===fingerprint,'FC3 physical fingerprint mismatch');
 check(c.version===1&&c.status==='compiled-selected-webgl2'&&c.buildQualified===false&&c.scope==='managed-camera-webgl2'&&c.fullBaseline===false&&c.target===p.target&&c.architecture===p.architecture&&c.distribution===p.distribution&&c.mode===p.mode&&c.compress===true&&c.flags?.DEBUG===false&&c.strictConsumerDiagnostics===0&&c.profileId===r.feature_profile.profile_id&&c.cacheKey===r.feature_profile.cache_key,'compiler/profile/Release mismatch');
 check([c.cacheKey,c.compilerSourceSha256,c.catalogFingerprint,c.mappingSha256,c.ccConfigSha256,c.discoveryFingerprint].every(isSha),'compiler identity incomplete');
 check(c.mappingSha256===digest(mapping),'compiler capability mapping changed; rebuild');
 check(Array.isArray(c.requested)&&c.requested.length>0&&c.requested.every(x=>mapping[x]&&mapping[x].status!=='unsupported')&&new Set(c.requested).size===c.requested.length,'unqualified logical capability / remote executable code');
 check(same(planFeatures({version:1,target:p.target,required:c.requested}).included,c.requested),'logical dependency closure mismatch');
 const features=[...new Set([...HOST_FEATURES,...c.requested.flatMap(x=>mapping[x].add)])].sort();
 check(same(c.features,features),'actual compiler selection differs from admitted feature closure');
 check(c.engineFile?.path==='engine/cc.js'&&same(c.engineFile,record('engine/cc.js',pkg.files.get('engine/cc.js'))),'engine bytes mismatch');
 check(Array.isArray(c.typedFiles)&&c.typedFiles.length===3&&['types/cc.d.ts','types/engine-types.json','types/unpack.mjs'].every(name=>pkg.files.has(name)&&c.typedFiles.some(f=>same(f,record(name,pkg.files.get(name))))),'selected declaration inventory mismatch');
 check(context.kind==='clipped'&&context.target==='webgl2'&&context.mode==='Release'&&context.sourceSha256===r.source_sha256&&context.sceneUrl===r.scene_url&&context.compiler?.compilerSourceSha256===c.compilerSourceSha256,'FC6 context mismatch');
 check(installed.abi==='cocos-fc5-installed-v1'&&installed.enabled===c.remoteContent&&pkg.files.has('fc4-plan.json'),'FC4/FC5 ABI missing or mismatched');
 check([...pkg.files.keys()].every(path=>!/(^|\/)(?:editor-debug|debugger|legacy)(?:[./-]|$)|\.map$/i.test(path)),'debug/legacy artifact in Release');
 return {compilerSourceSha256:c.compilerSourceSha256,engineSha256:c.engineFile.sha256,catalogFingerprint:c.catalogFingerprint,cacheKey:c.cacheKey,
  logicalFeatures:c.requested,compilerFeatures:c.features,installedManifestSha256:sha(pkg.files.get('fc5-installed.json')),dataDelivery:c.remoteContent?'signed-data-only':'not-enabled',executableUpdate:false};
}
async function loadPinned(source,expected,p){
 check(isSha(expected),'exact source receipt SHA-256 required');
 const pkg=await loadExport(source,expected),policy=validatePolicy(pkg,p);
 const receipt=await bounded(join(source,'export-receipt.json'),2*1024*1024);check(sha(receipt)===expected,'source receipt changed');
 return {pkg,policy,receipt};
}
async function writeExclusive(path,bytes){
 const f=await open(path,'wx');try{await f.writeFile(bytes);await f.sync();}finally{await f.close();}
}
function signerFromKey(key){
 check(key?.asymmetricKeyType==='ed25519','Ed25519 signing key required');
 const publicKey=createPublicKey(key),der=publicKey.export({type:'spki',format:'der'});
 return {key,der,sha:sha(der)};
}
function manifest(p,source,signer){
 return {version:1,status:'local-production-candidate',profile:p,receiptSha256:source.pkg.receiptSha256,
  payloadBytes:source.pkg.receipt.total_bytes+source.receipt.length,payloadFiles:source.pkg.files.size+1,
  capability:source.policy,signerSha256:signer,qualification:{artifactIntegrity:'verified',device:'not-qualified',runtime:'separate-exact-device-test-required',deployment:'not-authorized'}};
}
async function verifyPackageInner(root,{expectedManifest,expectedSigner,previous=false}={}){
 await plainDirectory(root);
 const raw=await bounded(join(root,'package.json'),256*1024),hash=sha(raw),m=JSON.parse(raw);
 if(!previous)check(isSha(expectedManifest)&&expectedManifest===hash,'manifest pin mismatch');
 requestOk(m.profile);
 const signed=m.profile.signing==='ed25519',names=(await readdir(root)).sort();
 check(same(names,signed?['game','package.json','signature.json']:['game','package.json']),'unexpected package envelope entry');
 const source=await loadPinned(join(root,'game'),m.receiptSha256,m.profile);
 check(same(m,manifest(m.profile,source,m.signerSha256)),'manifest does not match payload and policy');
 if(signed){
  const s=JSON.parse(await bounded(join(root,'signature.json'),4096));
  check(Object.keys(s).sort().join(',')==='algorithm,publicKey,signature'&&s.algorithm==='ed25519'&&typeof s.publicKey==='string'&&typeof s.signature==='string','invalid signature envelope');
  const der=Buffer.from(s.publicKey,'base64'),sig=Buffer.from(s.signature,'base64');
  check(der.toString('base64')===s.publicKey&&sig.toString('base64')===s.signature&&sig.length===64&&sha(der)===m.signerSha256,'invalid signer encoding');
  check(previous||isSha(expectedSigner)&&expectedSigner===m.signerSha256,'trusted public-key pin required');
  const pub=createPublicKey({key:der,type:'spki',format:'der'});
  check(pub.asymmetricKeyType==='ed25519'&&verify(null,raw,pub,sig),'signature verification failed');
 }else check(m.signerSha256===null&&!expectedSigner,'unsigned package cannot satisfy signer requirement');
 check((await bounded(join(root,'package.json'),256*1024)).equals(raw),'manifest changed during readback');
 return {manifest:m,manifestSha256:hash};
}
export async function verifyPackage(root,{expectedManifest,expectedSigner}={}){return verifyPackageInner(root,{expectedManifest,expectedSigner});}
function disjoint(a,b){
 const inside=(x,y)=>{const r=relative(x,y);return r===''||(!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r));};
 check(!inside(a,b)&&!inside(b,a),'source and destination overlap');
}
// Shared same-filesystem promotion, with a readback callback that must verify
// the exact staged candidate. A caller owns the lock and retains it if any
// restoration operation fails; never remove the only recoverable copy.
export async function promoteStaged({stage,dest,previous,failed,exists},readback,retain){
 if(exists){await rename(dest,previous);retain(true);}
 try{await rename(stage,dest);}catch(e){
  if(exists){await rename(previous,dest);retain(false);}throw e;
 }
 try{const verified=await readback();retain(false);return verified;}
 catch(e){
  retain(true);await rename(dest,failed);
  if(exists)await rename(previous,dest);
  retain(false);throw e;
 }
}
// Only cooperating local writers own the lock. If a crash leaves a backup,
// retain the lock for manual review; never steal it or delete the old output.
export async function publishPackage(source,destination,p,expected,{privateKey=null}={}){
 requestOk(p);
 check(isAbsolute(source)&&isAbsolute(destination)&&source===resolve(source)&&destination===resolve(destination),'absolute normalized paths required');
 await plainDirectory(source);await plainDirectory(dirname(destination));
 const src=await realpath(source),parent=await realpath(dirname(destination)),dest=join(parent,basename(destination));
 disjoint(src,dest);check(basename(dest)===p.presetId,'destination must match preset id');
 const signer=p.signing==='ed25519'?signerFromKey(privateKey):null;check(signer||!privateKey,'unsigned profile cannot use signing key');
 const lock=join(parent,'.'+p.presetId+'.fc8-publish'),stage=join(lock,'stage'),previous=join(lock,'previous');
 await mkdir(lock);let preserve=false;
 try{
  const exists=await directoryPresent(dest);
  let oldPin=null;
  if(exists){const old=await verifyPackageInner(dest,{previous:true});oldPin=old.manifestSha256;check(same(old.manifest.profile,p)&&old.manifest.signerSha256===(signer?.sha??null),'existing package profile/signer differs; preserve it');}
  const captured=await loadPinned(src,expected,p);
  await mkdir(stage);await mkdir(join(stage,'game'));
  for(const [path,b] of captured.pkg.files){const f=join(stage,'game',path);await mkdir(dirname(f),{recursive:true});await writeExclusive(f,b);}
  await writeExclusive(join(stage,'game','export-receipt.json'),captured.receipt);
  const raw=Buffer.from(JSON.stringify(manifest(p,captured,signer?.sha??null)));const manifestSha256=sha(raw);
  await writeExclusive(join(stage,'package.json'),raw);
  if(signer)await writeExclusive(join(stage,'signature.json'),JSON.stringify({algorithm:'ed25519',publicKey:signer.der.toString('base64'),signature:sign(null,raw,signer.key).toString('base64')}));
  const pins={expectedManifest:manifestSha256,expectedSigner:signer?.sha};
  await verifyPackage(stage,pins);
  await loadPinned(src,expected,p); // source still matches at commit boundary
  check(await directoryPresent(dest)===exists,'destination changed during staging');
  if(exists)check((await verifyPackageInner(dest,{previous:true})).manifestSha256===oldPin,'previous package changed during staging');
  return await promoteStaged({stage,dest,previous,failed:join(lock,'failed'),exists},()=>verifyPackage(dest,pins),v=>{preserve=v;});
 }finally{if(!preserve){try{await rm(lock,{recursive:true,force:true});}catch{/* stale lock is a manual recovery barrier */}}}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [action,...args]=process.argv.slice(2);let result;
  if(action==='matrix'&&!args.length)result=await platformMatrix();
  else if(action==='package'&&(args.length===4||args.length===5)){
   const [source,dest,id,pin,keyPath]=args;
   const privateKey=keyPath?createPrivateKey(await bounded(keyPath,64*1024)):null;
   result=await publishPackage(resolve(source),resolve(dest),localProfile(id,privateKey?'ed25519':'unsigned'),pin,{privateKey});
  }else if(action==='verify'&&(args.length===2||args.length===3)){
   result=await verifyPackage(resolve(args[0]),{expectedManifest:args[1],expectedSigner:args[2]});
  }else throw Error('usage: production-package.mjs matrix | package <source> <destination> <preset> <receiptSHA> [privatePEM] | verify <package> <manifestSHA> [publicKeySHA]');
  process.stdout.write(JSON.stringify(result)+'\n');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
