// Runtime-facing typed package facade. ArchiveProvider owns transport/cache;
// package leases own logical dependencies and actual Cocos Asset references.
import {inspectNativeTable,nativeClass,requireAB4 as check} from './ab4-native-table.mjs';
const unique=xs=>[...new Set(xs)].sort();
const abort=signal=>{if(signal?.aborted)throw new DOMException('AB4 cancelled','AbortError')};
const record=m=>Object.fromEntries([...m].sort(([a],[b])=>a<b?-1:a>b?1:0));
function bump(m,ids,delta){for(const id of ids){const n=(m.get(id)??0)+delta;check(n>=0,'lease underflow');if(n)m.set(id,n);else m.delete(id);}}
export class ContentPackages {
    #packages=new Map();#reserved=new Set();
    Register(pkg){const id=pkg.Describe().catalog.packageId;check(!this.#packages.has(id),'duplicate mounted package '+id);this.#packages.set(id,pkg);return pkg;}
    Get(id){const p=this.#packages.get(id);check(p,'unknown package '+id);return p;}
    ReserveReplacement(id,previous,next){
        check(!this.#reserved.has(id)&&this.Get(id)===previous&&next.Describe().catalog.packageId===id&&next.Describe().catalog.generation>previous.Describe().catalog.generation,'generation replacement conflict');
        this.#reserved.add(id);let active=true;
        return Object.freeze({Commit:()=>{check(active,'replacement closed');active=false;this.#packages.set(id,next);this.#reserved.delete(id);return next;},Cancel:()=>{if(active){active=false;this.#reserved.delete(id);}}});
    }
    Replace(id,previous,next){return this.ReserveReplacement(id,previous,next).Commit();}
    Unload(id){check(!this.#reserved.has(id),'generation replacement pending');const p=this.Get(id);p.Close();this.#packages.delete(id);}
}
export class ResourcePackage {
    #provider;#description;#bundles;#assets;#addresses;#uuid;#runtime;#bundleRefs=new Map();#assetRefs=new Map();#pending=0;#closed=false;#cc;#mount;#nativeBase;#nativeBusy=Promise.resolve();#heldNative=new Map();#ownedNative=new Set();#oldBase;#leases=new WeakSet();#featureAdmission;
    constructor(provider){
        this.#provider=provider;this.#description=provider.Describe();
        const c=this.#description.catalog;
        this.#bundles=new Map(c.bundles.map(b=>[b.id,b]));this.#assets=new Map(c.assets.map(a=>[a.id,a]));
        this.#addresses=new Map(c.assets.filter(a=>a.address!==null).map(a=>[a.address,a]));this.#uuid=new Map(c.assets.filter(a=>a.subasset===null).map(a=>[a.uuid,a]));
        this.#runtime=new Map(this.#description.receipt.runtime.map(a=>[a.path,a]));
    }
    Describe(){return structuredClone(this.#description);}
    async CacheStats(){return this.#provider.CacheStats?.()??null;}
    Stats(){return {closed:this.#closed,pending:this.#pending,bundles:record(this.#bundleRefs),assets:record(this.#assetRefs),nativeAssets:this.#heldNative.size,transport:this.#provider.Stats(),...(this.#featureAdmission?{featureAdmission:this.#featureAdmission.Stats()}:{} )};}
    #open(signal){check(!this.#closed,'package closed');abort(signal);}
    #select(selector){
        check(selector&&Object.keys(selector).length===1,'explicit address, uuid or id selector required');
        const key=Object.keys(selector)[0],value=selector[key],row=key==='address'?this.#addresses.get(value):key==='uuid'?this.#uuid.get(value):key==='id'?this.#assets.get(value):null;
        check(row,'unknown asset '+value);return row;
    }
    FindLabel(label,type){this.#open();return [...this.#assets.values()].filter(x=>x.labels.includes(label)&&(!type||x.type===type||nativeClass(x)===type)).map(x=>structuredClone(x));}
    #bundleClosure(ids){const seen=new Set();const visit=id=>{if(seen.has(id))return;const b=this.#bundles.get(id);check(b,'unknown bundle '+id);seen.add(id);b.dependencies.forEach(visit)};ids.forEach(visit);return [...seen].sort();}
    #assetClosure(row){const seen=new Map();const visit=a=>{check(a,'missing asset dependency');if(seen.has(a.id))return;seen.set(a.id,a);a.dependencies.forEach(id=>visit(this.#assets.get(id)));};visit(row);return [...seen.values()];}
    #lease(bundleIds,assetIds,value,dispose){
        bump(this.#bundleRefs,bundleIds,1);bump(this.#assetRefs,assetIds,1);let live=true;
        const lease=Object.freeze({Value:value,get IsReleased(){return !live;},Release:()=>{if(!live)return;if(this.#cc&&value instanceof this.#cc.SceneAsset)check(this.#cc.director.getScene()!==value.scene,'cannot release active scene');live=false;try{dispose?.();}finally{bump(this.#assetRefs,assetIds,-1);bump(this.#bundleRefs,bundleIds,-1);}}});this.#leases.add(lease);return lease;
    }
    async #operation(options,fn){this.#open(options.signal);this.#pending++;try{return await fn();}finally{this.#pending--;}}
    async #preload(ids,options){const archives=unique(ids.map(x=>this.#bundles.get(x).archiveId));await Promise.all(archives.map(a=>this.#provider.PreloadArchive(a,options)));this.#open(options.signal);}
    async LoadBundle(id,options={}){return this.#operation(options,async()=>{const ids=this.#bundleClosure([id]);this.#featureAdmission?.Validate(ids);await this.#preload(ids,options);const features=await this.#featureAdmission?.Acquire(ids,options);try{this.#open(options.signal);return this.#lease(ids,[],Object.freeze({id,bundles:Object.freeze(ids.slice())}),()=>features?.Release());}catch(e){features?.Release();throw e;}});}
    async PreloadFeatures(id,options={}){return this.#operation(options,async()=>{check(this.#featureAdmission,'BF5 feature admission not bound');const ids=this.#bundleClosure([id]);this.#featureAdmission.Validate(ids);const features=await this.#featureAdmission.Acquire(ids,options);try{this.#open(options.signal);return this.#lease(ids,[],features.Value,()=>features.Release());}catch(e){features.Release();throw e;}});}
    async Preload(selector,type,options={}){const row=this.#select(selector);check(row.type===type||nativeClass(row)===type,'asset type mismatch');const l=await this.LoadSource(selector,row.type,options);try{if(options.preloadFeatures){check(this.#featureAdmission,'BF5 feature admission not bound');const ids=this.#bundleClosure(this.#assetClosure(row).map(a=>a.bundleId));this.#featureAdmission.Validate(ids);const f=await this.#featureAdmission.Acquire(ids,options);f.Release();}}finally{l.Release();}}
    async LoadSource(selector,type,options={}){
        return this.#operation(options,async()=>{const row=this.#select(selector);check(row.type===type,'asset type mismatch');const rows=this.#assetClosure(row),bundles=this.#bundleClosure(rows.map(a=>a.bundleId));
        let bytes;for(const a of rows){const b=await this.#provider.LoadSource(a.id,options);this.#open(options.signal);if(a===row)bytes=b;}
        return this.#lease(bundles,rows.map(a=>a.id),bytes.slice());});
    }
    async ReadRuntime(path,options={}){return this.#operation(options,async()=>{check(this.#runtime.has(path),'unknown runtime route '+path);const b=await this.#provider.LoadRuntime(path,options);this.#open(options.signal);return b.slice();});}
    async ReadNativeImport(uuid,classId,options={}){
        return this.#operation(options,async()=>{const row=this.#select({uuid});check(nativeClass(row)===classId,'native asset type mismatch');const bytes=await this.#provider.LoadSource(row.id,options);this.#open(options.signal);inspectNativeTable(bytes,row,this.#uuid);return bytes.slice();});
    }
    // The player owns one exact native import scope. Do not reset AssetManager
    // (which would destroy unrelated builtins). Native imports cannot be
    // interpreted from source:scene or source:prefab.
    BindNative(cc,base,{featureAdmission}={}){
        this.#open();check(!this.#cc&&cc?.assetManager&&typeof cc.mountVerifiedNativeEventImports==='function'&&typeof cc.validateNativeEventContentTables==='function','native AssetManager ABI unavailable/already bound');
        const u=new URL(base);check(!u.search&&!u.hash&&!u.username&&!u.password&&['http:','https:'].includes(u.protocol),'native scope URL');
        this.#nativeBase=u.href.replace(/\/$/,'')+'/'+crypto.randomUUID();this.#mount=cc.mountVerifiedNativeEventImports(this.#nativeBase,[]);try{featureAdmission?.Attach(this.#description,cc);}catch(e){this.#mount.close();this.#mount=undefined;throw e;}this.#featureAdmission=featureAdmission;this.#cc=cc;this.#oldBase=cc.assetManager.generalImportBase;cc.assetManager.generalImportBase=this.#nativeBase;
    }
    async LoadAsset(selector,type,options={}){
        return this.#operation(options,async()=>{
            const row=this.#select(selector);check(nativeClass(row)&&nativeClass(row)===type,'native asset type mismatch');check(this.#cc,'native AssetManager not bound');
            const rows=this.#assetClosure(row),bundles=this.#bundleClosure(rows.map(a=>a.bundleId));
            check(rows.every(x=>nativeClass(x)),'native closure contains raw source');this.#featureAdmission?.Validate(bundles);
            const entries=[];let nativeBytes=0;for(const a of rows){const b=await this.#provider.LoadSource(a.id,options);this.#open(options.signal);nativeBytes+=b.byteLength;check(nativeBytes<=64*1024*1024,'native closure byte quota');const inspected=inspectNativeTable(b,a,this.#uuid);this.#featureAdmission?.ValidateTable(a,inspected.table);entries.push([a.uuid,inspected]);}
            // All bytes and classes/managed graph/event references preflight
            // before any native deserialization, publication or lifecycle.
            const featureLease=await this.#featureAdmission?.Acquire(bundles,options);let published=false;
            const previous=this.#nativeBusy;let unlock;this.#nativeBusy=new Promise(ok=>{unlock=ok;});await previous;
            try{
                this.#open(options.signal);const cc=this.#cc,am=cc.assetManager;
                cc.validateNativeEventContentTables(entries.map(([id,x])=>[id,x.table]));
                // Resolve all installed material effects before creating any
                // native GPU resource. External code/effect source is not data.
                for(const [,x] of entries)if(x.factory?.kind==='material'){
                    const e=cc.EffectAsset.get(x.factory.effectName);check(e&&e.techniques?.length>x.factory.technique,'material effect/technique not installed');
                }
                for(const a of rows){const cached=am.assets.get(a.uuid);check(!cached||this.#ownedNative.has(a.uuid),'native UUID already owned outside package '+a.uuid);}
                this.#mount.add(entries.filter(([,x])=>!x.factory).map(([id,x])=>[id,x.text]));
                for(const a of rows)this.#ownedNative.add(a.uuid);
                check(am.generalImportBase===this.#nativeBase,'native import scope changed');
                const direct=[];
                let value,rootHeld=false;
                try{
                    for(const [id,x] of entries)if(x.factory){
                        let resource=am.assets.get(id);
                        if(!resource){
                            const f=x.factory;
                            resource=f.kind==='rgba8'?new cc.Texture2D():new cc.Material();
                            try{
                                if(f.kind==='rgba8'){resource.reset({width:f.width,height:f.height});resource.uploadData(f.pixels);check(resource.getGFXTexture(),'texture GPU upload failed');}
                                else{resource.initialize({effectName:f.effectName,technique:f.technique});check(resource.passes.length>0,'material has no passes');}
                                resource._uuid=id;am.assets.add(id,resource);
                            }catch(e){resource.destroy();throw e;}
                        }
                        const ctor=cc.js.getClassById(nativeClass(this.#uuid.get(id)))||cc.js.getClassByName(nativeClass(this.#uuid.get(id)));
                        check(ctor&&resource instanceof ctor,'direct imported type mismatch');resource.addRef();direct.push(resource);
                    }
                    value=await new Promise((ok,bad)=>am.loadAny({uuid:row.uuid},(e,v)=>e?bad(e):ok(v)));
                    const ctor=cc.js.getClassById(type)||cc.js.getClassByName(type);
                    check(ctor&&value instanceof ctor&&value instanceof cc.Asset&&!value.isDefault,'native loader returned wrong type');
                    value.addRef();rootHeld=true;this.#open(options.signal);
                    for(const a of rows){const count=this.#heldNative.get(a.uuid)??0;this.#heldNative.set(a.uuid,count+1);}
                    const lease=this.#lease(bundles,rows.map(a=>a.id),value,()=>{try{value.decRef();for(const resource of direct)resource.decRef();for(const a of rows){const n=this.#heldNative.get(a.uuid)-1;if(n)this.#heldNative.set(a.uuid,n);else this.#heldNative.delete(a.uuid);}}finally{featureLease?.Release();}});published=true;return lease;
                }catch(e){if(rootHeld)value.decRef();for(const resource of direct)resource.decRef();throw e;}
            }finally{unlock();if(!published)featureLease?.Release();}
        });
    }
    async Instantiate(selector,options={}){
        const asset=await this.LoadAsset(selector,'cc.Prefab',options);try{const node=this.#cc.instantiate(asset.Value);check(node&&!node.parent,'expected detached clone');
        return Object.freeze({Value:node,get IsReleased(){return asset.IsReleased;},Release:()=>{if(!asset.IsReleased){if(this.#cc.isValid(node,true))node.destroy();asset.Release();}}});}catch(e){asset.Release();throw e;}
    }
    async LoadScene(selector,options={}){
        const l=await this.LoadAsset(selector,'cc.SceneAsset',options);if(!l.Value.validate()){l.Release();throw Error('AB4 invalid SceneAsset');}return l;
    }
    // A SceneAsset is returned inert. Explicit activation retains the lease;
    // caller must transition away before releasing its scene.
    ActivateScene(lease){this.#open();check(this.#cc&&lease&&this.#leases.has(lease)&&!lease.IsReleased&&lease.Value instanceof this.#cc.SceneAsset&&lease.Value.validate(),'invalid scene lease');this.#cc.director.runSceneImmediate(lease.Value);return lease.Value.scene;}
    Close(){if(this.#closed)return;check(!this.#pending&&!this.#bundleRefs.size&&!this.#assetRefs.size,'active operations or leases');if(this.#mount){check(typeof this.#mount.close==='function','native generation close requires AB4 Engine; restart legacy player');this.#mount.close();}
        this.#closed=true;if(this.#cc?.assetManager.generalImportBase===this.#nativeBase&&this.#cc)this.#cc.assetManager.generalImportBase=this.#oldBase;this.#provider.Close();}
}
