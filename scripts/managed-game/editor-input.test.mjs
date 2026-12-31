import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EditorInput } from './editor-input.mjs';

const press = { type: 'button', x: 65535, y: 0, down: true };
const key = { type: 'key', code: 'KeyW', down: true };

async function fixture(t) {
    const dir = await mkdtemp(join(tmpdir(), 'editor-input-'));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const calls = [];
    let reads = 0;
    const input = new EditorInput(dir, 15n, {
        bounds: async () => { reads++; return { x: 20, y: 10, width: 360, height: 100 }; },
        pilot: async enabled => calls.push({ type: 'pilot', enabled }),
        mouse: async e => calls.push(e), key: async e => calls.push(e),
    });
    const send = async (events, sequence = 1, session = '15') => {
        await writeFile(join(dir, 'editor-input.json'), JSON.stringify({ session, sequence, events }));
        await input.poll(async () => false);
    };
    return { calls, input, send, reads: () => reads };
}

test('maps clipped image edges, filters held repeats and releases on blur', async t => {
    const { calls, input, send } = await fixture(t);
    await send([press, key, key, { type: 'move', x: 0, y: 65535 }]);
    await send([{ type: 'reset' }], 2);
    await input.release();
    assert.deepEqual(calls.map(c => c.type), ['mousePressed', 'rawKeyDown', 'mouseMoved', 'keyUp', 'mouseReleased']);
    assert.deepEqual([calls[0].x, calls[0].y], [379, 10]);
    assert.equal(calls[1].code, 'KeyW');
    assert.deepEqual([calls[2].x, calls[2].y, calls[2].buttons], [20, 109, 1]);
    assert.equal(calls[4].buttons, 0);
});

test('foreign sessions, replay, oversized batches and invalid tails never dispatch', async t => {
    const { calls, send } = await fixture(t);
    await assert.rejects(send([press], 1, '16'));
    await assert.rejects(send([press], 2));
    await assert.rejects(send(Array(17).fill(press)));
    for (const bad of [null, { ...press, x: -1 }, { ...press, down: 1 }, { ...press, y: 65536 },
        { type: 'eval' }, { ...key, code: 'MetaLeft' }, { ...key, text: 'x' }]) {
        await assert.rejects(send([press, bad]));
    }
    assert.equal(calls.length, 0);
    await send([press, { ...press, down: false }, key, { ...key, down: false }]);
    await assert.rejects(send([press]));
    assert.deepEqual(calls.map(c => c.type), ['mousePressed', 'mouseReleased', 'rawKeyDown', 'keyUp']);
});

test('pilot is a boolean-only opt-in and changing it releases held controls', async t => {
    const { calls, send } = await fixture(t);
    const pilot = { type: 'pilot', enabled: true };
    await assert.rejects(send([{ ...pilot, enabled: 1 }]));
    await assert.rejects(send([{ ...pilot, module: 'other' }]));
    await send([press, key, pilot]);
    assert.deepEqual(calls.map(c => c.type), ['mousePressed', 'rawKeyDown', 'keyUp', 'mouseReleased', 'pilot']);
    assert.equal(calls[4].enabled, true);
    await send([{ ...pilot, enabled: false }], 2);
    assert.equal(calls[5].enabled, false);
});

test('only pointer batches query bounds and held state ends at reset', async t => {
    const { input, send, reads } = await fixture(t);
    await send([key]);
    assert.equal(input.held, true);
    await send([{ type: 'reset' }], 2);
    assert.equal(input.held, false);
    assert.equal(reads(), 0);
    await send([press, { type: 'move', x: 10, y: 15 }], 3);
    assert.equal(input.held, true);
    assert.equal(reads(), 1);
    await send([{ type: 'reset' }], 4);
    assert.equal(input.held, false);
    assert.equal(reads(), 1);
});

