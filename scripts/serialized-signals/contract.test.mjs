import test from 'node:test';
import assert from 'node:assert/strict';
import {dispatchSerializedSignals, SIGNAL_ACTIONS} from '../../engine-features/SerializedSignals.ts';
const target = {};
const make=(id,overrides={})=>({id,enabled:true,action:'cc.Label.SetText.v1',target,textValue:id,numberValue:24,boolValue:false,...overrides});
test('GD3d dispatch is typed, ordered and snapshot-isolated with disabled/invalid rows skipped',()=>{
 const rows=[make('first'),make('last'),make('disabled',{enabled:false}),make('wrong',{action:'cc.Label.SetFontSize.v1',numberValue:'32'}),make('duplicate'),make('duplicate'),make('missing',{target:null})];
 const calls=[],warnings=[];
 dispatchSerializedSignals(rows,(action,to,arg)=>{
  assert.equal(to,target);calls.push([action,arg]);
  if(arg==='first') rows[1].textValue='mutated';
  return true;
 },s=>warnings.push(s));
 assert.deepEqual(calls,[['cc.Label.SetText.v1','first'],['cc.Label.SetText.v1','last'],['cc.Label.SetText.v1','duplicate']]);
 assert.equal(warnings.length,3);
});
test('GD3d five stable adapters are strict, failures isolated and list bounded',()=>{
 assert.equal(SIGNAL_ACTIONS.length,5);
 const rows=[make('a',{action:'cc.Sprite.SetGrayscale.v1',boolValue:false}),make('b',{action:'cc.Label.SetFontSize.v1',numberValue:42}),make('c',{action:'cc.Button.SetInteractable.v1',boolValue:true}),make('d',{action:'evil.call',textValue:'x'}),make('e',{action:'cc.Sprite.SetEnabled.v1',boolValue:true})];
 const got=[],warnings=[];
 dispatchSerializedSignals(rows,(_a,_t,arg)=>{got.push(arg);if(arg===false)throw Error('adapter');return true},s=>warnings.push(s));
 assert.deepEqual(got,[false,42,true,true]);assert.equal(warnings.length,2);
 dispatchSerializedSignals(Array.from({length:65},(_,i)=>make('id'+i)),()=>{assert.fail('oversized list executed')},s=>warnings.push(s));
 assert.equal(warnings.length,3);
});
