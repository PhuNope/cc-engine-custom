import test from 'node:test';
import assert from 'node:assert/strict';
import { readCamera } from './camera-readback.mjs';

test('projection records actual Camera basis and offset canvas crop on the captured render tick', async t => {
    let callback;
    const source = { width:1600,height:900,
        getBoundingClientRect:()=>({left:-40,top:10,width:800,height:450,right:760,bottom:460}) };
    const ctx={drawImage(){}};
    const camera={width:1600,height:900,viewport:{x:0,y:0,width:1,height:1},
        worldToScreen(out,p){Object.assign(out,{x:800+p.x*45,y:450+p.y*45,z:0});return out;}};
    const cc={Vec3:class{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}},
        Camera:class{}, Director:{EVENT_AFTER_RENDER:'render'}, director:{
            once(_type,fn){callback=fn;},getTotalFrames:()=>42,
            getScene:()=>({getComponentInChildren:()=>({camera})}),
            root:{device:{gl:{drawingBufferWidth:1600,drawingBufferHeight:900}}}}};
    Object.assign(globalThis,{innerWidth:640,innerHeight:360,devicePixelRatio:2,document:{
        documentElement:{clientWidth:625,clientHeight:345},
        getElementById:()=>source,createElement:()=>({getContext:()=>ctx,toDataURL:()=> 'data:image/png;base64,QUJD'})}});
    t.after(()=>{for(const key of ['innerWidth','innerHeight','devicePixelRatio','document'])delete globalThis[key];});
    const pending=readCamera(cc,640,350,true);
    callback();
    const result=await pending;
    assert.equal(result.png,'QUJD');
    assert.deepEqual(result.projection.clip,[0,10,640,350]);
    assert.deepEqual(result.projection.rect,[-40,10,800,450]);
    assert.deepEqual(result.projection.buffer,[1600,900]);
    assert.deepEqual(result.projection.camera,[1600,900]);
    assert.deepEqual(result.projection.points,[[800,450],[845,450],[800,495]]);
    assert.deepEqual(result.projection.client,[625,345]);
    assert.equal(result.projection.director,42);
});
