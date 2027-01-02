// Create a NEW verified archived player from two independently pinned
// inputs. Old sealed exports and AB2 packages remain untouched.
import {readFile,writeFile,lstat,mkdir,mkdtemp,readdir,rename,rm,realpath} from 'node:fs/promises';
import {join,dirname,basename,resolve,isAbsolute,relative,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createServer} from 'node:http';
import {loadExport} from '../managed-game/export-server.mjs';
import {classify} from './ab0-source-audit.mjs';
import {packageSnapshot} from './ab3-serve.mjs';
import {hash,canonical,check,cancel} from './ab2-archive.mjs';
import {applyBF6,verifyBF6Player} from '../bundle-feature-stripping/bf6-player.mjs';
import {parseCanonical,LIMITS} from './ab0-contract.mjs';
const modules=['ab0-wire.mjs','ab3-cache.mjs','ab3-metadata.mjs','ab3-provider.mjs','ab4-native-table.mjs','ab4-resource-package.mjs','ab6-contract.mjs','ab6-journal.mjs','ab6-session.mjs'];
const htmlTypes={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',mjs:'text/javascript; charset=utf-8',json:'application/json',wasm:'application/wasm'};
const safe=p=>typeof p==='string'&&p.length<=240&&p.split('/').every(x=>(p.startsWith('engine/modules/')?/^[A-Za-z0-9][A-Za-z0-9._-]*$/:/^[a-z0-9][a-z0-9._-]*$/).test(x)&&!x.endsWith('.')&&!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/.test(x));
const sum=rows=>rows.reduce((n,r)=>n+r.bytes,0);
const permitted=p=>p.startsWith('content/')&&(p.endsWith('.data')||['content/ab2-receipt.json','content/catalog.json','content/pins.json'].includes(p))||['config.json','index.html','bf4-admission.json','bf5-binding.json','bf6-graphics.json'].includes(p)||classify(p)==='executable-runtime'||classify(p)==='runtime-binary';
async function readPlain(path,max){const st=await lstat(path);check(st.isFile()&&!st.isSymbolicLink()&&st.size<=max,'AB4 invalid file');const bytes=await readFile(path);check(bytes.length===st.size,'AB4 file changed');return bytes;}
export async function makePlayer(source,sourcePin,packageRoot,packagePin,{persistData=true,bf6=null}={}){
    check(typeof persistData==='boolean','AB7 invalid persistent cache choice');
    check(/^[a-f0-9]{64}$/.test(sourcePin)&&/^[a-f0-9]{64}$/.test(packagePin),'AB4 exact source and package pins required');
    const sealed=await loadExport(source,sourcePin),snapshot=await packageSnapshot(packageRoot,packagePin);
    const {receipt,catalog}=snapshot.verified;
    check(receipt.sourceReceiptSha256===sourcePin,'AB4 archive source differs');
    const actual=[...sealed.files].filter(([p])=>classify(p)==='runtime-resource');
    check(actual.length===receipt.runtime.length&&actual.every(([p,b])=>receipt.runtime.some(r=>r.path===p&&r.bytes===b.length&&r.objectId===hash(b))),'AB4 runtime route/content differs');
    const retained=JSON.parse(sealed.files.get('fc4-plan.json')).rows.filter(r=>r.decision==='keep'),rawAssets=catalog.assets.filter(a=>!a.type.startsWith('source:native-')&&!a.type.startsWith('source:imported-'));
    check(rawAssets.length===retained.length&&rawAssets.every(a=>retained.some(r=>r.uuid===a.uuid&&r.sha256===a.objectId&&r.bundle===a.bundleId)),'AB4 retained source differs');
    const cfg=JSON.parse(sealed.files.get('config.json'));check(!cfg.ab4,'AB4 already archived');
    const installed=JSON.parse(sealed.files.get('fc5-installed.json'));
    const witness={version:1,abi:catalog.abi,toolchain:installed.toolchain,capabilities:installed.capabilities,engine:installed.engine,loaders:installed.loaders};
    check(hash(canonical({toolchain:witness.toolchain,capabilities:witness.capabilities,engine:witness.engine,loaders:witness.loaders}))===witness.abi,'AB6 installed FC5 witness differs');
    cfg.ab6=witness;delete cfg.fc5InstalledSha256;
    const files=new Map();
    for(const [p,b] of sealed.files){
        const category=classify(p);check(category!=='unclassified','AB4 unclassified content');
        if(['bootstrap','executable-runtime','runtime-binary'].includes(category))files.set(p,b);
    }
    // Migrate the verified FC5 witness, never enable the legacy loose loader
    // in an archive-backed player. AB6 is the explicit signed update API.
    files.delete('fc5-contract.mjs');files.delete('fc5-resource-loader.mjs');
    cfg.ab4={version:1,receiptSha256:packagePin,packageId:catalog.packageId,generation:catalog.generation,persistData};
    files.set('config.json',canonical(cfg));
    // Change precisely the two reviewed boot readers. Engine executable is
    // copied byte-for-byte; source/export receipts cannot imply this new shell.
    files.set('game-entry.mjs',await readFile(new URL('../managed-game/game-entry.mjs',import.meta.url)));
    if(files.has('camera-pipeline.mjs'))files.set('camera-pipeline.mjs',await readFile(new URL('../managed-game/crp-builtin/camera-pipeline.mjs',import.meta.url)));
    for(const name of modules)files.set(name,await readFile(new URL(name,import.meta.url)));
    for(const [p,b] of snapshot.files)files.set('content/'+p,b);
    if(bf6){await applyBF6(files,cfg,bf6);files.set('config.json',canonical(cfg));}
    const inventory=[...files].sort(([a],[b])=>a<b?-1:a>b?1:0).map(([path,b])=>({path,bytes:b.length,sha256:hash(b)}));
    check(new Set(inventory.map(r=>r.path.toLowerCase())).size===inventory.length&&inventory.every(r=>safe(r.path)&&permitted(r.path))&&sum(inventory)<=LIMITS.file+64*1024*1024,'AB4 player inventory');
    const r={version:1,status:'archived-webgl2-player-candidate',sourceReceiptSha256:sourcePin,archiveReceiptSha256:packagePin,packageId:catalog.packageId,generation:catalog.generation,packingMode:catalog.packingMode,engineSha256:hash(files.get(cfg.entry.slice(1))),files:inventory,totalBytes:sum(inventory)};
    const raw=canonical(r);return {files,receipt:r,raw,pin:hash(raw)};
}
export async function verifyPlayer(root,expectedPin){
    check(/^[a-f0-9]{64}$/.test(expectedPin),'AB4 independent player receipt pin required');
    const st=await lstat(root);check(st.isDirectory()&&!st.isSymbolicLink(),'AB4 player root');
    const raw=await readPlain(join(root,'ab4-player.json'),LIMITS.index);check(hash(raw)===expectedPin,'AB4 player receipt pin');
    const r=parseCanonical(raw);check(r.version===1&&r.status==='archived-webgl2-player-candidate'&&Array.isArray(r.files)&&r.files.length<=8192&&/^[a-f0-9]{64}$/.test(r.archiveReceiptSha256),'AB4 player receipt');
    const files=new Map();let last='',total=0;const folded=new Set();
    for(const f of r.files){check(safe(f.path)&&permitted(f.path)&&!folded.has(f.path.toLowerCase())&&f.path>last&&Number.isSafeInteger(f.bytes)&&f.bytes>=0&&f.bytes<=LIMITS.file,'AB4 file record');folded.add(f.path.toLowerCase());last=f.path;total+=f.bytes;check(total<=LIMITS.file+64*1024*1024,'AB4 total budget');
        let parent=root;for(const seg of f.path.split('/').slice(0,-1)){parent=join(parent,seg);const dir=await lstat(parent);check(dir.isDirectory()&&!dir.isSymbolicLink(),'AB4 linked directory');}
        const b=await readPlain(join(root,f.path),f.bytes);check(b.length===f.bytes&&hash(b)===f.sha256,'AB4 player file changed '+f.path);files.set(f.path,b);}
    const names=[];let visits=0;async function walk(dir,prefix='',depth=0){check(depth<=16,'AB4 inventory depth');for(const e of await readdir(dir,{withFileTypes:true})){check(++visits<=16384,'AB4 inventory quota');const p=prefix+e.name;check(safe(p)&&!e.isSymbolicLink(),'AB4 invalid inventory');if(e.isDirectory())await walk(join(dir,e.name),p+'/',depth+1);else{check(e.isFile(),'AB4 invalid file');names.push(p);}}}
    await walk(root);check(total===r.totalBytes&&names.length===files.size+1&&names.every(p=>p==='ab4-player.json'||files.has(p)),'AB4 loose or missing inventory');
    const cfg=JSON.parse(files.get('config.json'));check(cfg.ab4?.version===1&&(cfg.ab4.persistData===undefined||typeof cfg.ab4.persistData==='boolean')&&cfg.ab4.receiptSha256===r.archiveReceiptSha256&&cfg.ab4.packageId===r.packageId&&cfg.ab4.generation===r.generation&&hash(files.get(cfg.entry.slice(1)))===r.engineSha256,'AB4 config/engine pin');
    const p=await packageSnapshot(join(root,'content'),r.archiveReceiptSha256);check(p.verified.receipt.sourceReceiptSha256===r.sourceReceiptSha256&&p.verified.catalog.packageId===r.packageId&&p.verified.catalog.packingMode===r.packingMode&&p.verified.catalog.generation===r.generation,'AB4 archive identity');
    if(cfg.bf6)verifyBF6Player(files,cfg,r,p.verified.catalog);else check(!files.has('bf4-admission.json')&&!files.has('bf5-binding.json'),'BF6 unexpected admission files');
    // Second verified snapshot must be identical to the first outer receipt.
    for(const [name,b] of p.files)check(files.get('content/'+name)?.equals(b),'AB4 archive changed between checks');
    return {files,receipt:r,pin:expectedPin};
}
export async function stagePlayer(source,sourcePin,packageRoot,packagePin,output,{signal,persistData=true,bf6=null}={}){
    cancel(signal);check([source,packageRoot,output].every(isAbsolute),'AB4 absolute paths required');const p=await makePlayer(source,sourcePin,packageRoot,packagePin,{persistData,bf6});
    const parentRequested=dirname(output),st=await lstat(parentRequested);check(st.isDirectory()&&!st.isSymbolicLink(),'AB4 output parent');const parent=resolve(await realpath(parentRequested)),dest=join(parent,basename(output));
    check(safe(basename(output)),'AB4 safe output name');
    for(const input of [source,packageRoot]){const inp=await realpath(input),r=relative(inp,dest),q=relative(dest,inp);check(r.startsWith('..'+sep)||r==='..'||isAbsolute(r),'AB4 output overlaps source');check(q.startsWith('..'+sep)||q==='..'||isAbsolute(q),'AB4 output overlaps source');}
    const lock=dest+'.ab4-lock';await mkdir(lock);let stage,promoted=false;
    try{
        // AB4 deliberately only publishes a new directory. AB5 handles editor
        // build queue replacement and rollback, never replaces arbitrary files.
        try{await lstat(dest);throw Error('AB4 output already exists');}catch(e){if(e.code!=='ENOENT')throw e;}
        stage=await mkdtemp(join(parent,'.ab4-stage-'));
        for(const [name,b] of p.files){cancel(signal);await mkdir(dirname(join(stage,name)),{recursive:true});await writeFile(join(stage,name),b,{flag:'wx'});}
        await writeFile(join(stage,'ab4-player.json'),p.raw,{flag:'wx'});await verifyPlayer(stage,p.pin);cancel(signal);
        try{await lstat(dest);throw Error('AB4 output appeared');}catch(e){if(e.code!=='ENOENT')throw e;}
        await rename(stage,dest);promoted=true;
        await verifyPlayer(dest,p.pin);return {receipt:p.receipt,pin:p.pin};
    }catch(e){if(promoted){await rename(dest,stage);promoted=false;}throw e;}
    finally{if(stage&&!promoted)await rm(stage,{recursive:true,force:true});await rm(lock,{recursive:true,force:true});}
}
export async function servePlayer(root,pin,{observe,fault}={}){
    const sealed=await verifyPlayer(root,pin);
    const server=createServer(async(req,res)=>{
        const path=req.url==='/'?'index.html':req.url?.slice(1),b=sealed.files.get(path);
        let body=b??Buffer.alloc(0),status=200,range=null;
        const valid=b!==undefined&&req.headers.host==='127.0.0.1:'+server.address().port&&['GET','HEAD'].includes(req.method);
        if(!valid){status=404;body=Buffer.alloc(0);}
        const headers={'Content-Type':htmlTypes[path?.split('.').at(-1)]??'application/octet-stream','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
        if(valid&&path.endsWith('.data')){headers['Accept-Ranges']='bytes';
            if(req.headers.range!==undefined){const m=/^bytes=(0|[1-9][0-9]*)-(0|[1-9][0-9]*)$/.exec(req.headers.range),s=m?Number(m[1]):-1,e=m?Number(m[2]):-1;
                if(!Number.isSafeInteger(s)||!Number.isSafeInteger(e)||s<0||e<s||e>=b.length){status=416;body=Buffer.alloc(0);headers['Content-Range']='bytes */'+b.length;}else{status=206;range=[s,e];body=b.subarray(s,e+1);headers['Content-Range']='bytes '+s+'-'+e+'/'+b.length;}
            }
        }else if(valid&&req.headers.range!==undefined){status=416;body=Buffer.alloc(0);}
        if(valid&&path.endsWith('.data')&&fault){const f=fault(path,Buffer.from(body));if(f)body=f;}
        headers['Content-Length']=body.length;
        res.writeHead(status,headers);res.end(req.method==='HEAD'?undefined:body);
        res.once('finish',()=>observe?.({path,method:req.method,status,range,bytes:req.method==='HEAD'?0:body.length}));
    });
    await new Promise((ok,bad)=>{server.once('error',bad);server.listen(0,'127.0.0.1',ok);});
    return {server,url:'http://127.0.0.1:'+server.address().port+'/',receipt:sealed.receipt};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    try{const [verb,...args]=process.argv.slice(2);if(verb==='stage'&&args.length===5)console.log(JSON.stringify(await stagePlayer(...args)));
        else if(verb==='serve'&&args.length===2){const {server,url}=await servePlayer(...args);console.log('AB4 verified archived game '+url+' (Ctrl+C to stop)');for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{server.closeAllConnections();server.close();});}
        else if(verb==='verify'&&args.length===2){const r=await verifyPlayer(...args);console.log(JSON.stringify({pin:r.pin,receipt:r.receipt}));}
        else throw Error('Usage: ab4-player.mjs stage <sealed-export> <source-pin> <AB2-package> <archive-pin> <new-output> | serve/verify <player> <player-pin>');
    }catch(e){console.error(e.message);process.exitCode=1;}
}
