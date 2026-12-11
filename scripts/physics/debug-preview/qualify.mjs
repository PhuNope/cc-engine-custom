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
assert.ok(mode===undefined||['--authored-export-fixture','--authored-continuous','--authored-playback'].includes(mode),'Invalid qualification mode');
const controlled=mode==='--authored-playback';
const continuous=mode==='--authored-continuous'||controlled;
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
const playbackFrames={paused:[],stepped:[],resumed:[]};
let phase='running',pending=null,pausedSteps;
let controlPolls=0,controlAcks=0,peerRequests=0;
const diagnostic=()=>`phase=${phase} pending=${pending?.[0]??'none'} frames=${frames.length} polls=${controlPolls} acks=${controlAcks} peerRequests=${peerRequests} paused=${playbackFrames.paused.length} stepped=${playbackFrames.stepped.length} resumed=${playbackFrames.resumed.length} wasm=${wasmRequests} scene=${sceneRequests}`;
const controlPath='/__cocos_debug/physics-2d/v1/playback';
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
            if(req.url==='/playback-peer.mjs')peerRequests++;
            res.writeHead(200,{'Content-Type':req.url==='/'?'text/html':mime[extname(req.url)]||'application/octet-stream',
                'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}).end(bytes);
            return;
        }
        const isControl=controlled&&req.url===controlPath;
        assert.ok(req.method==='POST'&&(isControl||req.url==='/__cocos_debug/physics-2d/v1/frame'));
        assert.ok(req.headers.origin==='http://'+host&&req.headers.authorization==='Bearer '+token.toString('hex')
            &&req.headers.cookie===undefined&&req.headers.referer===undefined&&req.headers['content-type']==='application/json');
        const chunks=[];let length=0;
        for await(const chunk of req){length+=chunk.length;assert.ok(length<=(isControl?1024:2*1024*1024));chunks.push(chunk);}
        const packet=JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if(isControl){
            assert.ok(frames.length>=1&&packet.session===session&&packet.version===1);
            if(packet.kind==='physics-playback-poll'){
                controlPolls++;
                assert.equal(Object.keys(packet).length,3);assert.equal(pending,null);
                const action=phase==='running'&&frames.length>=2?['pause',1]
                    :phase==='paused'&&playbackFrames.paused.length>=3?['step',2]
                    :phase==='stepped'&&playbackFrames.stepped.length>=3?['resume',3]:null;
                if(!action){res.writeHead(204,{'Cache-Control':'no-store'}).end();return;}
                pending=action;
                const body=JSON.stringify({version:1,kind:'physics-playback-command',session,sequence:action[1],command:action[0]});
                res.writeHead(200,{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body),'Cache-Control':'no-store'}).end(body);
                return;
            }
            assert.equal(packet.kind,'physics-playback-ack');assert.equal(Object.keys(packet).length,6);
            assert.ok(pending&&packet.sequence===pending[1]&&Number.isSafeInteger(packet.completedSteps)&&packet.completedSteps>=0);
            if(pending[0]==='pause'){
                assert.equal(packet.state,'paused');pausedSteps=packet.completedSteps;phase='paused';
            }else if(pending[0]==='step'){
                assert.equal(packet.state,'paused');assert.equal(packet.completedSteps,pausedSteps+1);phase='stepped';
            }else{
                assert.equal(packet.state,'running');assert.equal(packet.completedSteps,pausedSteps+1);phase='resumed';
            }
            controlAcks++;pending=null;res.writeHead(204,{'Cache-Control':'no-store'}).end();return;
        }
        assert.ok(packet.session===session&&packet.version===1&&packet.kind==='physics-debug-2d'
            &&packet.sequence===frames.length+1&&frames.length<(controlled?100:frameCount)
            &&packet.frame.version===1&&packet.frame.units==='game-units');
        frames.push(packet.frame.lines);
        res.writeHead(204,{'Cache-Control':'no-store'}).end();
        if(controlled){
            assert.equal(pending,null,'Geometry sent before execution ACK');
            if(phase!=='running')playbackFrames[phase].push(packet.frame.lines);
            if(playbackFrames.resumed.length>=3)done();
        }else if(frames.length===frameCount)done();
    }catch{res.destroy();fail(Error('Compiled preview HTTP qualification failed; '+diagnostic()));}
});
await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok);});
const bootstrap=Buffer.alloc(54);bootstrap.write('CDB1');bootstrap.writeUInt16BE(server.address().port,4);
Buffer.from(session,'hex').copy(bootstrap,6);token.copy(bootstrap,22);
const controller=new AbortController();
const graceful=new AbortController();
let timer;
const host=run(Readable.from([bootstrap]),chrome,{signal:controller.signal,headless:true,
    noSandbox:process.env.COCOS_CHROMIUM_NO_SANDBOX==='1',observePreviewFailure:controlled,
    gracefulSignal:controlled?graceful.signal:undefined});
try{
    await Promise.race([result,host.then(()=>{throw Error('Host exited before frames');}),
        new Promise((_,no)=>{timer=setTimeout(()=>no(Error('Compiled preview frame deadline; '+diagnostic())),15000);})]);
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
        if(controlled){
            assert.equal(controlAcks,3);
            assert.equal(peerRequests,1);
            const paused=playbackFrames.paused.map(dynamicCenter),stepped=playbackFrames.stepped.map(dynamicCenter),resumed=playbackFrames.resumed.map(dynamicCenter);
            assert.ok(paused.length>=3&&stepped.length>=3&&resumed.length>=3);
            assert.ok(paused.every(x=>Math.abs(x-paused[0])<1e-6),'Paused geometry moved');
            assert.ok(stepped.every(x=>Math.abs(x-stepped[0])<1e-6),'Single step did not stay paused');
            assert.ok(Math.abs(stepped[0]-paused[0])>1e-6,'Single step did not move solver geometry');
            assert.ok(resumed.some(x=>Math.abs(x-stepped[0])>1e-5),'Resume did not move solver geometry');
        }else if(continuous){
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
    if(controlled){
        // Keep the receiver alive during cooperative shutdown. The host
        // may finish an already in-flight exchange before it closes peers.
        graceful.abort();
        assert.deepEqual(await host,{shutdown:'confirmed'});
        console.log('Controlled preview: local scene cleanup confirmed before browser close');
    }
    console.log(controlled?'Compiled WASM playback: Pause/Step/Resume and live geometry qualified':`Compiled WASM preview: ${frameCount} private-bootstrap frames qualified`);
}finally{
    clearTimeout(timer);controller.abort();
    try{await host;}finally{server.closeAllConnections();await new Promise(ok=>server.close(ok));}
}
