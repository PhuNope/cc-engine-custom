import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile,readFile,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';import {join} from 'node:path';
import {EditorDebug,validDebugOperation} from './editor-debug.mjs';
import {installDebugPage} from './editor-debug-page.mjs';
import {EventEmitter} from 'node:events';

test('debug command protocol authenticates exact session and sequence; paused heartbeat and ACK',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'game-debug-'));t.after(()=>rm(dir,{recursive:true,force:true}));
    let paused=false,frame=100,releases=0;const applied=[];
    const transport={debugStatus:async()=>({paused,frame}),debugSnapshot:async()=>({paused,frame,nodes:[],metrics:{},errors:[]}),debugApply:async op=>{
        applied.push(op);if(op.type==='pause')paused=true;
        if(op.type==='step'){assert.ok(paused);frame++;}
        if(op.type==='resume')paused=false;
        return {ok:true,message:''};
    }};
    const host=new EditorDebug(dir,9n,transport);const release=()=>{releases++};
    const send=async(op,sequence=1,session='9')=>{
        await writeFile(join(dir,'editor-debug-command.json'),JSON.stringify({session,sequence,operation:op}));
        return host.poll(()=>false,release,sequence*1000);
    };
    const ack=async()=>{const r=JSON.parse(await readFile(join(dir,'editor-debug-report.json'),'utf8'));await unlink(join(dir,'editor-debug-report.json'));return r;};
    await host.poll(()=>false,release,0);assert.equal((await ack()).ack,0);
    await assert.rejects(send({type:'pause'},1,'8'));await assert.rejects(send({type:'pause',extra:1}));
    await send({type:'pause'});let r=await ack();assert.equal(r.paused,true);assert.equal(r.ack,1);assert.ok(releases>0);
    await host.poll(()=>false,release,1500);r=await ack();assert.equal(r.frame,100);assert.equal(r.ack,1);
    await assert.rejects(send({type:'step'},1));await send({type:'step'},2);r=await ack();assert.equal(r.frame,101);assert.equal(r.ack,2);
    await send({type:'resume'},3);assert.equal((await ack()).paused,false);assert.deepEqual(applied.map(o=>o.type),['pause','step','resume']);
    const set={type:'set',node:'uuid',field:'scale',expected:[1,1,1],value:[2,1,1]};
    assert.ok(validDebugOperation(set));for(const o of [{...set,value:[0,1,1]},{...set,field:'script'}, {...set,node:'x'.repeat(129)},{...set,path:[1]}, {type:'break_frame',frame:-1}])assert.equal(validDebugOperation(o),false);
});

test('page debug uses native pause/step, frame breakpoint, scoped edit, command trace and errors',()=>{
    let frame=0,paused=false;
    const director=new EventEmitter(),cmd={beginRenderPass(){},endRenderPass(){},draw(){}},queue={submit(){}},device={commandBuffer:cmd,queue,present(){},numDrawCalls:1,numTris:2,numInstances:1,memoryStatus:{bufferSize:128,textureSize:256}};
    let animation,controls;director.getSystem=id=>id==="managed-editor-animation-v1"?animation:id==="managed-editor-controls-v1"?controls:undefined;
    director.root={device};director.getTotalFrames=()=>frame;director.isPaused=()=>false;
    const root={uuid:'root',name:'Scene',active:true,children:[],components:[],position:{x:0,y:0,z:0},eulerAngles:{x:0,y:0,z:0},scale:{x:1,y:1,z:1},getComponent:()=>null};
    const mesh={...root,uuid:'mesh',name:'Mesh',parent:root,children:[],setPosition(x,y,z){this.position={x,y,z};}};
    root.children=[mesh];director.getScene=()=>root;
    class Director{};for(const e of ['BEGIN_FRAME','BEFORE_UPDATE','AFTER_UPDATE','BEFORE_DRAW','AFTER_DRAW','END_FRAME'])Director['EVENT_'+e]=e;
    director.tick=()=>{for(const e of ['BEGIN_FRAME','BEFORE_UPDATE','AFTER_UPDATE','BEFORE_DRAW'])director.emit(e);cmd.beginRenderPass();cmd.draw();cmd.endRenderPass();queue.submit();device.present();director.emit('AFTER_DRAW');director.emit('END_FRAME');frame++;};
    globalThis.window={addEventListener(){},removeEventListener(){}};
    const cc={director,Director,Camera:class{},game:{pause(){paused=true;},resume(){paused=false;},isPaused(){return paused;}}};
    assert.equal(installDebugPage(cc,['root','mesh']),true);const d=globalThis.__managedDebug;
    assert.equal(d.apply({type:'pause'}).ok,true);assert.ok(paused);
    assert.equal(d.apply({type:'step'}).ok,true);assert.equal(frame,1);
    assert.ok(d.snapshot().metrics.trace.includes('draw'));assert.equal(d.snapshot().metrics.draws,1);
    assert.equal(d.apply({type:'set',node:'root',field:'position',expected:[0,0,0],value:[1,0,0]}).ok,false);
    assert.equal(d.apply({type:'set',node:'mesh',field:'position',expected:[0,0,0],value:[2,0,0]}).ok,true);
    assert.deepEqual(d.snapshot().nodes[1].position,[2,0,0]);
    animation={targetIds:new Set(['mesh'])};assert.equal(d.snapshot().nodes[1].editable,false);
    assert.equal(d.apply({type:'set',node:'mesh',field:'position',expected:[2,0,0],value:[3,0,0]}).ok,false);
    animation=undefined;controls={targetIds:new Set(["mesh"]),snapshot:()=>[{target:"mesh",kind:"toggle",enabled:true,focused:true,pressed:false,checked:true,value:50,activations:1}]};assert.equal(d.snapshot().nodes[1].editable,false);assert.equal(d.snapshot().controls[0].checked,true);
    assert.equal(d.apply({type:'break_frame',frame:3}).ok,true);assert.equal(d.apply({type:'resume'}).ok,true);
    director.tick();assert.equal(paused,false);director.tick();assert.equal(paused,true);assert.equal(d.snapshot().break_hit,3);
    d.dispose();delete globalThis.window;assert.equal(globalThis.__managedDebug,undefined);assert.equal(director.listenerCount('END_FRAME'),0);
});
