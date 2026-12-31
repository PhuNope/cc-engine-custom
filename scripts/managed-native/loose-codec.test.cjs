// Actual ccbuild-compatible Babel loose transform: spread on a Set is compiled
// as concat(Set), which formerly turned the reachability worklist into one Set.
'use strict';
const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const ts=require('typescript'), babel=require('@babel/core');
test('S6 Babel loose compiler preserves actual managed graph reachability and cycles',t=>{
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'managed-loose-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    for(const name of ['ManagedGraph','SerializableMap','ExternalReference','ManagedNativeRuntime','ManagedWireGuard','ManagedEventRuntime','SerializableEvent','CallableRegistry']){
        const source=fs.readFileSync(path.join(__dirname,'../../engine-features',name+'.ts'),'utf8');
        const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS}}).outputText;
        const output=babel.transformSync(js,{configFile:false,babelrc:false,
            presets:[[require('@babel/preset-env'),{loose:true,ignoreBrowserslistConfig:true}]],
            plugins:[[require('@babel/plugin-transform-for-of'),{loose:true}]]}).code;
        fs.writeFileSync(path.join(dir,name+'.js'),output);
    }
    const {ManagedGraphCodec}=require(path.join(dir,'ManagedGraph.js'));
    class A{constructor(){this.next=null;}}
    const ref={kind:'managed-reference',classId:'A'};
    const schema={a:ref,b:ref};
    const codec=new ManagedGraphCodec([{classId:'A',ctor:A,fields:{next:ref}}]);
    const one=new A(),two=new A();one.next=two;two.next=one;
    const wire=codec.encode({a:one,b:one},schema);
    codec.validate(wire,schema);
    const copy=codec.decode(wire,()=>({}),schema);
    assert.equal(copy.a,copy.b);assert.equal(copy.a.next.next,copy.a);assert.notEqual(copy.a,one);
    // EV3 live clone oracle exposed the same loose spread issue in EV1
    // runtime subscriptions. This actually executes the Babel-transformed class.
    const {SerializableEvent}=require(path.join(dir,'SerializableEvent.js'));
    const event=new SerializableEvent();let calls=0;
    event.subscribe(n=>{calls+=n;});event.invoke(3);assert.equal(calls,3);
});
