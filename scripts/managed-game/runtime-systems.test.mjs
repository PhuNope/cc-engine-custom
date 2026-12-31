import test from 'node:test';
import assert from 'node:assert/strict';
import {actionRouter,gridPath,validateSystems} from './runtime-systems.mjs';
import {validDebugOperation} from './editor-debug.mjs';
const fixture=()=>({version:1,actions:[{name:'Jump',dead_zone:.2,bindings:['KeyJ','PadButton0']},{name:'Move',dead_zone:.2,bindings:['PadAxis1-']}],services:[{name:'Score',initial:7},{name:'Clock',initial:0}],navigation:{width:6,height:5,cell_size:32,blocked:[2,4,8,11,14,20],start:[0,1],goal:[4,1]}});
test('strict config rejects conflicts, invalid bindings, service duplicates and stale cells',()=>{
    assert.deepEqual(validateSystems(fixture()),fixture());
    for(const change of [c=>c.actions[1].bindings=['KeyJ'],c=>c.actions[0].bindings=['F5'],c=>c.actions[0].dead_zone=NaN,c=>c.actions[0].bindings=[],c=>c.services.push(c.services[0]),c=>c.navigation.blocked.push(99),c=>c.navigation.blocked.reverse(),c=>c.navigation={...c.navigation,start:[8,0]},c=>c.extra=true]){
        const c=fixture();change(c);assert.throws(()=>validateSystems(c),/runtime systems/);
    }
});
test('new keyboard key, held repeat, aggregate bindings, analog dead zone, disconnect and focus release',()=>{
    const r=actionRouter(fixture().actions);
    r.key('Space',true);assert.equal(r.strength('Jump'),0);r.key('KeyJ',true);r.key('KeyJ',true);
    assert.deepEqual(r.snapshot()[0],{name:'Jump',strength:1,presses:1,releases:0});
    r.sample({connected:true,buttons:[{value:1}],axes:[0,-.1]});r.key('KeyJ',false);
    assert.equal(r.strength('Jump'),1);assert.equal(r.strength('Move'),0);
    r.sample({connected:true,buttons:[{value:0}],axes:[0,-.6]});
    assert.equal(r.strength('Jump'),0);assert.ok(Math.abs(r.strength('Move')-.5)<1e-9);
    r.sample(null);assert.equal(r.strength('Move'),0);assert.equal(r.snapshot()[1].releases,1);
    r.key('KeyJ',true);r.clear();assert.deepEqual(r.snapshot()[0],{name:'Jump',strength:0,presses:2,releases:2});
});
test('baked native runtime grid path detours around barrier, returns no route for isolated endpoint',()=>{
    const g=fixture().navigation;const route=gridPath(g,g.start,g.goal);assert.equal(route.length,11);assert.ok(route.some(p=>p[0]===2&&p[1]===4));
    assert.equal(gridPath(g,g.start,[5,0]),null);assert.equal(gridPath(g,[2,0],g.goal),null);
    assert.deepEqual(gridPath(g,g.start,g.start),[g.start]);assert.equal(gridPath(g,[-1,0],g.goal),null);
});
test('bounded typed runtime service and navigation edits, not arbitrary methods',()=>{
    assert.ok(validDebugOperation({type:'service_set',name:'Score',expected:7,value:19}));
    assert.ok(validDebugOperation({type:'navigation_query',start:[0,1],goal:[5,0]}));
    for(const o of [{type:'service_set',name:'Score',expected:7,value:2**31},{type:'service_set',name:'/path',expected:0,value:1},{type:'navigation_query',start:[0,1],goal:[32,0]},{type:'navigation_query',start:[0,1],goal:[5,0],script:'bad'}])assert.equal(validDebugOperation(o),false);
});
