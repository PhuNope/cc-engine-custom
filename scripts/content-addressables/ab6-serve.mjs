// Verified immutable loopback fixture. No external upload or static file path
// lookup from URLs. Test-only faults are injected by the owning harness.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyPlayer} from './ab4-player.mjs';
import {inspectPackage,verifySignedUpdate} from './ab6-pack.mjs';
import {check} from './ab6-contract.mjs';
export async function serveDemo(root,row,{observe,fault}={}){
 const player=await verifyPlayer(join(root,'player'),row.playerPin),base=(await inspectPackage(join(root,'player/content'),row.basePin)).meta,v2=(await inspectPackage(join(root,'generation-2'),row.v2Pin)).meta;
 const cfg=JSON.parse(player.files.get('config.json')),files=new Map([...player.files].map(([k,v])=>['/'+k,v]));files.set('/',files.get('/index.html'));
 for(const [n,old] of [[2,base],[3,v2]]){
  const dir=join(root,'update-'+n),m=await verifySignedUpdate(dir,base,old,cfg.ab6,row.trust);
  for(const f of ['manifest.json','signature.json','ab2-receipt.json','catalog.json','pins.json',...m.archives.filter(a=>!a.reuse).map(a=>a.alias)])files.set('/update-'+n+'/'+f,await readFile(join(dir,f)));
 }
 const invalid={manifest:await readFile(join(root,'incompatible-manifest.json')),signature:await readFile(join(root,'incompatible-signature.json'))};
 files.set('/demo-info.json',Buffer.from(JSON.stringify(row)));
 const server=createServer(async(req,res)=>{
  let path=req.url,body=files.get(path),status=200;
  if(!body||req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port||req.headers.range!==undefined){status=404;body=Buffer.alloc(0);}
  let wait=0;
  if(status===200&&fault){const f=fault(path,Buffer.from(body),invalid);if(f){body=f.body??body;status=f.status??status;wait=f.delayMs??0;}}
  observe?.({path,status,bytes:body.length});if(wait)await new Promise(ok=>setTimeout(ok,wait));if(res.destroyed)return;
  res.writeHead(status,{'Content-Length':body.length,'Cache-Control':'no-store','Content-Type':path==='/'||path.endsWith('.html')?'text/html':/\.(mjs|js)$/.test(path)?'text/javascript':path.endsWith('.json')?'application/json':'application/octet-stream'});res.end(body);
 });
 await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});return {server,url:'http://127.0.0.1:'+server.address().port+'/'};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [root,mode='pack-all']=process.argv.slice(2);check(isAbsolute(root),'absolute demo output path');const r=JSON.parse(await readFile(join(root,'report.json'))),row=r.results.find(a=>a.mode===mode);check(row,'unknown packing mode');const {server,url}=await serveDemo(join(root,mode),row);console.log('AB6 signed update demo '+url+' (Ctrl+C to stop)');for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>{server.closeAllConnections();server.close()});}catch(e){console.error(e.message);process.exitCode=1;}
}
