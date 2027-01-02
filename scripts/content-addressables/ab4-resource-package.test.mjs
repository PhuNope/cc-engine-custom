import test from 'node:test';
import assert from 'node:assert/strict';
import {ResourcePackage,ContentPackages} from './ab4-resource-package.mjs';
const uuid=i=>'00000000-0000-4000-8000-'+String(i).padStart(12,'0');
const asset=(i,bundleId,type,dependencies=[])=>({id:uuid(i)+':',uuid:uuid(i),subasset:null,address:'a/'+i,labels:['demo'],type,bundleId,dependencies,objectId:'a'.repeat(64)});
function fixture(){
 const a=asset(1,'shared','source:text'),b=asset(2,'main','source:text',[a.id]),c=asset(3,'extra','source:text',[a.id]);
 const catalog={packageId:'fixture',generation:1,bundles:[{id:'shared',archiveId:'shared',dependencies:[]},{id:'main',archiveId:'main',dependencies:['shared']},{id:'extra',archiveId:'extra',dependencies:['shared']}],assets:[a,b,c]};
 const calls=[];const provider={Describe:()=>({catalog,receipt:{runtime:[{path:'scene.json',kind:'scene'}],bundlePolicies:catalog.bundles.map(x=>({bundleId:x.id,activation:x.id==='main'?'boot':'on-demand'}))}}),PreloadArchive:async(id,o)=>{if(o.signal?.aborted)throw Error('cancelled');calls.push('bundle:'+id)},LoadSource:async(id,o)=>{if(o.signal?.aborted)throw Error('cancelled');calls.push(id);return Uint8Array.of(1,2)},LoadRuntime:async p=>{calls.push(p);return Uint8Array.of(3)},Close:()=>calls.push('closed'),Stats:()=>({})};
 return {a,b,c,provider,calls};
}
test('typed addresses/UUID, shared dependency leases, independent release and labels',async()=>{
 const {a,b,c,provider,calls}=fixture(),pkg=new ResourcePackage(provider),left=await pkg.LoadBundle('main'),right=await pkg.LoadBundle('extra');
 assert.deepEqual(pkg.Stats().bundles,{extra:1,main:1,shared:2});left.Release();assert.deepEqual(pkg.Stats().bundles,{extra:1,shared:1});
 const l=await pkg.LoadSource({address:b.address},'source:text'),r=await pkg.LoadSource({uuid:c.uuid},'source:text');
 assert.deepEqual(pkg.FindLabel('demo').map(x=>x.id),[a.id,b.id,c.id]);assert.equal(pkg.Stats().assets[a.id],2);l.Release();l.Release();assert.equal(pkg.Stats().assets[a.id],1);
 r.Release();right.Release();assert.deepEqual(pkg.Stats().bundles,{});assert.deepEqual(pkg.Stats().assets,{});
 assert.ok(calls.includes(a.id));pkg.Close();assert.equal(calls.at(-1),'closed');
});
test('missing, wrong type, pre-aborted request and closing active lease fail closed',async()=>{
 const {provider,calls}=fixture(),pkg=new ResourcePackage(provider);
 await assert.rejects(pkg.LoadSource({address:'no'},'source:text'),/unknown/);
 await assert.rejects(pkg.LoadSource({address:'a/2'},'source:scene'),/type/);
 await assert.rejects(pkg.LoadAsset({address:'a/2'},'cc.JsonAsset'),/native/);
 const ctl=new AbortController();ctl.abort();await assert.rejects(pkg.LoadBundle('main',{signal:ctl.signal}),/cancel/i);assert.equal(calls.length,0);
 const l=await pkg.LoadBundle('main');assert.throws(()=>pkg.Close(),/active/);l.Release();pkg.Close();
 await assert.rejects(pkg.LoadBundle('main'),/closed/);
});
test('managed runtime routes do not fall back, immutable byte copies',async()=>{
 const {provider,calls}=fixture(),pkg=new ResourcePackage(provider);await assert.rejects(pkg.ReadRuntime('unknown.json'),/unknown/);
 const r=await pkg.ReadRuntime('scene.json');assert.deepEqual(r,Uint8Array.of(3));assert.deepEqual(calls,['scene.json']);
});
test('one registry per package generation, reject duplicate mounts',()=>{
 const {provider}=fixture(),p=new ResourcePackage(provider),reg=new ContentPackages();reg.Register(p);assert.equal(reg.Get('fixture'),p);
 assert.throws(()=>reg.Register(new ResourcePackage(provider)),/duplicate/);reg.Unload('fixture');assert.throws(()=>reg.Get('fixture'),/unknown/);
});