test('scene-only absolute poses are bounded, coalescing revisions monotonic, no Game input',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'scene-input-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const applied=[];
    const input=new EditorInput(dir,15n,{scenePose:async p=>applied.push(p),mouse:()=>assert.fail(),key:()=>assert.fail(),pilot:()=>assert.fail()},true);
    const pose={type:'scenepose',revision:1,position:[10,20,30],euler:[-25,35,0],projection:1,ortho_height:20,near:0.1,far:1000};
    const send=async(events,sequence=1,session='15')=>{
        await writeFile(join(dir,'editor-input.json'),JSON.stringify({session,sequence,events}));
        return input.poll(async()=>false);
    };
    for(const bad of [press,key,{type:'pilot',enabled:true},{type:'reset'},{...pose,near:0},{...pose,position:[1e9,0,0]},{...pose,euler:[91,0,0]},{...pose,projection:2},{...pose,revision:0},{...pose,unknown:1}]){
        await assert.rejects(send([bad]));
    }
    await assert.rejects(send([pose,pose]));await assert.rejects(send([pose],1,'16'));assert.equal(applied.length,0);
    await send([pose]);assert.equal(input.revision,1);
    await assert.rejects(send([pose],2));
    await send([{...pose,revision:25}],2);assert.equal(input.revision,25);assert.equal(applied.length,2);
    const game=new EditorInput(dir,15n,{scenePose:()=>assert.fail()});
    await writeFile(join(dir,'editor-input.json'),JSON.stringify({session:'15',sequence:1,events:[pose]}));
    await assert.rejects(game.poll(async()=>false));
});

test('scene mesh absolute TRS is revision-bound, strict and inaccessible to Game input',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'scene-mesh-input-'));
    t.after(()=>rm(dir,{recursive:true,force:true}));
    const applied=[];
    const input=new EditorInput(dir,15n,{scenePose:async p=>applied.push(p),sceneTransform:async p=>applied.push(p)},true);
    const pose={type:'scenepose',revision:1,position:[10,20,30],euler:[-25,35,0],projection:1,ortho_height:20,near:0.1,far:1000};
    const transform={type:'scenetransform',revision:2,child:3,position:[0,2,3],euler:[20,30,45],scale:[1,2,3]};
    const send=async(events,sequence=1,target=input)=>{
        await writeFile(join(dir,'editor-input.json'),JSON.stringify({session:'15',sequence,events}));
        return target.poll(async()=>false);
    };
    await send([pose]);assert.equal(input.revision,1);
    for(const bad of [{...transform,child:-1},{...transform,child:1024},{...transform,child:1.5},{...transform,revision:1},
        {...transform,position:[1e6,0,0]},{...transform,euler:[36001,0,0]},{...transform,scale:[0,1,1]},
        {...transform,scale:[1,1,1,1]},{...transform,script:'bad'},{...transform,child:'3'}]){
        await assert.rejects(send([bad],2));
    }
    await assert.rejects(send([transform,transform],2));
    await send([transform],2);assert.equal(input.revision,2);assert.deepEqual(applied,[pose,transform]);
    await assert.rejects(send([transform],3));
    const restore={...transform,revision:3,position:[0,0,0],scale:[1,1,1],euler:[0,0,0]};
    await send([restore],3);assert.equal(input.revision,3);
    const game=new EditorInput(dir,15n,{sceneTransform:()=>assert.fail()});
    await assert.rejects(send([transform],1,game));
});

test('nested transform accepts only a bounded staged binding ordinal, never a caller path',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'hierarchy-input-'));t.after(()=>rm(dir,{recursive:true,force:true}));
    const applied=[];const input=new EditorInput(dir,7n,{sceneTransform:async e=>applied.push(e)},true);
    const event={type:'scenebindingtransform',revision:1,binding:2,position:[0,1,0],euler:[0,0,0],scale:[1,1,1]};
    const send=async e=>{await writeFile(join(dir,'editor-input.json'),JSON.stringify({session:'7',sequence:1,events:[e]}));return input.poll(async()=>false);};
    for (const e of [{...event,binding:64},{...event,binding:-1},{...event,path:[1,0]},{...event,binding:'2'}])await assert.rejects(send(e));
    await send(event);assert.deepEqual(applied,[event]);assert.equal(input.revision,1);
});

