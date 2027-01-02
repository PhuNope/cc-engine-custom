// Full AB8 same source/profile across real physical layouts, including
// nonempty lazy/shared and signed DLC. Fixture key never leaves memory.
import assert from 'node:assert/strict';
import {mkdir,writeFile,readFile,cp} from 'node:fs/promises';
import {join,isAbsolute} from 'node:path';
import {generateKeyPairSync,sign} from 'node:crypto';
import {deriveFixture,requestFixture,DLC_ID} from './ab8-fixture.mjs';
import {migrateLoose,verifyMigration} from './ab8-migrate.mjs';
import {packageProduction,verifyProduction} from './ab7-package.mjs';
import {verifyBuild} from './ab5-build.mjs';
import {verifyPlayer} from './ab4-player.mjs';
import {inspectPackage,makeGeneration,signUpdate} from './ab6-pack.mjs';
import {bytes,signaturePayload} from './ab6-contract.mjs';
import {canonical,hash,check} from './ab2-archive.mjs';
const [source,pin,out]=process.argv.slice(2);check([source,out].every(isAbsolute),'AB8 absolute fixture paths');
await mkdir(out,{recursive:true});const loose=join(out,'loose-source'),fixture=await deriveFixture(source,pin,loose),{sealed}=fixture;
const {privateKey}=generateKeyPairSync('ed25519'),pem=privateKey.export({format:'pem',type:'pkcs8'}),results=[];
const oldReceipt=await readFile(join(loose,'export-receipt.json'));let logical=null,enginePin=null;
for(const mode of ['per-bundle','pack-all','custom']){
 const request=requestFixture(sealed,mode),req=join(out,mode+'-request.json');await writeFile(req,canonical(request),{flag:'wx'});
 const migration=join(out,mode+'-migration'),r=await migrateLoose({source:loose,sourcePin:fixture.pin,requestPath:req,output:migration});
 await verifyMigration(migration,r.manifestSha256);await assert.rejects(migrateLoose({source:loose,sourcePin:fixture.pin,requestPath:req,output:migration}),/already exists/);
 await assert.rejects(migrateLoose({source:loose,sourcePin:'0'.repeat(64),requestPath:req,output:join(out,mode+'-bad')}),/receipt changed/);
 await verifyMigration(migration,r.manifestSha256);assert.deepEqual(await readFile(join(loose,'export-receipt.json')),oldReceipt);
 const stale=structuredClone(request);stale.inventory.assets.find(a=>a.uuid===DLC_ID.slice(0,-1)).sourceSha256='f'.repeat(64);stale.sourceFingerprint=hash(canonical(stale.inventory));
 const stalePath=join(out,mode+'-stale.json');await writeFile(stalePath,canonical(stale),{flag:'wx'});
 await assert.rejects(migrateLoose({source:loose,sourcePin:fixture.pin,requestPath:stalePath,output:join(out,mode+'-stale')}),/source\/retained mismatch/);await verifyMigration(migration,r.manifestSha256);

 const b=await verifyBuild(join(migration,'player'),r.buildReportSha256),production=join(out,mode+'-production'),pkg=await packageProduction(join(migration,'player'),r.buildReportSha256,production,{key:privateKey});await verifyProduction(production,pkg.manifestSha256,pkg.manifest.signerSha256);
 const root=join(out,mode);await mkdir(root);await cp(join(migration,'player/game'),join(root,'player'),{recursive:true});
 const v=await verifyPlayer(join(root,'player'),b.report.playerReceiptSha256),cfg=JSON.parse(v.files.get('config.json')),baseRoot=join(root,'player/content'),basePin=b.report.archiveReceiptSha256,base=await inspectPackage(baseRoot,basePin);
 const cat=base.meta.catalog,shape={assets:cat.assets.map(a=>({id:a.id,uuid:a.uuid,type:a.type,address:a.address,labels:a.labels,objectId:a.objectId,bundleId:a.bundleId,dependencies:a.dependencies})),bundles:cat.bundles.map(x=>({id:x.id,dependencies:x.dependencies}))};
 if(logical)assert.deepEqual(shape,logical,'logical content differs across modes');else logical=shape;
 if(enginePin)assert.equal(v.receipt.engineSha256,enginePin);else enginePin=v.receipt.engineSha256;
 assert.ok(cat.bundles.some(x=>x.id.startsWith('ab-shared-')),'nonempty generated shared bundle missing');
 const shared=cat.assets.filter(a=>a.address==='ui/shared'||a.address==='levels/shared');assert.equal(shared.length,2);assert.equal(shared[0].objectId,shared[1].objectId);
 const sharedArchive=base.meta.assets.get(shared[0].id).archiveId;assert.equal(sharedArchive,base.meta.assets.get(shared[1].id).archiveId);
 const old=cat.assets.find(a=>a.id===DLC_ID),route=base.meta.assets.get(old.id).archiveId;assert.ok(old?.address==='dlc/season');const path='assets/ab8dlc/season.txt';
 const original=Buffer.from(base.groups.get(route).get(old.objectId).bytes),changed2=Buffer.from(original),changed3=Buffer.from(original);changed2[changed2.length-1]=50;changed3[changed3.length-1]=51;
 const c2=await makeGeneration(baseRoot,basePin,{version:1,generation:2,changes:[{id:DLC_ID,path,bytes:changed2}]},join(root,'generation-2'));
 const c3=await makeGeneration(join(root,'generation-2'),c2.pin,{version:1,generation:3,changes:[{id:DLC_ID,path,bytes:changed3}]},join(root,'generation-3'));
 const common={baseRoot,basePin,compatibility:cfg.ab6,publisher:'ab8-fixture',channel:'stable',privateKey:pem};
 const u2=join(root,'update-2'),u3=join(root,'update-3');await mkdir(u2);await mkdir(u3);
 const p2=await signUpdate({...common,previousRoot:baseRoot,previousPin:basePin,candidateRoot:join(root,'generation-2'),candidatePin:c2.pin,changes:c2.changes,sequence:2,output:u2});
 const p3=await signUpdate({...common,previousRoot:join(root,'generation-2'),previousPin:c2.pin,candidateRoot:join(root,'generation-3'),candidatePin:c3.pin,changes:c3.changes,sequence:3,output:u3});
 for(const p of [p2,p3])assert.deepEqual(p.manifest.archives.filter(a=>!a.reuse).map(a=>a.id),[route],'DLC changes unrelated archives');
 const wrong={...p2.manifest,abi:'0'.repeat(64)},raw=bytes(wrong),env={...p2.envelope,manifestSha256:hash(raw),manifestBytes:raw.length};env.signature=sign(null,signaturePayload(env),privateKey).toString('base64');
 await writeFile(join(root,'incompatible-manifest.json'),raw);await writeFile(join(root,'incompatible-signature.json'),bytes(env));
 results.push({mode,restartPersistent:true,packageId:cat.packageId,playerPin:v.pin,basePin,assetId:DLC_ID,oldSha:hash(original),v2Sha:hash(changed2),v3Sha:hash(changed3),v2Pin:c2.pin,v3Pin:c3.pin,trust:p2.trust,
  migrationPin:r.manifestSha256,productionPin:pkg.manifestSha256,signerPin:pkg.manifest.signerSha256,reportPin:b.reportSha256,sourceFingerprint:b.report.sourceFingerprint,totals:b.report.qualification.totals,bootArchiveIds:b.report.qualification.bootArchiveIds,sharedArchive,dlcArchive:route,sharedIds:shared.map(a=>a.id),archives:b.report.archives,updates:[{generation:2,downloadBytes:p2.downloadBytes,changed:[route]},{generation:3,downloadBytes:p3.downloadBytes,changed:[route]}]});
}
await writeFile(join(out,'report.json'),canonical({version:1,scope:'derived raw qualification fixture; actual compiled FC8 engine and baked scene unchanged; legacy source retained',originalSourcePin:pin,sourceReceiptSha256:fixture.pin,enginePin,logical,results}));console.log(JSON.stringify(results.map(r=>({mode:r.mode,archives:r.totals.archives,boot:r.totals.bootArchiveBytes,total:r.totals.archiveBytes,shared:r.sharedArchive,dlc:r.dlcArchive,patch:r.updates[0].downloadBytes}))));
