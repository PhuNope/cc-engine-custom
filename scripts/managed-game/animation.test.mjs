import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAnimation,attachAnimation,sample,nativeSampler,SYSTEM_ID} from './animation.mjs';
const v=x=>({x,y:0,z:0});
const key=(time,x,interpolation='linear')=>({time,value:v(x),interpolation});
const clip=(name,a,b)=>({name,duration:2,looping:false,tracks:[{target:'child',property:'position',keys:[key(0,a),key(2,b)]}],markers:[{time:.5,name:'Hit'}]});
const packet=()=>({version:1,clips:[clip('Walk',0,4),clip('Run',10,14)],start:'Walk',parameters:{speed:1},transitions:[{from:'Walk',to:'Run',exit_time:1,blend:.5,parameter:'speed',threshold:1}]});
const table=[{__type__:'cc.SceneAsset'},{__type__:'cc.Scene',_id:'root'},{__type__:'cc.Node',_id:'child'}];
test('reject unsupported schema, stale identity, nonfinite duplicate and camera ancestors',()=>{
    const p=packet();assert.equal(validateAnimation(p,table),p);
    for(const modify of [p=>p.version=2,p=>p.clips[0].tracks[0].target='missing',p=>p.clips[0].tracks[0].keys[1].time=0,p=>p.clips[0].tracks[0].keys[1].value.x=Infinity,p=>p.clips[0].tracks.push(p.clips[0].tracks[0]),p=>p.transitions[0].parameter='missing',p=>p.start='X',p=>p.clips[0].tracks[0].property='__proto__']){const q=packet();modify(q);assert.throws(()=>validateAnimation(q,table),/Animation/);}
    assert.throws(()=>validateAnimation(p,[...table,{__type__:'cc.Camera',node:{__id__:2}}]),/target/);
});
test('exact step, smooth and linear curve sampling',()=>{
    const t=clip('A',0,8).tracks[0];assert.deepEqual(sample(t,.5),[2,0,0]);t.keys[0].interpolation='step';assert.deepEqual(sample(t,1),[0,0,0]);t.keys[0].interpolation='smooth';assert.deepEqual(sample(t,.5),[1.25,0,0]);assert.deepEqual(sample(t,2),[8,0,0]);
});
// Protocol-only mock for native classes; real native evaluator is separately
// qualified by the Windows saved imported clip and exact Director step.
function nativeMock(){
 class VectorTrack{
    constructor(){this.rows=Array.from({length:4},()=>[]);this.axes=this.rows.map((_,i)=>({curve:{assignSorted:keys=>{this.rows[i]=keys}}}));}
    channels(){return this.axes;}
 }
 class TrackPath{toProperty(p){assert.equal(p,'value');return this;}}
 class AnimationClip{
    addTrack(track){assert.equal(track.componentsCount,3);this.track=track;}
    createEvaluator({target}){return {evaluate:t=>{
        const rows=this.track.rows,keys=rows[0].map(([time,config],i)=>({time,value:{x:config.value,y:rows[1][i][1].value,z:rows[2][i][1].value},interpolation:['linear','step','smooth'][config.interpolationMode]}));
        const [x,y,z]=sample({keys},t);target.value={x,y,z};
    }}}
 }
 return {AnimationClip,animation:{VectorTrack,TrackPath},Vec3:class{constructor(){this.x=0;this.y=0;this.z=0;}}};
}
test('native sampler rejects missing feature and creates only trusted scratch binding',()=>{
 const t=clip('A',0,8).tracks[0];assert.throws(()=>nativeSampler({},t,2),/feature missing/);
 t.keys[0].interpolation='smooth';const sampleNative=nativeSampler(nativeMock(),t,2);assert.deepEqual(sampleNative(.5),[1.25,0,0]);
});
test('native System interface binds exact UUID, emits markers, transitions and crossfade',()=>{
    const events=[];const target={uuid:'child',children:[],position:v(20),eulerAngles:v(0),scale:{x:1,y:1,z:1},setPosition(x,y,z){this.position={x,y,z}}};
    const scene={uuid:'root',children:[target],emit(...args){events.push(args)}};
    let sys;const cc={...nativeMock(),System:class{},director:{getScene:()=>scene,getSystem:()=>sys,registerSystem(id,s){assert.equal(id,SYSTEM_ID);sys=s;}}};
    const s=attachAnimation(cc,scene,validateAnimation(packet(),table));assert.equal(s,sys);assert.equal(target.position.x,0);
    for(let i=0;i<2;i++)s.update(.25);assert.equal(target.position.x,1);assert.deepEqual(events,[['editor-animation-event','Walk','Hit',.5]]);
    s.setParameter('speed',0);s.update(.25);s.update(.25);assert.equal(target.position.x,2);
    s.setParameter('speed',1);s.update(.25);assert.equal(target.position.x,2.5);
    s.update(.25);assert.equal(target.position.x,6.5);s.update(.25);assert.equal(target.position.x,11);
    assert.equal(events.at(-1)[1],'Run');
    const old=target.position.x;cc.director.getScene=()=>({});s.update(.25);assert.equal(target.position.x,old);
});
