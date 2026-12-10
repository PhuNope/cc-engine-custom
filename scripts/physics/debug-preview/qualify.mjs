// Qualify exactly the staged inventory with actual Chromium + private pipe.
// This Node receiver is a CI oracle, not a replacement for the Rust gate.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {Readable} from 'node:stream';
import assert from 'node:assert/strict';
const require=createRequire(import.meta.url);
const {run}=require('../physics-debug-chromium-host.cjs');
const [output,mode]=process.argv.slice(2),chrome=process.env.COCOS_TEST_CHROME;
assert.ok(mode===undefined||['--authored-export-fixture','--authored-continuous'].includes(mode),'Invalid qualification mode');
const continuous=mode==='--authored-continuous';
const authored=mode!==undefined;
const frameCount=continuous?8:3;
assert.ok(output&&chrome,'Explicit staged output and Chromium required');
const {version,files}=JSON.parse(await readFile(resolve(output,'inventory.json'),'utf8'));
assert.equal(version,1);
assert.ok(Array.isArray(files)&&files.length<=4096&&new Set(files).size===files.length);
const assets=new Map();let total=0;
for(const name of files){
    assert.ok(typeof name==='string'&&name.length<=511&&name.split('/').every(p=>p!=='.'&&p!=='..'&&/^[A-Za-z0-9_.-]+$/.test(p))&&!name.startsWith('__cocos_debug'));
    const bytes=await readFile(resolve(output,'assets',name));
    total+=bytes.length;assert.ok(bytes.length<=32*1024*1024&&total<=128*1024*1024);
    assets.set(name==='index.html'?'/':'/'+name,bytes);
}
const session=randomBytes(16).toString('hex'),token=randomBytes(32);
const frames=[];let wasmRequests=0,sceneRequests=0;
let done,fail;
const result=new Promise((ok,no)=>{done=ok;fail=no;});result.catch(()=>{});
const mime={'.js':'text/javascript','.mjs':'text/javascript','.wasm':'application/wasm','.json':'application/json'};
const server=createServer(async(req,res)=>{
    try{
        const host='127.0.0.1:'+server.address().port;
        assert.ok(req.headers.host===host);
        if(req.method==='GET'){
            const bytes=assets.get(req.url);
            if(!bytes){res.writeHead(404).end();return;}
            if(req.url.endsWith('.wasm'))wasmRequests++;
            if(req.url==='/authored.scene')sceneRequests++;
            res.writeHead(200,{'Content-Type':req.url==='/'?'text/html':mime[extname(req.url)]||'application/octet-stream',
                'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}).end(bytes);
            return;
        }
        assert.ok(req.method==='POST'&&req.url==='/__cocos_debug/physics-2d/v1/frame');
        assert.ok(req.headers.origin==='http://'+host&&req.headers.authorization==='Bearer '+token.toString('hex')
            &&req.headers.cookie===undefined&&req.headers.referer===undefined&&req.headers['content-type']==='application/json');
        const chunks=[];let length=0;
        for await(const chunk of req){length+=chunk.length;assert.ok(length<=2*1024*1024);chunks.push(chunk);}
        const packet=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        assert.ok(packet.session===session&&packet.version===1&&packet.kind==='physics-debug-2d'
            &&packet.sequence===frames.length+1&&frames.length<frameCount
            &&packet.frame.version===1&&packet.frame.units==='game-units');
        frames.push(packet.frame.lines);
        res.writeHead(204,{'Cache-Control':'no-store'}).end();
        if(frames.length===frameCount)done();
    }catch{res.destroy();fail(Error('Compiled preview HTTP qualification failed'));}
});
await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
const bootstrap=Buffer.alloc(54);bootstrap.write('CDB1');bootstrap.writeUInt16BE(server.address().port,4);
Buffer.from(session,'hex').copy(bootstrap,6);token.copy(bootstrap,22);
const controller=new AbortController();
let timer;
const host=run(Readable.from([bootstrap]),chrome,{signal:controller.signal,headless:true,
    noSandbox:process.env.COCOS_CHROMIUM_NO_SANDBOX==='1'});
try{
    await Promise.race([result,host.then(()=>{throw Error('Host exited before frames');}),
        new Promise((_,no)=>{timer=setTimeout(()=>no(Error('Compiled preview frame deadline')),15000);})]);
    const centerY=lines=>{
        assert.equal(lines.length,22);
        assert.equal(lines.filter(l=>l.role==='collider-outline').length,16);
        assert.equal(lines.filter(l=>l.role==='geometry-aabb').length,4);
        const origins=lines.filter(l=>l.role==='dynamic-origin');
        assert.equal(origins.length,2);
        assert.ok(origins.every(l=>[l.from.x,l.from.y,l.to.x,l.to.y].every(Number.isFinite)));
        return (origins[0].from.y+origins[0].to.y)/2;
    };
    if(authored){
        const dynamicCenter=lines=>{
            assert.ok(lines.length>22&&lines.length<=8192);
            assert.equal(lines.filter(l=>l.role==='joint-link').length,1);
            const origins=lines.filter(l=>l.role==='dynamic-origin');
            assert.equal(origins.length,2);
            assert.ok(lines.every(l=>[l.from.x,l.from.y,l.to.x,l.to.y].every(Number.isFinite)));
            return (origins[0].from.x+origins[0].to.x)/2;
        };
        assert.ok(Math.abs(dynamicCenter(frames[0])-64)<1,'Expected exported Mover position');
        const first=dynamicCenter(frames[0]);
        if(continuous){
            const positions=frames.map(dynamicCenter);
            assert.ok(positions.slice(1).some(x=>Math.abs(x-first)>1e-5),'Continuous authored body did not move');
            assert.ok(positions.slice(3).some((x,i)=>Math.abs(x-positions[i+2])>1e-5),'No later continuous body motion');
        }else{
            assert.ok(Math.abs(dynamicCenter(frames[1])-first)>1e-5,'Authored body did not move');
        }
        assert.equal(sceneRequests,1);
    }else{
        assert.ok(centerY(frames[1])<centerY(frames[0])-1,'Native body did not move');
        assert.equal(sceneRequests,0);
    }
    if(!continuous)assert.deepEqual(frames[2],[]);
    assert.equal(wasmRequests,1);
    console.log(`Compiled WASM preview: ${frameCount} private-bootstrap frames qualified`);
}finally{
    clearTimeout(timer);controller.abort();
    try{await host;}finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));}
}
