'use strict';
// CI-only child using the real Engine TS codec sources. Production callers
// inject compiled exports instead; do not ship this probe as a game feature.
const fs=require('node:fs');
const path=require('node:path');
const {stripTypeScriptTypes}=require('node:module');
const {openPhysicsDebugNodePeer}=require('./physics-debug-node-peer.cjs');
const base=path.join(__dirname,'../../cocos/physics-2d/framework');
const url=source=>'data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source,{mode:'transform'})).toString('base64');
async function main(){
    const wire=url(fs.readFileSync(path.join(base,'physics-debug-wire.ts'),'utf8'));
    const codecs=await import(url(fs.readFileSync(path.join(base,'physics-debug-stream.ts'),'utf8')
        .replace("from './physics-debug-wire';",'from '+JSON.stringify(wire)+';')));
    const fixture=JSON.parse(fs.readFileSync(path.join(__dirname,'../../docs/contracts/physics-debug-2d-v1.json'),'utf8'));
    const peer=await openPhysicsDebugNodePeer(process.stdin,codecs);
    try{await peer.send(fixture.frame);}finally{peer.close();}
}
main().catch(()=>{process.exitCode=1;});
