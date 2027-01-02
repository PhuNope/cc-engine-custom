// Browser-safe pinned AB2 receipt/catalog/pins. No content execution.
import {LIMITS,canonical,parseCanonical,parseHeader,validateCatalog,validatePinsWithHash,validateIndex} from './ab0-wire.mjs';
export const check=(v,m)=>{if(!v)throw Error('AB3 '+m)};
export const isSha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const slug=x=>typeof x==='string'&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(x);
const shape=(x,keys)=>check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.split(',').sort().join(','),'invalid shape');
const uint=(x,max)=>Number.isSafeInteger(x)&&x>=0&&x<=max;
export const sha256=async b=>Array.from(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
export const same=(a,b)=>canonical(a)===canonical(b);
const enc=new TextEncoder();
const key=(archive,id)=>archive+':'+id;
const runtimeKinds=Object.freeze({'scene.json':'scene','builtin-meta.json':'metadata','effects.json':'effect','effect-settings.bin':'effect','sprite-material.json':'material','sprite-pass.json':'material','sprite.rgba':'texture','audio.wavpack':'audio'});
function closures(c){
    const bm=new Map(c.bundles.map(b=>[b.id,b])),memo=new Map();
    const visit=id=>{if(!memo.has(id)){const result=new Set([id]);for(const d of bm.get(id).dependencies)for(const t of visit(d))result.add(t);memo.set(id,result);}return memo.get(id)};
    return new Map([...bm.keys()].map(id=>[id,visit(id)]));
}
export async function admitMetadata(rb,cb,pb,expectedReceipt){
    check([rb,cb,pb].every(b=>b instanceof Uint8Array&&b.length>0&&b.length<=LIMITS.index),'metadata byte quota');
    check(isSha(expectedReceipt)&&await sha256(rb)===expectedReceipt,'receipt pin');
    const r=parseCanonical(rb);
    shape(r,'version,status,buildQualified,sourceReceiptSha256,sourceFingerprint,planFingerprint,catalogSha256,pinsSha256,bundlePolicies,assets,runtime,markers,summary');
    check(r.version===1&&r.status==='archived-content-candidate'&&r.buildQualified===false&&[r.sourceReceiptSha256,r.sourceFingerprint,r.planFingerprint,r.catalogSha256,r.pinsSha256].every(isSha),'package identity');
    check(await sha256(cb)===r.catalogSha256&&await sha256(pb)===r.pinsSha256,'catalog/pins drift');
    const c=validateCatalog(cb),pins=validatePinsWithHash(pb,c,r.catalogSha256),closure=closures(c);
    const routes=new Map(c.archives.map(a=>[a.id,a])),bundleMap=new Map(c.bundles.map(b=>[b.id,b])),assetMap=new Map(c.assets.map(a=>[a.id,a]));
    const policies=new Map();
    check(Array.isArray(r.bundlePolicies)&&r.bundlePolicies.length===c.bundles.length,'bundle policies count');
    for(const b of r.bundlePolicies){
        shape(b,'bundleId,scope,channel,activation');
        check(bundleMap.has(b.bundleId)&&!policies.has(b.bundleId)&&['local','remote'].includes(b.scope)&&slug(b.channel)&&['boot','on-demand'].includes(b.activation),'bundle policy');
        policies.set(b.bundleId,b);
    }
    check(policies.get('main')?.scope==='local'&&policies.get('main')?.activation==='boot','main runtime policy');
    for(const a of c.archives)check(new Set(a.bundleIds.map(b=>policies.get(b).scope+':'+policies.get(b).channel)).size===1,'mixed archive scope');
    for(const b of c.bundles)if(policies.get(b.id).scope==='local'&&policies.get(b.id).activation==='boot')check([...closure.get(b.id)].every(d=>policies.get(d).scope==='local'),'local boot remote dependency');
    const byArchive=new Map(c.archives.map(a=>[a.id,new Map()])),assets=new Map(),runtime=new Map(),markers=new Map();
    function expected(archive,id,kind){
        check(routes.has(archive)&&isSha(id),'invalid resource route');
        const map=byArchive.get(archive),existing=map.get(id);
        check(!existing||existing.kind===kind,'conflicting object kind');
        if(!existing)map.set(id,{id,kind,assets:[],runtime:null,marker:false});
        return map.get(id);
    }
    check(Array.isArray(r.assets)&&r.assets.length===c.assets.length,'asset route count');
    for(const a of r.assets){
        shape(a,'id,archiveId,objectId');const asset=assetMap.get(a.id);
        check(asset&&!assets.has(a.id)&&asset.objectId===a.objectId&&asset.type.startsWith('source:')&&routes.has(a.archiveId)&&routes.get(a.archiveId).bundleIds.some(b=>closure.get(asset.bundleId).has(b)),'asset route invalid');
        expected(a.archiveId,a.objectId,'raw').assets.push(asset);assets.set(a.id,a);
    }
    check(Array.isArray(r.runtime)&&r.runtime.length<=Object.keys(runtimeKinds).length,'runtime routes');
    for(const t of r.runtime){
        shape(t,'path,archiveId,objectId,bytes,kind');
        check(Object.hasOwn(runtimeKinds,t.path)&&!runtime.has(t.path)&&t.kind===runtimeKinds[t.path]&&t.archiveId===bundleMap.get('main')?.archiveId&&uint(t.bytes,LIMITS.entry),'runtime route invalid');
        const e=expected(t.archiveId,t.objectId,t.kind);check(!e.runtime&&!e.assets.length&&!e.marker,'runtime object alias');e.runtime=t;runtime.set(t.path,t);
    }
    check(runtime.has('scene.json'),'runtime scene absent');
    check(Array.isArray(r.markers)&&r.markers.length<=c.archives.length,'metadata routes');
    for(const t of r.markers){
        shape(t,'archiveId,objectId');const a=routes.get(t.archiveId);
        check(a&&!markers.has(a.id)&&t.objectId===await sha256(enc.encode(canonical({version:1,archiveId:a.id,bundleIds:a.bundleIds,kind:'empty-bundle-metadata'})))&&byArchive.get(a.id).size===0,'metadata route invalid');
        expected(a.id,t.objectId,'metadata').marker=true;markers.set(a.id,t);
    }
    const bytes=pins.archives.reduce((n,p)=>n+p.bytes,0),objects=[...byArchive.values()].reduce((n,m)=>n+m.size,0);
    shape(r.summary,'archives,objects,payloadBytes,archiveBytes,loosePayloadFiles,runtimeFiles,sourceAssets');
    check(c.archives.every(a=>byArchive.get(a.id).size>0)&&r.summary.objects===objects,'asset route/object inventory mismatch');
    check(bytes<=LIMITS.file&&r.summary.archiveBytes===bytes&&r.summary.archives===c.archives.length&&r.summary.runtimeFiles===runtime.size&&r.summary.sourceAssets===assets.size&&r.summary.loosePayloadFiles===0&&uint(r.summary.payloadBytes,bytes),'receipt metrics mismatch');
    return {receipt:r,catalog:c,pins,receiptSha256:expectedReceipt,routes,byArchive,assets,runtime,markers,closure};
}
export async function validateArchiveIndex(meta,route,pin,headerBytes,indexBytes){
    const h=parseHeader(headerBytes,pin.bytes);
    check(await sha256(indexBytes)===pin.indexSha256,'index hash');
    const ix=validateIndex(indexBytes,h);
    check(ix.archiveId===pin.id&&route.id===pin.id&&same(ix.bundleIds,route.bundleIds)&&same(ix.catalog,meta.catalog.packingMode==='pack-all'?meta.catalog:null),'archive membership/catalog');
    validateRoutes(meta,route,ix);return {header:h,index:ix};
}
export function validateRoutes(meta,route,ix){
    const expected=meta.byArchive.get(route.id);
    check(expected&&expected.size===ix.objects.length,'unrouted payload');
    for(const o of ix.objects){
        const e=expected.get(o.id);check(e&&o.kind===e.kind,'object route/kind');
        for(const a of e.assets)check(o.owners.some(b=>meta.closure.get(a.bundleId).has(b)),'asset route ownership');
        if(e.runtime)check(o.owners.includes('main')&&o.encodedLength===e.runtime.bytes,'runtime object route');
        if(e.marker)check(same(o.owners,route.bundleIds)&&ix.objects.length===1,'metadata owner');
    }
}
export async function validateFull(meta,route,pin,bytes){
    check(bytes.length===pin.bytes&&await sha256(bytes)===pin.sha256,'archive whole hash/size');
    const hb=bytes.subarray(0,64),h=parseHeader(hb,pin.bytes);
    const result=await validateArchiveIndex(meta,route,pin,hb,bytes.subarray(64,64+h.indexLength));
    let at=64+h.indexLength;
    for(const o of result.index.objects){
        check(bytes.subarray(at,o.offset).every(n=>n===0),'nonzero padding');
        check(await sha256(bytes.subarray(o.offset,o.offset+o.encodedLength))===o.id,'payload hash');
        at=o.offset+o.encodedLength;
    }
    check(at===bytes.length,'archive end');return result;
}
