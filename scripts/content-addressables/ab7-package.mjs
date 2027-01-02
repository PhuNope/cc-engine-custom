// FC8-style local production envelope for an archive-backed AB5/AB7 player.
import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {lstat,readFile,readdir,realpath,mkdir,rename,rm,cp,writeFile} from 'node:fs/promises';
import {basename,dirname,join,resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyBuild,serveBuild} from './ab5-build.mjs';
import {promoteStaged} from '../feature-clipping/production-package.mjs';
import {hash,canonical,check} from './ab2-archive.mjs';
import {parseCanonical,LIMITS} from './ab0-contract.mjs';
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const same=(a,b)=>canonical(a).equals(canonical(b));
const slug=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(x);
async function directory(p){const st=await lstat(p);check(st.isDirectory()&&!st.isSymbolicLink(),'AB7 plain directory');}
async function present(p){try{await directory(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}}
async function bounded(p,max){const st=await lstat(p);check(st.isFile()&&!st.isSymbolicLink()&&st.size<=max,'AB7 bounded plain file');const b=await readFile(p);check(b.length===st.size,'AB7 file drift');return b;}
const outside=(a,b)=>{const d=relative(a,b);return d==='..'||d.startsWith('..'+sep)||isAbsolute(d);};
const domain=Buffer.from('Cocos Rust AB7 local production package\0');
function manifest(build,signer){
 const r=build.report,q=r.qualification;
 check(r.kind==='player'&&q?.source.fc8&&q.budget.passed,'AB7 requires measured FC8-compatible clipped Release player; rebuild');
 return {version:1,status:'local-archived-production-candidate',target:'web-webgl2',mode:'release',profileId:r.profileId,presetId:r.presetId,packageId:r.packageId,generation:r.generation,packingMode:r.packingMode,
  buildReportSha256:build.reportSha256,sourceReceiptSha256:r.sourceReceiptSha256,playerReceiptSha256:r.playerReceiptSha256,archiveReceiptSha256:r.archiveReceiptSha256,capability:q.source.fc8,web:q.source.web,totals:q.totals,signerSha256:signer,
  qualification:{artifactIntegrity:'verified',browser:'separate-exact-browser-evidence',device:'not-qualified',deployment:'not-authorized'}};
}
function keyInfo(key){if(!key)return null;check(key.asymmetricKeyType==='ed25519','AB7 requires Ed25519 key');const der=createPublicKey(key).export({type:'spki',format:'der'});return{key,der,pin:hash(der)};}
async function readPackage(root,expected,signerPin,previous=false){
 await directory(root);
 const raw=await bounded(join(root,'package.json'),LIMITS.index),pin=hash(raw),m=parseCanonical(raw);
 check(previous||sha(expected)&&pin===expected,'AB7 production manifest pin mismatch');
 const signed=m.signerSha256!==null,names=(await readdir(root)).sort();check(same(names,signed?['package.json','player','signature.json']:['package.json','player']),'AB7 unexpected production file');
 const b=await verifyBuild(join(root,'player'),m.buildReportSha256);check(same(m,manifest(b,m.signerSha256)),'AB7 production manifest does not match verified payload');
 if(signed){const s=parseCanonical(await bounded(join(root,'signature.json'),4096)),der=Buffer.from(s.publicKey??'','base64'),sig=Buffer.from(s.signature??'','base64');
  check(s.algorithm==='ed25519'&&Object.keys(s).length===3&&der.toString('base64')===s.publicKey&&sig.toString('base64')===s.signature&&sig.length===64&&hash(der)===m.signerSha256&&(previous||sha(signerPin)&&signerPin===m.signerSha256),'AB7 signer pin/encoding');
  const pub=createPublicKey({key:der,type:'spki',format:'der'});check(pub.asymmetricKeyType==='ed25519'&&verify(null,Buffer.concat([domain,raw]),pub,sig),'AB7 signature verification');
 }else check(signerPin==null,'AB7 unsigned package cannot satisfy expected signer');
 check((await bounded(join(root,'package.json'),LIMITS.index)).equals(raw),'AB7 manifest changed');
 return {manifest:m,manifestSha256:pin};
}
export async function verifyProduction(root,expected,signerPin=null){return readPackage(root,expected,signerPin);}
export async function packageProduction(source,sourcePin,destination,{key=null}={}){
 check([source,destination].every(isAbsolute)&&sha(sourcePin)&&slug(basename(destination)),'AB7 explicit source pin and named destination');
 await directory(source);await directory(dirname(destination));const src=await realpath(source),parent=await realpath(dirname(destination)),dest=join(parent,basename(destination));check(outside(src,dest)&&outside(dest,src),'AB7 paths overlap');
 const signer=keyInfo(key),lock=join(parent,'.'+basename(dest)+'.ab7-publish'),stage=join(lock,'stage'),previous=join(lock,'previous');await mkdir(lock);let preserve=false;
 try{
  const exists=await present(dest);let old=null;
  if(exists){old=await readPackage(dest,null,null,true);check(old.manifest.signerSha256===(signer?.pin??null),'AB7 previous signer differs; use new name');}
  const b=await verifyBuild(src,sourcePin),m=manifest(b,signer?.pin??null);
  if(old)check(['profileId','presetId','packageId','target'].every(k=>old.manifest[k]===m[k]),'AB7 previous package identity differs');
  await mkdir(stage);await cp(src,join(stage,'player'),{recursive:true,errorOnExist:true,force:false,dereference:false});
  const raw=canonical(m),pin=hash(raw);await writeFile(join(stage,'package.json'),raw,{flag:'wx'});
  if(signer)await writeFile(join(stage,'signature.json'),canonical({algorithm:'ed25519',publicKey:signer.der.toString('base64'),signature:sign(null,Buffer.concat([domain,raw]),signer.key).toString('base64')}),{flag:'wx'});
  await verifyProduction(stage,pin,signer?.pin);await verifyBuild(src,sourcePin);
  check(await present(dest)===exists,'AB7 destination changed');
  if(old)await verifyProduction(dest,old.manifestSha256,old.manifest.signerSha256);
  return await promoteStaged({stage,dest,previous,failed:join(lock,'failed'),exists},()=>verifyProduction(dest,pin,signer?.pin),v=>{preserve=v;});
 }finally{if(!preserve)await rm(lock,{recursive:true,force:true});}
}
export async function serveProduction(root,pin,signerPin=null,options={}){
 const p=await verifyProduction(root,pin,signerPin);return serveBuild(join(root,'player'),p.manifest.buildReportSha256,options);
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [action,...args]=process.argv.slice(2);let result;
  if(action==='package'&&(args.length===3||args.length===4)){const [src,pin,out,keyPath]=args;const key=keyPath?createPrivateKey(await bounded(keyPath,16384)):null;result=await packageProduction(src,pin,out,{key});}
  else if(action==='verify'&&(args.length===2||args.length===3))result=await verifyProduction(...args);
  else if(action==='serve'&&(args.length===2||args.length===3)){const {server,url}=await serveProduction(...args);console.log('AB7 verified production '+url);for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>{server.closeAllConnections();server.close()});}
  else throw Error('AB7 package <AB5 root> <report pin> <destination> [Ed25519 PEM] | verify/serve <package> <manifest pin> [signer pin]');
  if(result)console.log(canonical(result).toString());
 }catch(e){console.error(e.message);process.exitCode=1;}
}
