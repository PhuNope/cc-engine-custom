'use strict';
// CI-only runtime host: actual sampler, wire codec and Node peer with a
// deterministic synthetic capture source. Not a real PhysicsWorld or player.
// Optional hold mode uses a test-only marker file to coordinate the empty
// frame with a slow observer; no credentials or commands in that file.
const fs=require('node:fs');
const path=require('node:path');
const {performance}=require('node:perf_hooks');
const {setTimeout:delay}=require('node:timers/promises');
const {stripTypeScriptTypes}=require('node:module');
const {openPhysicsDebugNodePeer}=require('./physics-debug-node-peer.cjs');
const base=path.join(__dirname,'../../cocos/physics-2d/framework');
const source=name=>fs.readFileSync(path.join(base,name),'utf8');
const url=code=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(code,{mode:'transform'})).toString('base64');

async function main(){
    const args=process.argv.slice(2);
    const hold=args.length===2&&args[0]==='--hold-until-stop'&&path.isAbsolute(args[1]);
    if(args.length!==0&&!hold)throw Error('Invalid sampled probe arguments');
    const wire=url(source('physics-debug-wire.ts'));
    const lines=url(source('physics-debug-lines.ts'));
    const codecs=await import(url(source('physics-debug-stream.ts')
        .replace("from './physics-debug-wire';",'from '+JSON.stringify(wire)+';')));
    const {Physics2DDebugSampler}=await import(url(source('physics-debug-sampler.ts')
        .replace("from './physics-debug-wire';",'from '+JSON.stringify(wire)+';')
        .replace("from './physics-debug-lines';",'from '+JSON.stringify(lines)+';')));
    const peer=await openPhysicsDebugNodePeer(process.stdin,codecs);
    let captures=0,sent=0,cleared=false;
    const sampler=new Physics2DDebugSampler({
        captureDebugSnapshot(max){
            if(max!==1)throw Error('Unexpected capture budget');
            captures++;
            if(hold){
                // Only existence is used; never read or execute contents.
                cleared=cleared||fs.existsSync(args[1]);
            }else{
                cleared=captures>=3;
            }
            return {version:1,units:'game-units',primitives:cleared?[]:[{
                kind:'body-origin',bodyType:'dynamic',position:{x:10*captures,y:20},
            }]};
        },
    },peer,{samplesPerSecond:10,maxPrimitives:1,maxLines:2});
    try{
        const deadline=performance.now()+(hold?30000:5000);
        while(performance.now()<deadline){
            const result=await sampler.tick(performance.now());
            if(result==='sent')sent++;
            else if(result!=='throttled')throw Error('Unexpected sampled probe state');
            if(!hold&&sent===3){
                if(captures!==3)throw Error('Unexpected capture count');
                return;
            }
            await delay(10);
        }
        throw Error('Sampled probe deadline');
    }finally{
        sampler.stop();
        peer.close();
    }
}
main().catch(()=>{process.exitCode=1;});
