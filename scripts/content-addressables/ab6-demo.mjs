// Actual AB5 sealed archives + AB6 signed generations. Ephemeral test key is
// never stored. One byte changes in a real retained source text for v2/v3.
import {readFile,writeFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {generateKeyPairSync,sign} from 'node:crypto';
import {loadExport} from '../managed-game/export-server.mjs';
import {verifyBuild,stageBuild} from './ab5-build.mjs';
import {stagePlayer,verifyPlayer} from './ab4-player.mjs';
import {inspectPackage,makeGeneration,signUpdate,verifySignedUpdate,retainBuild,signContent,makeFromFiles} from './ab6-pack.mjs';
import {bytes,signaturePayload} from './ab6-contract.mjs';
import {hash,canonical,check} from './ab2-archive.mjs';
import assert from 'node:assert/strict';
import {tmpdir} from 'node:os';
export async function demo(source,sourcePin,ab5Root,out){
 const sealed=await loadExport(source,sourcePin),fc=JSON.parse(sealed.files.get('fc4-plan.json')),ab5=JSON.parse(await readFile(join(ab5Root,'report.json')));
 const {privateKey,publicKey}=generateKeyPairSync('ed25519'),pem=privateKey.export({format:'pem',type:'pkcs8'});await mkdir(out,{recursive:true});const results=[];
 for(const item of ab5.results){
  const mode=item.mode,baseBuild=await verifyBuild(join(ab5Root,mode),item.pin),baseRoot=baseBuild.content,basePin=baseBuild.report.archiveReceiptSha256,base=await inspectPackage(baseRoot,basePin);
  const old=base.meta.catalog.assets.find(a=>a.type==='source:text'&&base.groups.get(base.meta.assets.get(a.id).archiveId).get(a.objectId).bytes.length>0);
  check(old,'AB6 fixture must include retained editable text');const row=fc.rows.find(r=>r.uuid===old.uuid),path=row.path;check(path.endsWith('.txt'),'AB6 text fixture path');
  const original=Buffer.from(base.groups.get(base.meta.assets.get(old.id).archiveId).get(old.objectId).bytes),changed2=Buffer.from(original),changed3=Buffer.from(original);changed2[0]=original[0]===65?66:65;changed3[0]=original[0]===67?68:67;
  const root=join(out,mode);await mkdir(root);const player=await stagePlayer(source,sourcePin,baseRoot,basePin,join(root,'player')),verified=await verifyPlayer(join(root,'player'),player.pin),witness=JSON.parse(verified.files.get('config.json')).ab6;
  const c2=await makeGeneration(baseRoot,basePin,{version:1,generation:2,changes:[{id:old.id,path,bytes:changed2}]},join(root,'generation-2'));
  const c3=await makeGeneration(join(root,'generation-2'),c2.pin,{version:1,generation:3,changes:[{id:old.id,path,bytes:changed3}]},join(root,'generation-3'));
  const common={baseRoot,basePin,compatibility:witness,publisher:'fixture',channel:'stable',privateKey:pem};
  const v2=join(root,'update-2'),v3=join(root,'update-3');await mkdir(v2);await mkdir(v3);
  const p2=await signUpdate({...common,previousRoot:baseRoot,previousPin:basePin,candidateRoot:join(root,'generation-2'),candidatePin:c2.pin,changes:c2.changes,sequence:2,output:v2});
  const p3=await signUpdate({...common,previousRoot:join(root,'generation-2'),previousPin:c2.pin,candidateRoot:join(root,'generation-3'),candidatePin:c3.pin,changes:c3.changes,sequence:3,output:v3});
  assert.equal(p2.manifest.archives.filter(x=>!x.reuse).length,1);assert.equal(p3.manifest.archives.filter(x=>!x.reuse).length,1);
  const wrong={...p2.manifest,abi:'0'.repeat(64)},raw=bytes(wrong),env={...p2.envelope,manifestSha256:hash(raw),manifestBytes:raw.length};env.signature=sign(null,signaturePayload(env),privateKey).toString('base64');
  // Test-only signed incompatible manifest, not a valid published update.
  await writeFile(join(root,'incompatible-manifest.json'),raw);await writeFile(join(root,'incompatible-signature.json'),bytes(env));
  // Exercise the same Editor retain/sign-content host entry points.
  if(mode==='pack-all'){
    const stage=join(root,'ab5-base');await mkdir(stage);const r=await stageBuild({source,sourcePin,requestPath:join(ab5Root,mode+'-request.json'),output:stage,action:'player'});
    const retained=join(root,'retained-base');await retainBuild(stage,r.reportSha256,retained);const b=await verifyBuild(retained,r.reportSha256);
    const temp=await mkdtemp(join(tmpdir(),'ab6-signing-fixture-'));
    try{
      const keyFile=join(temp,'test-key.pem'),requestFile=join(temp,'request.json'),data=join(temp,'new-text.txt'),genReq=join(temp,'generation.json'),localCandidate=join(root,'raw-candidate');
      await writeFile(keyFile,pem,{flag:'wx',mode:0o600});await writeFile(data,changed2,{flag:'wx'});
      await writeFile(genReq,canonical({version:1,generation:2,changes:[{id:old.id,path,file:data,sha256:hash(changed2)}]}),{flag:'wx'});
      const candidate=await makeFromFiles(b.content,b.report.archiveReceiptSha256,genReq,localCandidate);assert.equal(candidate.pin,c2.pin);
      await writeFile(requestFile,canonical({publisher:'fixture',channel:'stable',sequence:2,changes:candidate.changes}),{flag:'wx'});
      const signed=await signContent({baseRoot:retained,basePin:r.reportSha256,previousRoot:b.content,previousPin:b.report.archiveReceiptSha256,candidateRoot:localCandidate,candidatePin:candidate.pin,requestFile,keyFile,output:join(root,'signed-editor-content')});
      assert.equal(signed.manifest.nextReceiptSha256,c2.pin);assert.equal(signed.downloadBytes,p2.downloadBytes);
    }finally{await rm(temp,{recursive:true,force:true});}
  }
  results.push({mode,playerPin:player.pin,basePin,assetId:old.id,oldSha:hash(original),v2Sha:hash(changed2),v3Sha:hash(changed3),v2Pin:c2.pin,v3Pin:c3.pin,trust:p2.trust,updates:[{generation:2,downloadBytes:p2.downloadBytes,changed:p2.manifest.archives.filter(x=>!x.reuse).map(x=>x.id)},{generation:3,downloadBytes:p3.downloadBytes,changed:p3.manifest.archives.filter(x=>!x.reuse).map(x=>x.id)}]});
 }
 const report={version:1,scope:'actual archived WebGL2 base + signed byte-diff generations',sourceReceiptSha256:sourcePin,results};await writeFile(join(out,'report.json'),canonical(report));console.log(JSON.stringify(report));return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const [source,pin,ab5,out]=process.argv.slice(2);check([source,ab5,out].every(isAbsolute),'AB6 demo arguments');await demo(source,pin,ab5,out)}catch(e){console.error(e.stack);process.exitCode=1}}