test('Tab, Shift, Enter are bounded; control cancellation precedes native release',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'control-input-'));t.after(()=>rm(dir,{recursive:true,force:true}));const calls=[];
    const input=new EditorInput(dir,20n,{bounds:async()=>({x:0,y:0,width:640,height:480}),mouse:async e=>calls.push(e.type),key:async e=>calls.push(e.code+':'+e.type),cancelControls:async()=>calls.push('cancel')});
    const send=async(events,sequence)=>{await writeFile(join(dir,'editor-input.json'),JSON.stringify({session:'20',sequence,events}));await input.poll(async()=>false);};
    await send([{type:'key',code:'ShiftLeft',down:true},{type:'key',code:'Tab',down:true},{type:'key',code:'Tab',down:false},{type:'key',code:'ShiftLeft',down:false},{type:'key',code:'Enter',down:true},{type:'key',code:'Enter',down:false},press],1);
    await send([{type:'reset'}],2);
    assert.deepEqual(calls,['ShiftLeft:rawKeyDown','Tab:rawKeyDown','Tab:keyUp','ShiftLeft:keyUp','Enter:rawKeyDown','Enter:keyUp','mousePressed','cancel','mouseReleased']);
});

test('wheel is finite, bounded and mapped to clipped visible canvas without changing button state',async t=>{
 const {calls,send,input}=await fixture(t);await assert.rejects(send([{type:'wheel',x:0,y:0,delta:1201}]));await send([{type:'wheel',x:65535,y:0,delta:120}]);
 assert.deepEqual(calls,[{x:379,y:10,type:'mouseWheel',deltaX:0,deltaY:120,button:'none',buttons:0}]);assert.equal(input.held,false);
});

test('bounded Unicode committed and preedit events reach only text transport',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'text-input-'));t.after(()=>rm(dir,{recursive:true,force:true}));const calls=[];
    const input=new EditorInput(dir,42n,{text:async e=>calls.push(e),mouse:()=>assert.fail(),key:()=>assert.fail()});
    const send=async(events,sequence=1)=>{await writeFile(join(dir,'editor-input.json'),JSON.stringify({session:'42',sequence,events}));await input.poll(async()=>false);};
    const pre={type:'text',text:'Vi',composing:true,selection_start:2,selection_end:2};
    const commit={type:'text',text:'Việt 日本',composing:false,selection_start:0,selection_end:0};
    for(const bad of [{...commit,text:'a\nb'},{...commit,text:'x'.repeat(257)},{...pre,selection_end:3},{...commit,text:'\ud800'}])await assert.rejects(send([bad]));
    await send([pre,commit]);assert.deepEqual(calls,[pre,commit]);
});

test('managed capture admits only after native primary press; reset precedes held-key release',async t=>{
    const dir=await mkdtemp(join(tmpdir(),'managed-action-capture-'));t.after(()=>rm(dir,{recursive:true,force:true}));
    const calls=[];
    const input=new EditorInput(dir,15n,{bounds:async()=>({x:0,y:0,width:100,height:100}),mouse:async e=>calls.push(e.type),key:async e=>calls.push(e.type+':'+e.code),captureActions:async()=>calls.push('capture'),resetActions:async()=>calls.push('reset')});
    const send=async(events,sequence)=>{await writeFile(join(dir,'editor-input.json'),JSON.stringify({session:'15',sequence,events}));await input.poll(async()=>false);};
    await send([press,{...press,down:false},{type:'key',code:'KeyJ',down:true}],1);
    await send([{type:'reset'}],2);
    assert.deepEqual(calls,['mousePressed','capture','mouseReleased','rawKeyDown:KeyJ','reset','keyUp:KeyJ']);
});
