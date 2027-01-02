// Verified, literal loopback archive server. No loose payload fallback,
// directory traversal, dynamic project execution, compression or deployment.
import {createServer} from 'node:http';
import {readFile,lstat} from 'node:fs/promises';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifyPackage} from './ab2-package.mjs';
import {hash,check} from './ab2-archive.mjs';
import {admitMetadata} from './ab3-metadata.mjs';
import {LIMITS} from './ab0-wire.mjs';
const modules=['ab0-wire.mjs','ab3-metadata.mjs','ab3-cache.mjs','ab3-provider.mjs','ab3-demo.html','ab3-demo-page.mjs'];
export async function packageSnapshot(root,pin){
    const verified=await verifyPackage(root,pin),files=new Map();
    for(const name of ['ab2-receipt.json','catalog.json','pins.json',...verified.catalog.archives.map(a=>a.alias)]){
        const path=join(root,name),st=await lstat(path),expected=verified.catalog.archives.find(a=>a.alias===name);
        const ap=expected&&verified.pins.archives.find(p=>p.id===expected.id);
        check(st.isFile()&&!st.isSymbolicLink()&&st.size<=(ap?.bytes??LIMITS.index),'snapshot file');
        const b=await readFile(path);check(b.length===st.size&&(!ap||hash(b)===ap.sha256),'snapshot drift');files.set(name,b);
    }
    await admitMetadata(files.get('ab2-receipt.json'),files.get('catalog.json'),files.get('pins.json'),pin);
    return {files,verified};
}
export async function serveArchives(packages,{fault,observe}={}){
    // All packages come from caller-selected roots + independently pinned
    // receipts, not request paths. Serve immutable copies.
    const files=new Map(),pins={};
    let bytes=0;
    for(const {prefix,root,pin} of packages){
        check(typeof prefix==='string'&&/^[a-z0-9-]{1,40}$/.test(prefix)&&!Object.hasOwn(pins,prefix),'package prefix');
        const snapshot=await packageSnapshot(root,pin);pins[prefix]=pin;
        for(const [name,b] of snapshot.files){bytes+=b.length;check(bytes<=LIMITS.file+32*LIMITS.index,'server total quota');files.set('/'+prefix+'/'+name,b);}
    }
    for(const n of modules)files.set('/'+n,await readFile(new URL(n,import.meta.url)));
    files.set('/',files.get('/ab3-demo.html'));
    files.set('/packages.json',Buffer.from(JSON.stringify(pins)));
    const server=createServer(async(req,res)=>{
        let status=404,body=Buffer.alloc(0),sent=0,range=null;
        const path=req.url,b=files.get(path),start=performance.now();
        const valid=req.headers.host==='127.0.0.1:'+server.address().port&&['GET','HEAD'].includes(req.method)&&b!==undefined;
        let headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Type':path==='/'||path?.endsWith('.html')?'text/html; charset=utf-8':path?.endsWith('.mjs')?'text/javascript; charset=utf-8':path?.endsWith('.json')?'application/json':'application/octet-stream'};
        if(valid){
            status=200;body=b;
            if(path.endsWith('.data')){
                headers['Accept-Ranges']='bytes';
                if(req.headers.range!==undefined){
                    const m=/^bytes=(0|[1-9][0-9]*)-(0|[1-9][0-9]*)$/.exec(req.headers.range),s=m?Number(m[1]):-1,e=m?Number(m[2]):-1;
                    if(!Number.isSafeInteger(s)||!Number.isSafeInteger(e)||s<0||e<s||e>=b.length){status=416;body=Buffer.alloc(0);headers['Content-Range']='bytes */'+b.length;}
                    else{status=206;range=[s,e];body=b.subarray(s,e+1);headers['Content-Range']='bytes '+s+'-'+e+'/'+b.length;}
                }
            }else if(req.headers.range!==undefined){status=416;body=Buffer.alloc(0);}
        }
        headers['Content-Length']=body.length;
        // Only trusted test harness supplies a fault injector. CLI does not.
        const f=valid&&path.endsWith('.data')?fault?.({path,range,status,body:Buffer.from(body),headers:{...headers}}):null;
        if(f){status=f.status??status;body=f.body??body;headers=f.headers??headers;}
        let recorded=false;const record=closed=>{if(recorded)return;recorded=true;observe?.({path,method:req.method,range,status,declaredBytes:Number(headers['Content-Length']),sentBytes:sent,completed:!closed,elapsedMs:performance.now()-start});};
        res.once('finish',()=>record(false));res.once('close',()=>record(!res.writableFinished));
        if(f?.delayMs)await new Promise(ok=>setTimeout(ok,f.delayMs));
        if(res.destroyed)return;
        res.writeHead(status,headers);
        if(req.method==='HEAD'){res.end();return;}
        if(f?.truncate){const part=body.subarray(0,Math.max(0,body.length-1));sent=part.length;res.write(part,()=>res.destroy());return;}
        if(f?.chunkDelay){for(let at=0;at<body.length&&!res.destroyed;at+=1024){const part=body.subarray(at,at+1024);sent+=part.length;res.write(part);await new Promise(ok=>setTimeout(ok,f.chunkDelay));}if(!res.destroyed)res.end();return;}
        sent=body.length;res.end(body);
    });
    await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});
    return {server,url:'http://127.0.0.1:'+server.address().port+'/',pins};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    try{const [root,pin]=process.argv.slice(2);check(process.argv.length===4&&isAbsolute(root),'usage: ab3-serve.mjs <absolute AB2 package> <receipt SHA256>');const {server,url}=await serveArchives([{prefix:'package',root,pin}]);console.log('AB3 provider demo '+url+' (Ctrl+C to stop)');for(const s of ['SIGINT','SIGTERM'])process.on(s,()=>{server.closeAllConnections();server.close();});}
    catch(e){console.error(e.message);process.exitCode=1;}
}
