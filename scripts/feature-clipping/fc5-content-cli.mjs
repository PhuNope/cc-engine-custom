// Trusted offline FC5 host tool. Read verified archived GD15 exports; only
// publish signed data blobs into a caller-owned empty staging directory.
import {readFile,writeFile,mkdir,readdir,lstat,realpath} from 'node:fs/promises';
import {resolve,join,dirname,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPrivateKey,createPublicKey,sign,verify,createHash} from 'node:crypto';
import {loadExport} from '../managed-game/export-server.mjs';
import {ABI,NAME,MAX_FILE,check,same,buildInstalled,validateInstalled,buildPatch,dataOnly,objectPath,signaturePayload} from '../managed-game/fc5-contract.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex');
async function plainDirectory(p){check(isAbsolute(p)&&await realpath(p)===p&&(await lstat(p)).isDirectory(),'expected absolute plain directory');return p;}
async function plainFile(p,max){check(isAbsolute(p)&&await realpath(p)===p,'expected trusted absolute file');const m=await lstat(p);check(m.isFile()&&!m.isSymbolicLink()&&m.size>0&&m.size<=max,'file quota');const b=await readFile(p);check(b.length===m.size,'file changed');return b;}
function pin(key){const pub=key.type==='public'?key:createPublicKey(key);check(pub.asymmetricKeyType==='ed25519','Ed25519 required');const der=pub.export({format:'der',type:'spki'});return {keyId:sha(der),spki:der.toString('base64')};}
export function policy(key,publisher,channel,minimumSequence){check(NAME.test(publisher)&&NAME.test(channel)&&Number.isSafeInteger(minimumSequence)&&minimumSequence>=1,'invalid policy');return {version:1,publisher,channel,minimumSequence,keys:[pin(key)]};}
export function signPatch(bytes,m,key){check(key.type==='private','private Ed25519 key required');const {keyId}=pin(key);
 const e={version:1,algorithm:'Ed25519',publisher:m.publisher,channel:m.channel,sequence:m.sequence,keyId,manifestSha256:sha(bytes),manifestBytes:bytes.length};
 const signature=sign(null,signaturePayload(e),key);check(verify(null,signaturePayload(e),createPublicKey(key),signature),'signature self-check failed');return {...e,signature:signature.toString('base64')};
}
export async function readInstalledPackage(root){
 const pkg=await loadExport(await plainDirectory(await realpath(root)));
 const read=p=>{const b=pkg.files.get(p);check(b,'Rebuild archived package with FC5: '+p);return b;};
 const raw=read('fc5-installed.json'),actual=JSON.parse(raw),physical=JSON.parse(read('fc3-receipt.json')),plan=JSON.parse(read('fc4-plan.json'));
 check(physical.fullBaseline!==true,'FC6 full baseline is measurement-only, not an FC5 deployable archive');
 const expected=buildInstalled(physical,plan,pkg.receipt.files,sha(read('resource-manifest.json')),sha(read('fc4-plan.json')));
 check(same(actual,expected),'installed metadata differs from actual archive');
 const checked=validateInstalled(actual);
 for(const [hash,n] of checked.objects){const bytes=read(objectPath(hash));check(bytes.length===n&&sha(bytes)===hash,'archived resource byte mismatch');}
 return {manifest:actual,installedSha256:sha(raw),receiptSha256:pkg.receiptSha256,files:pkg.files};
}
export async function buildSignedPatch({base,candidate,out,request,key}){
 base=await plainDirectory(await realpath(base));candidate=await plainDirectory(await realpath(candidate));out=await plainDirectory(await realpath(out));
 const a=await readInstalledPackage(base),b=await readInstalledPackage(candidate);
 const under=(a,b)=>{const r=relative(a,b);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep));};
 check(!under(base,candidate)&&!under(candidate,base)&&!under(base,out)&&!under(out,base)&&!under(candidate,out)&&!under(out,candidate),'overlapping package directories');
 await plainDirectory(out);check((await readdir(out)).length===0,'staged output must be empty');
 const patch=buildPatch(a.manifest,a.installedSha256,b.manifest,b.installedSha256,request);
 const payload=new Map();
 for(const item of patch.objects){
  const bytes=(item.path===null?a:b).files.get(objectPath(item.sha256));
  check(bytes&&bytes.length===item.bytes&&sha(bytes)===item.sha256,'object drift');
  for(const row of patch.assets.filter(r=>r.sha256===item.sha256))check(dataOnly(row.source,bytes),'forbidden native/executable payload');
  if(item.path!==null)payload.set(item.path,bytes);
 }
 // Verify source inventories a second time immediately before publication.
 const [nextA,nextB]=await Promise.all([readInstalledPackage(base),readInstalledPackage(candidate)]);
 check(nextA.receiptSha256===a.receiptSha256&&nextB.receiptSha256===b.receiptSha256,'archived package changed');
 const raw=Buffer.from(JSON.stringify(patch));check(raw.length<=4*1024*1024,'patch manifest quota');
 const envelope=signPatch(raw,patch,key);
 for(const [p,bytes] of payload){const dest=join(out,p);await mkdir(dirname(dest),{recursive:true});await writeFile(dest,bytes,{flag:'wx'});}
 await writeFile(join(out,'manifest.json'),raw,{flag:'wx'});await writeFile(join(out,'signature.json'),JSON.stringify(envelope),{flag:'wx'});
 for(const [p,bytes] of payload)check(sha(await readFile(join(out,p)))===sha(bytes),'staged object readback mismatch');
 check(sha(await readFile(join(out,'manifest.json')))===envelope.manifestSha256,'staged manifest mismatch');
 return {version:1,abi:ABI,manifestSha256:envelope.manifestSha256,keyId:envelope.keyId,baseReceiptSha256:a.receiptSha256,candidateReceiptSha256:b.receiptSha256,bundleId:patch.bundleId,publisher:patch.publisher,channel:patch.channel,sequence:patch.sequence,assets:patch.assets.length,objects:payload.size,bytes:patch.totalDownloadBytes,reusedBytes:patch.reusedBytes};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [cmd,...args]=process.argv.slice(2);let result;
  if(cmd==='build'&&args.length===5){const [base,candidate,out,requestPath,keyPath]=args;
   const request=JSON.parse(await plainFile(await realpath(requestPath),128*1024)),key=createPrivateKey(await plainFile(await realpath(keyPath),16384));
   result=await buildSignedPatch({base:await realpath(base),candidate:await realpath(candidate),out:await realpath(out),request,key});
  }else if(cmd==='policy'&&args.length===4){const [path,publisher,channel,min]=args;result=policy(createPublicKey(await plainFile(await realpath(path),16384)),publisher,channel,Number(min));}
  else throw Error('Use build <base> <candidate> <empty stage> <request.json> <private.pem> | policy <public.pem> <publisher> <channel> <minimumSequence>');
  process.stdout.write(JSON.stringify(result)+'\n');
 }catch(e){console.error(e.message);process.exitCode=1;}
}
