// Build a real ESM engine and run the browser smoke test via a local HTTP server.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, resolve, relative, isAbsolute, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
const engine=resolve(here,'../..');
const require=createRequire(resolve(engine,'package.json'));
const fixtures=process.argv[2]&&resolve(process.argv[2]);
if (!fixtures) throw new Error('Usage: node scripts/editor-export-smoke/run.mjs <fixture-dir>');
const manifest=JSON.parse(await readFile(resolve(fixtures,'manifest.json'),'utf8'));
if(manifest.version!==1||manifest.generator!=='rust-export-runtime-fixtures') throw new Error('Run Rust fixture generator first');
if(process.env.COCOS_REQUIRE_S6==='1'&&!manifest.s6)throw Error('Missing S6 Rust native fixture');
const ev2=process.env.COCOS_REQUIRE_EV2==='1',ev3=process.env.COCOS_REQUIRE_EV3==='1',ev5Only=process.env.COCOS_EV5_ONLY==='1',ev6Only=process.env.COCOS_EV6_ONLY==='1';
if(ev6Only){await stat(resolve(fixtures,'ev6-one/signature.json'));await stat(resolve(fixtures,'ev6-policy.json'));}
if(ev5Only){await stat(resolve(fixtures,'ev5-package/manifest.json'));await stat(resolve(fixtures,'ev5.json'));}
if(ev3){await stat(resolve(fixtures,'ev3-runtime.mjs'));await stat(resolve(fixtures,'ev3.json'));await stat(resolve(fixtures,'ev4.json'));await stat(resolve(fixtures,'ev7.json'));await stat(resolve(fixtures,'ev8.json'));}
if(ev2){await stat(resolve(fixtures,'ev2-runtime.mjs'));await stat(resolve(fixtures,'ev2-catalog.json'));}
const ab4Root=process.env.COCOS_AB4_EV5_ROOT,ab4Report=ab4Root?JSON.parse(await readFile(resolve(ab4Root,'report.json'))):null;
if(ab4Root&&!ev5Only)throw Error('AB4 EV5 mode requires EV5_ONLY');
const archiveSnapshot=ab4Root?await (await import('../content-addressables/ab3-serve.mjs')).packageSnapshot(resolve(ab4Root,'package'),ab4Report.archivePin):null;
const archiveFiles=archiveSnapshot?.files??null;
let archiveGets=0,looseImports=0;
const temp=await mkdtemp(resolve(tmpdir(),'cocos-export-smoke-'));
let server,browser;
let deadline;
function inside(root,name) {
    const file=resolve(root,name);
    const rel=relative(root,file);
    if(rel==='..'||rel.startsWith('..'+sep)||isAbsolute(rel)) throw new Error('Path outside fixture/engine root');
    return file;
}
const mime={'.js':'text/javascript','.mjs':'text/javascript','.json':'application/json','.scene':'application/json','.prefab':'application/json','.wasm':'application/wasm','.html':'text/html'};
try {
    const out=resolve(temp,'engine');
    await mkdir(out);
    let build;
    const sealedPath=process.env.COCOS_AB4_SEALED_EXPORT;
    if(sealedPath){
        if(!ab4Root||!isAbsolute(sealedPath)||!process.env.COCOS_AB4_SEALED_PIN)throw Error('AB4 exact sealed runtime only with archive EV5 qualification');
        const {loadExport}=await import('../managed-game/export-server.mjs');
        const sealed=await loadExport(sealedPath,process.env.COCOS_AB4_SEALED_PIN);
        const cfg=JSON.parse(sealed.files.get('config.json'));
        if(sealed.receiptSha256!==archiveSnapshot.verified.receipt.sourceReceiptSha256||cfg.entry!=='/engine/cc.js')throw Error('AB4 qualification requires exact single ESM engine');
        await writeFile(resolve(out,'cc.js'),sealed.files.get('engine/cc.js'),{flag:'wx'});
        build={exports:{cc:'cc.js'},chunkAliases:{},hasCriticalWarns:false};
    }else{
        const {buildEngine}=require('@cocos/ccbuild');
        build=await buildEngine({engine,out,moduleFormat:'esm',mode:'BUILD',platform:'HTML5',
            features:['base','2d','ui','video','webview','gfx-webgl','legacy-pipeline'],split:false,compress:false,sourceMap:false});
    }
    if(build.hasCriticalWarns) throw new Error('Engine build reported critical warnings');
    const entry=build.exports?.cc||'cc.js';
    await stat(inside(out,entry));
    const browserURL=(name)=>'/engine/'+name.replace(/^\.\//,'');
    const aliases=Object.fromEntries(Object.entries(build.chunkAliases||{}).map(([key,value])=>[key,browserURL(value)]));
    if(ev2||ev3||ev5Only||ev6Only)aliases.cc=browserURL(entry);
    const config=JSON.stringify({entry:browserURL(entry),ev2,ev3,ev5Only,ev6Only,ab4ArchivePin:ab4Report?.archivePin??null});
    const html='<!doctype html><meta charset="utf-8"><title>Cocos export smoke</title><body><div id="GameDiv"><div id="Cocos3dGameContainer"><canvas id="GameCanvas" width="640" height="480"></canvas></div></div><p>Running engine smoke test</p></body>'
        +'<script type="importmap">'+JSON.stringify({imports:aliases}).replace(/</g,'\\u003c')+'</script>'
        +'<script type="module" src="/browser.mjs"></script>';
    let receive,rejectResult;
    const resultPromise=new Promise((ok,fail)=>{receive=ok;rejectResult=fail;});
    // Bind only loopback; serve a temporary engine build and read-only fixture files.
    server=createServer(async (req,res)=>{
        try {
            const url=new URL(req.url,'http://127.0.0.1');
            if(req.method==='POST'&&url.pathname==='/result'){
                let size=0,body='';
                for await(const chunk of req){size+=chunk.length;if(size>256*1024)throw new Error('result too large');body+=chunk.toString();}
                const result=JSON.parse(body);
                res.end('ok');receive(result);return;
            }
            if(req.method!=='GET'){res.writeHead(405).end();return;}
            if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end(html);return;}
            if(url.pathname==='/config.json'){res.setHeader('Content-Type','application/json');res.end(config);return;}
            let file;
            if(ab4Root&&url.pathname.startsWith('/fixtures/ev5-package/import/')){looseImports++;res.writeHead(404).end();return;}
            if(ab4Root&&url.pathname.startsWith('/ab4-content/')){
                const b=archiveFiles.get(url.pathname.slice('/ab4-content/'.length));if(!b){res.writeHead(404).end();return;}
                if(url.pathname.endsWith('.data'))archiveGets++;
                res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':b.length,'Cache-Control':'no-store'});res.end(b);return;
            }
            if(ab4Root&&/^\/ab4-modules\/(ab0-wire|ab3-cache|ab3-metadata|ab3-provider|ab4-native-table|ab4-resource-package)\.mjs$/.test(url.pathname))file=resolve(engine,'scripts/content-addressables',url.pathname.split('/').at(-1));
            else if(url.pathname==='/browser.mjs')file=resolve(here,'browser.mjs');
            else if(url.pathname==='/s6-browser.mjs')file=resolve(here,'s6-browser.mjs');
            else if(url.pathname==='/ev2-browser.mjs')file=resolve(here,'ev2-browser.mjs');
            else if(url.pathname==='/ev3-browser.mjs')file=resolve(here,'ev3-browser.mjs');
            else if(url.pathname==='/ev4-browser.mjs')file=resolve(here,'ev4-browser.mjs');
            else if(url.pathname==='/ev8-browser.mjs')file=resolve(here,'ev8-browser.mjs');
            else if(url.pathname==='/ev7-browser.mjs')file=resolve(here,'ev7-browser.mjs');
            else if(url.pathname==='/ev6-browser.mjs')file=resolve(here,'ev6-browser.mjs');
            else if(url.pathname==='/ev5-browser.mjs')file=resolve(here,'ev5-browser.mjs');
            else if(url.pathname.startsWith('/engine/'))file=inside(out,decodeURIComponent(url.pathname.slice(8)));
            else if(url.pathname.startsWith('/fixtures/'))file=inside(fixtures,decodeURIComponent(url.pathname.slice(10)));
            else {res.writeHead(404).end();return;}
            if(!(await stat(file)).isFile()){res.writeHead(404).end();return;}
            res.setHeader('Content-Type',mime[extname(file)]||'application/octet-stream');
            const stream=createReadStream(file);stream.on('error',()=>res.destroy());stream.pipe(res);
        } catch(error){res.writeHead(404).end(String(error));}
    });
    await new Promise((ok,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',ok);});
    const chromium=process.env.CHROMIUM_BIN||'chromium';
    const args=['--headless','--disable-dev-shm-usage','--no-first-run','--no-default-browser-check',
        '--user-data-dir='+resolve(temp,'browser'),'http://127.0.0.1:'+server.address().port+'/'];
    if(process.env.COCOS_CHROMIUM_NO_SANDBOX==='1')args.unshift('--no-sandbox');
    browser=spawn(chromium,args,{stdio:['ignore','ignore','pipe']});
    let stderr='';
    browser.stderr.on('data',d=>{stderr=(stderr+d.toString()).slice(-16000);});
    browser.once('error',rejectResult);
    browser.once('exit',(code)=>rejectResult(new Error('Chromium exited before result: '+code+'\n'+stderr)));
    deadline=setTimeout(()=>rejectResult(new Error('Browser smoke timed out (120s)\n'+stderr)),120000);
    const result=await resultPromise;
    if(!Array.isArray(result.checks)||!['pass','fail'].includes(result.status))throw new Error('Invalid browser result');
    if(ab4Root){if(archiveGets!==1||looseImports!==0)throw Error('AB4 EV5 content request invariant '+archiveGets+'/'+looseImports);result.ab4={archiveGets,looseImports,archivePin:ab4Report.archivePin,engineSource:process.env.COCOS_AB4_SEALED_EXPORT?'prior-sealed-export':'fresh-engine-compile'};}
    console.log(JSON.stringify(result,null,2));
    if(process.env.COCOS_SMOKE_REPORT)await writeFile(resolve(process.env.COCOS_SMOKE_REPORT),JSON.stringify(result,null,2)+'\n');
    // Independent production gates have their own exact assertion budgets.
    // The legacy >=20 threshold incorrectly failed EV5 (12) and EV6 (17 before the EV8 negative) after every assertion passed.
    const exact=ev5Only?12:ev6Only?18:ev2&&ev3&&manifest.s6?136:null;
    if(result.status!=='pass'||(exact===null?result.checks.length<20:result.checks.length!==exact))process.exitCode=1;
} finally {
    clearTimeout(deadline);
    if(browser&&browser.exitCode===null&&browser.signalCode===null){
        browser.kill();
        await new Promise(ok=>{const timer=setTimeout(ok,3000);browser.once('exit',()=>{clearTimeout(timer);ok();});});
    }
    if(server){server.closeAllConnections?.();await new Promise(ok=>server.close(ok));}
    await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100});
}
