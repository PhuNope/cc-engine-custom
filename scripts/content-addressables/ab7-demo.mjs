import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {resolve,join,isAbsolute} from 'node:path';
import {generateKeyPairSync} from 'node:crypto';
import {loadExport} from '../managed-game/export-server.mjs';
import {fixtureRequest} from './ab2-demo.mjs';
import {stageBuild,verifyBuild} from './ab5-build.mjs';
import {packageProduction,verifyProduction} from './ab7-package.mjs';
import {canonical,check} from './ab2-archive.mjs';
import {comparePacked} from './ab7-qualification.mjs';
const [source,pin,out]=process.argv.slice(2);check([source,out].every(isAbsolute),'AB7 demo absolute paths');
const sealed=await loadExport(source,pin),{privateKey}=generateKeyPairSync('ed25519');await mkdir(out,{recursive:true});const cases=[];let baseline=null;
for(const [mode,persist] of [['per-bundle',true],['pack-all',true],['custom',true],['pack-all',false]]){
 const name=mode+(persist?'':'-ram'),request=fixtureRequest(sealed,mode),p=request.config.profiles[0];p.web={persistData:persist,maxInstalledBytes:null,maxArchiveBytes:null,maxBootArchiveBytes:null};
 const req=join(out,name+'-request.json'),stage=join(out,name);await writeFile(req,canonical(request),{flag:'wx'});await mkdir(stage);
 const result=await stageBuild({source,sourcePin:pin,requestPath:req,output:stage,action:'player'});
 const verified=await verifyBuild(stage,result.reportSha256),q=verified.report.qualification;assert.equal(q.source.web.persistData,persist);assert.equal(q.totals.archiveBytes,result.report.summary.archiveBytes);
 const dest=join(out,name+'-production'),pkg=await packageProduction(stage,result.reportSha256,dest,{key:privateKey});
 await verifyProduction(dest,pkg.manifestSha256,pkg.manifest.signerSha256);
 await assert.rejects(verifyProduction(dest,pkg.manifestSha256,'f'.repeat(64)),/signer/);
 const sigPath=join(dest,'signature.json'),sigRaw=await readFile(sigPath),sig=JSON.parse(sigRaw);const sigBytes=Buffer.from(sig.signature,'base64');sigBytes[0]^=1;sig.signature=sigBytes.toString('base64');await writeFile(sigPath,canonical(sig));await assert.rejects(verifyProduction(dest,pkg.manifestSha256,pkg.manifest.signerSha256),/signature verification/);await writeFile(sigPath,sigRaw);
 if(name==='pack-all'){const unsigned=join(out,'unsigned-pack-all');const u=await packageProduction(stage,result.reportSha256,unsigned);await verifyProduction(unsigned,u.manifestSha256);await assert.rejects(verifyProduction(unsigned,u.manifestSha256,pkg.manifest.signerSha256),/unsigned/);await rm(unsigned,{recursive:true});}

 // A bad payload cannot replace an existing intact package.
 const bad=join(stage,'game/config.json'),raw=await readFile(bad);await writeFile(bad,Buffer.concat([raw,Buffer.from(' ')]));
 await assert.rejects(packageProduction(stage,result.reportSha256,dest,{key:privateKey}));
 await verifyProduction(dest,pkg.manifestSha256,pkg.manifest.signerSha256);await writeFile(bad,raw);await verifyBuild(stage,result.reportSha256);
 const failed=join(out,name+'-budget-failed'),badReq=join(out,name+'-budget.json');await mkdir(failed);p.web.maxArchiveBytes=1;await writeFile(badReq,canonical(request),{flag:'wx'});
 await assert.rejects(stageBuild({source,sourcePin:pin,requestPath:badReq,output:failed,action:'player'}),/packed size budget exceeded/);
 await verifyBuild(stage,result.reportSha256);await verifyProduction(dest,pkg.manifestSha256,pkg.manifest.signerSha256);await rm(failed,{recursive:true});
 if(!baseline)baseline=q;const comparison=comparePacked(q,baseline);
 cases.push({name,mode,persist,comparisonToPerBundle:comparison,reportPin:result.reportSha256,playerPin:result.report.playerReceiptSha256,productionPin:pkg.manifestSha256,signerPin:pkg.manifest.signerSha256,packageId:result.report.packageId,totals:q.totals});
}
await writeFile(join(out,'report.json'),canonical({version:1,sourceReceiptSha256:pin,cases}));console.log(JSON.stringify(cases));
