// Exercise the same AB5 worker from an independently pinned existing real
// compiler export. For fresh saved projects the Editor queues GD15/FC4 first.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {loadExport} from '../managed-game/export-server.mjs';
import {fixtureRequest} from './ab2-demo.mjs';
import {stageBuild,verifyBuild,serveBuild} from './ab5-build.mjs';
import {canonical,hash,check} from './ab2-archive.mjs';
export async function demo(source,pin,out){
 const sealed=await loadExport(source,pin);await mkdir(out,{recursive:true});const results=[];
 for(const mode of ['per-bundle','pack-all','custom']){
  const request=fixtureRequest(sealed,mode),requestPath=join(out,mode+'-request.json');await writeFile(requestPath,canonical(request),{flag:'wx'});
  const content=join(out,mode+'-content'),player=join(out,mode);await mkdir(content);await mkdir(player);
  const c=await stageBuild({source,sourcePin:pin,requestPath,output:content,action:'content'});
  const p=await stageBuild({source,sourcePin:pin,requestPath,output:player,action:'player'});
  assert.deepEqual(c.report.archives,p.report.archives);assert.equal(c.report.archiveReceiptSha256,p.report.archiveReceiptSha256);
  assert.equal(c.report.playerReceiptSha256,null);await assert.rejects(serveBuild(content,c.reportSha256),/content-only/);
  await verifyBuild(player,p.reportSha256);await assert.rejects(verifyBuild(player,'0'.repeat(64)),/pin mismatch/);
  results.push({mode,pin:p.reportSha256,contentPin:c.reportSha256,playerPin:p.report.playerReceiptSha256,archivePin:p.report.archiveReceiptSha256,archiveBytes:p.report.summary.archiveBytes,playerBytes:p.report.playerBytes,archives:p.report.archives});
 }
 const previous=results[0],previousRoot=join(out,previous.mode),oldBytes=await readFile(join(previousRoot,'ab5-report.json'));
 const sameReq=fixtureRequest(sealed,'per-bundle'),badRequest=join(out,'old-request.json'),failed=join(out,'rejected');await mkdir(failed);await writeFile(badRequest,canonical(sameReq),{flag:'wx'});
 await assert.rejects(stageBuild({source,sourcePin:pin,requestPath:badRequest,output:failed,action:'update-previous',previousRoot,previousPin:previous.pin}),/newer generation/);
 assert.deepEqual(await readFile(join(previousRoot,'ab5-report.json')),oldBytes);
 const updated=fixtureRequest(sealed,'per-bundle');updated.config.profiles[0].generation=2;
 const req=join(out,'updated-request.json'),dest=join(out,'updated');await writeFile(req,canonical(updated),{flag:'wx'});await mkdir(dest);
 const u=await stageBuild({source,sourcePin:pin,requestPath:req,output:dest,action:'update-previous',previousRoot,previousPin:previous.pin});
 assert.equal(u.report.delta.reused.length,previous.archives.length);assert.equal(u.report.delta.newBytes,0);assert.deepEqual(await readFile(join(previousRoot,'ab5-report.json')),oldBytes);
 const updatedPin=u.reportSha256;
 const corruptPath=join(dest,'game/content',u.report.archives[0].id+'.data'),bytes=await readFile(corruptPath),bad=Buffer.from(bytes);bad[bad.length-1]^=1;
 await writeFile(corruptPath,bad);await assert.rejects(verifyBuild(dest,updatedPin));await writeFile(corruptPath,bytes);await verifyBuild(dest,updatedPin);
 const summary={version:1,scope:'AB5 actual sealed-export worker content/player equality and local update',sourceReceiptSha256:pin,results,update:{pin:updatedPin,previousPin:previous.pin,delta:u.report.delta}};
 await writeFile(join(out,'report.json'),canonical(summary));console.log(JSON.stringify(summary));return summary;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [source,pin,out]=process.argv.slice(2);check(process.argv.length===5&&isAbsolute(source)&&isAbsolute(out),'AB5 demo <source> <pin> <new-output>');await demo(source,pin,out);}catch(e){console.error(e.stack);process.exitCode=1;}
}
