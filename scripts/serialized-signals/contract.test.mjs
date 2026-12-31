// Historical GD3d gate, now tests the typed successor and reject-only boundary.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SerializableEvent} from '../../engine-features/SerializableEvent.ts';
import {assertNoRetiredEventClass,assertNoRetiredEventData} from '../../cocos/serialization/retired-event-admission.ts';
const actions=JSON.parse(readFileSync(new URL('../../engine-features/ev4-callables.json',import.meta.url),'utf8'));
const method=(classId,name,type)=>({id:'ev4:'+classId+'.'+name,declaringTypeId:classId,signatureId:'ev4:'+classId+'.'+name+':'+type,parameters:[{id:'value',type}]});
const row=(id,classId,name,type,value,enabled=true)=>({listenerId:id,enabled,target:{kind:'component',id:'target'},method:method(classId,name,type),arguments:[{parameterId:'value',source:'constant',value}]});
const doc=bindings=>({declaration:{version:1,eventId:'click',parameters:[]},bindings});
test('EV8 typed replacement preserves ordered frozen listener snapshot, disabled rows and unresolved isolation',()=>{
 const rows=[row('first','cc.Label','SetText','string','first'),row('last','cc.Label','SetText','string','last'),row('disabled','cc.Label','SetText','string','disabled',false),row('missing','cc.Label','SetText','string','missing')];
 rows[3].target={kind:'component',id:'missing'};
 const calls=[],warnings=[],event=new SerializableEvent(n=>warnings.push(n));
 const resolver=(target,m)=>target.id==='target'?(...args)=>{calls.push([m.id,args[0]]);if(args[0]==='first')rows[1].arguments[0].value='mutated';}:undefined;
 event.configure(doc(rows),resolver);event.invoke();
 assert.deepEqual(calls,[['ev4:cc.Label.SetText','first'],['ev4:cc.Label.SetText','last']]);assert.equal(warnings.length,1);
 const before=event.persistentDocument;assert.throws(()=>event.configure(doc([rows[0],rows[0]]),resolver));assert.equal(event.persistentDocument,before);
 assert.throws(()=>event.configure(doc([row('wrong','cc.Label','SetFontSize','number','32')]),resolver));assert.equal(event.persistentDocument,before);
});
test('EV8 five curated adapters remain strict; failure isolation and bounded listener list',()=>{
 assert.equal(actions.length,5);
 const values={string:'text',number:42,boolean:false};
 const rows=actions.map(([c,n,t],i)=>row('a'+i,c,n,t,values[t]));
 const got=[],warnings=[],e=new SerializableEvent(n=>warnings.push(n));
 const resolve=(_target,m)=>(...args)=>{got.push(args[0]);if(m.id==='ev4:cc.Sprite.SetGrayscale')throw Error('adapter');};
 e.configure(doc(rows),resolve);e.invoke();assert.deepEqual(got,[...actions.map(a=>values[a[2]])]);assert.equal(warnings.length,1);
 assert.throws(()=>e.configure(doc(Array.from({length:65},(_,i)=>row('id'+i,'cc.Label','SetText','string','x'))),resolve));
});
test('EV8 dynamic/compiled rejection-only boundary and unrelated data allowed',()=>{
 assert.throws(()=>assertNoRetiredEventData([{__type__:'cc.Button',clickEvents:[]}]),/EV8 retired/);
 assert.throws(()=>assertNoRetiredEventClass('cc.ClickEvent'),/EV8 retired/);
 assert.throws(()=>assertNoRetiredEventClass('cc.Toggle',['serializedClickSignals']),/EV8 retired/);
 assert.doesNotThrow(()=>assertNoRetiredEventData({__type__:'Game.Unrelated',clickEvents:[],note:'cc.ClickEvent'}));
});
