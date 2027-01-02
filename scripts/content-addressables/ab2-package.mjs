// Build a separate, verified archived-content artifact from a sealed GD15/FC4
// export. Never replace the loose player, execute source, or publish remotely.
import {lstat,readFile,writeFile,mkdir,mkdtemp,rename,rm,readdir,realpath} from 'node:fs/promises';
import {dirname,basename,join,resolve,relative,isAbsolute,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadExport} from '../managed-game/export-server.mjs';
import {classify} from './ab0-source-audit.mjs';
import {plan} from './ab1-planner.mjs';
import {LIMITS,parseCanonical,validateCatalog,validatePins} from './ab0-contract.mjs';
import {hash,canonical,check,cancel,layout,writeArchive,verifyArchive} from './ab2-archive.mjs';
const order=(a,b)=>a<b?-1:a>b?1:0;
const sort=(a,b)=>order(a.id,b.id);
const same=(a,b)=>canonical(a).equals(canonical(b));
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const unique=xs=>[...new Set(xs)].sort(order);
const shape=(x,keys)=>check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).sort().join(',')===keys.split(',').sort().join(','),'invalid shape');
const validPath=p=>typeof p==='string'&&p.length<=240&&p.split('/').every(x=>/^[a-z0-9][a-z0-9._-]*$/.test(x)&&!x.endsWith('.')&&!/^(con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/.test(x));
const runtimeKinds={'scene.json':'scene','builtin-meta.json':'metadata','effects.json':'effect','effect-settings.bin':'effect','sprite-material.json':'material','sprite-pass.json':'material','sprite.rgba':'texture','audio.wavpack':'audio'};
async function small(path,max=LIMITS.index){const s=await lstat(path);check(s.isFile()&&!s.isSymbolicLink()&&s.size<=max,'invalid metadata file');const b=await readFile(path);check(b.length===s.size,'metadata changed');return b}
const missing=async p=>{try{await lstat(p);return false}catch(e){if(e.code==='ENOENT')return true;throw e}};
const under=(a,b)=>{const r=relative(a,b);return r===''||(!r.startsWith('..'+sep)&&r!=='..'&&!isAbsolute(r))};
function closures(catalog){
    const bm=new Map(catalog.bundles.map(b=>[b.id,b])),memo=new Map();
    const visit=id=>{if(!memo.has(id)){const result=new Set([id]);for(const d of bm.get(id).dependencies)for(const t of visit(d))result.add(t);memo.set(id,result);}return memo.get(id)};
    return new Map([...bm.keys()].map(id=>[id,visit(id)]));
}

// Called only on an independently pinned, fully verified export snapshot.
// The AB1 plan is recalculated from the canonical request, not trusted JSON.
export function admitExport(sealed,request){
    const p=plan(request),c=structuredClone(p.catalog),rows=JSON.parse(sealed.files.get('fc4-plan.json')??'null');
    check(rows&&sealed.files.has('fc5-installed.json')&&sealed.files.has('fc3-receipt.json'),'FC4/FC5 sealed export required');
    check(sealed.receipt.preset?.mode?.toLowerCase()===c.mode,'profile mode differs from export');
    const profile=request.config.profiles.find(x=>x.id===request.profileId);
    const byPolicy=new Map(profile.policies.map(x=>[x.bundleId,x]));
    const policy=id=>byPolicy.get(id)??{bundleId:id,scope:'local',channel:'builtin',activation:id==='main'?'boot':'on-demand'};
    check(policy('main').scope==='local'&&policy('main').activation==='boot','baked runtime main must be local boot');
    const generatedPolicies=new Map();
    for(const obj of p.objects)if(obj.owners.length>1){
        const first=policy(obj.owners[0]),old=generatedPolicies.get(obj.ownerBundleId);
        generatedPolicies.set(obj.ownerBundleId,{bundleId:obj.ownerBundleId,scope:first.scope,channel:first.channel,activation:old?.activation==='boot'||obj.owners.some(b=>policy(b).activation==='boot')?'boot':'on-demand'});
    }
    const bundlePolicies=c.bundles.map(b=>generatedPolicies.get(b.id)??policy(b.id));
    const source=new Map(request.inventory.assets.map(a=>[a.uuid,a])),retained=new Map(rows.rows.filter(r=>r.decision==='keep').map(r=>[r.uuid,r]));
    check(retained.size===c.assets.length,'AB1 selected/FC4 retained closure differs; rebuild with matching retention');
    const declared=new Map(c.assets.map(a=>[a.uuid,a]));
    for(const a of c.assets){
        const s=source.get(a.uuid),r=retained.get(a.uuid);
        check(r&&s&&s.url==='db://'+r.path&&s.bundle===r.bundle&&s.bytes===r.bytes&&s.sourceSha256===r.sha256,'source/retained mismatch '+a.uuid);
        check(same(unique(r.dependencies),unique(a.dependencies.map(x=>x.split(':')[0]))),'dependency drift '+a.uuid);
    }
    // ABI identity comes from actual compiled executable and FC5 capabilities,
    // not AB1's advisory source ABI; not an executable hot-update license.
    const installed=JSON.parse(sealed.files.get('fc5-installed.json'));
    c.abi=hash(canonical({toolchain:installed.toolchain,capabilities:installed.capabilities,engine:installed.engine,loaders:installed.loaders}));
    const groups=new Map(c.archives.map(a=>[a.id,new Map()])),bm=new Map(c.bundles.map(b=>[b.id,b]));
    const assets=[],runtime=[];
    function add(archiveId,kind,identity,bytes,owners){
        const id=hash(bytes),group=groups.get(archiveId),old=group.get(id);
        // v1 identity is decoded SHA within an archive. Distinct admitted
        // kinds/imports cannot share a frame just because bytes coincide.
        // Different archives may legitimately retain isolated copies.
        check(!old||(old.identity===identity&&old.kind===kind),'incompatible equal bytes in one archive '+id);
        let item=group.get(id);
        if(!item){item={id,kind,bytes,owners:[],identity};group.set(id,item)}
        check(item.bytes.equals(bytes),'digest collision');item.owners=unique([...item.owners,...owners]);return id;
    }
    for(const obj of p.objects){
        const members=obj.assetIds.map(id=>declared.get(id.split(':')[0]));
        const first=retained.get(members[0].uuid),bytes=sealed.files.get(first.artifact);
        check(bytes&&bytes.length===obj.sourceBytes&&hash(bytes)===obj.sourceSha256,'retained object drift');
        const route=c.archives.find(a=>a.id===obj.archiveId);
        const owners=unique([obj.ownerBundleId,...obj.owners.filter(b=>route.bundleIds.includes(b))]);
        for(const a of members){
            const r=retained.get(a.uuid),s=source.get(a.uuid);
            check(r.sha256===obj.sourceSha256&&s.kind===obj.kind&&s.importKey===obj.importKey&&sealed.files.get(r.artifact).equals(bytes),'source shared identity drift');
        }
        // Raw retained source is DATA ONLY. It is not a native imported asset.
        const id=add(obj.archiveId,'raw','source:'+obj.id,bytes,owners);
        for(const a of members){a.objectId=id;assets.push({id:a.id,archiveId:obj.archiveId,objectId:id});}
    }
    const main=bm.get('main');check(main,'main runtime route missing');
    for(const [path,bytes] of sealed.files){
        const category=classify(path);
        check(category!=='unclassified','unclassified export content '+path);
        if(category!=='runtime-resource')continue;
        const objectId=add(main.archiveId,runtimeKinds[path],'runtime:'+path,bytes,['main']);
        runtime.push({path,archiveId:main.archiveId,objectId,bytes:bytes.length,kind:runtimeKinds[path]});
    }
    check(runtime.some(x=>x.path==='scene.json'),'runtime scene missing');
    // Each empty logical archive has real explicit metadata, never phantom bytes.
    const markers=[];
    for(const a of c.archives)if(groups.get(a.id).size===0){
        const bytes=canonical({version:1,archiveId:a.id,bundleIds:a.bundleIds,kind:'empty-bundle-metadata'});
        const objectId=add(a.id,'metadata','marker:'+a.id,bytes,a.bundleIds);
        markers.push({archiveId:a.id,objectId});
    }
    validateCatalog(canonical(c));
    return {catalog:c,groups,bundlePolicies,assets:assets.sort(sort),runtime:runtime.sort((a,b)=>order(a.path,b.path)),markers,sourceReceiptSha256:sealed.receiptSha256,sourceFingerprint:p.sourceFingerprint,planFingerprint:p.fingerprint};
}

// Pinned receipt is external to the package; it binds catalog, archive pins,
// exact resource routes, and all payloads. No self-referential digest.
export async function verifyPackage(root,expectedReceipt,{signal}={}){
    cancel(signal);check(sha(expectedReceipt),'independent receipt pin required');
    const st=await lstat(root);check(st.isDirectory()&&!st.isSymbolicLink(),'package root');
    const raw=await small(join(root,'ab2-receipt.json'));check(hash(raw)===expectedReceipt,'package receipt pin');
    const r=parseCanonical(raw);
    shape(r,'version,status,buildQualified,sourceReceiptSha256,sourceFingerprint,planFingerprint,catalogSha256,pinsSha256,bundlePolicies,assets,runtime,markers,summary');
    check(r.version===1&&r.status==='archived-content-candidate'&&r.buildQualified===false&&[r.sourceReceiptSha256,r.sourceFingerprint,r.planFingerprint,r.catalogSha256,r.pinsSha256].every(sha),'package identity');
    const cb=await small(join(root,'catalog.json')),pb=await small(join(root,'pins.json'));
    check(hash(cb)===r.catalogSha256&&hash(pb)===r.pinsSha256,'catalog/pins drift');
    const c=validateCatalog(cb),pins=validatePins(pb,c),objects=new Map(),closuresByBundle=closures(c);
    check(Array.isArray(r.bundlePolicies)&&r.bundlePolicies.length===c.bundles.length,'bundle policies count');
    const policies=new Map();
    for(const b of r.bundlePolicies){
        shape(b,'bundleId,scope,channel,activation');
        check(c.bundles.some(x=>x.id===b.bundleId)&&!policies.has(b.bundleId)&&['local','remote'].includes(b.scope)&&/^[a-z][a-z0-9-]{0,39}$/.test(b.channel)&&['boot','on-demand'].includes(b.activation),'bundle policy');
        policies.set(b.bundleId,b);
    }
    check(policies.get('main')?.scope==='local'&&policies.get('main')?.activation==='boot','main runtime policy');
    for(const a of c.archives)check(new Set(a.bundleIds.map(b=>policies.get(b).scope+':'+policies.get(b).channel)).size===1,'mixed archive scope');
    for(const b of c.bundles)if(policies.get(b.id).scope==='local'&&policies.get(b.id).activation==='boot')check([...closuresByBundle.get(b.id)].every(d=>policies.get(d).scope==='local'),'local boot remote dependency');
    const objectKey=(archive,id)=>archive+':'+id;
    let size=0,encoded=0,objectCount=0;
    const expectedNames=['ab2-receipt.json','catalog.json','pins.json',...c.archives.map(a=>a.alias)].sort();
    check(same((await readdir(root)).sort(),expectedNames),'unexpected loose/missing payload');
    for(const a of c.archives){
        const pin=pins.archives.find(p=>p.id===a.id);size+=pin.bytes;check(size<=LIMITS.file,'package total quota');
        const {index}=await verifyArchive(join(root,a.alias),a,pin,c,{signal});
        for(const o of index.objects){const key=objectKey(a.id,o.id);check(!objects.has(key),'duplicate physical object in archive');objects.set(key,{archiveId:a.id,...o});encoded+=o.encodedLength;objectCount++;}
    }
    const used=new Set(),am=new Map(c.assets.map(a=>[a.id,a]));
    check(Array.isArray(r.assets)&&r.assets.length===am.size,'asset route count');
    const assetSeen=new Set();
    for(const a of r.assets){
        shape(a,'id,archiveId,objectId');const asset=am.get(a.id),o=objects.get(objectKey(a.archiveId,a.objectId));
        check(asset&&!assetSeen.has(a.id)&&asset.objectId===a.objectId&&asset.type.startsWith('source:')&&o?.kind==='raw'&&o.archiveId===a.archiveId&&o.owners.some(b=>closuresByBundle.get(asset.bundleId).has(b)),'asset route invalid');
        assetSeen.add(a.id);used.add(objectKey(o.archiveId,o.id));
    }
    check(Array.isArray(r.runtime)&&r.runtime.length<=Object.keys(runtimeKinds).length,'runtime routes');
    const names=new Set(),main=c.bundles.find(b=>b.id==='main');
    for(const t of r.runtime){
        shape(t,'path,archiveId,objectId,bytes,kind');const o=objects.get(objectKey(t.archiveId,t.objectId));
        check(Object.hasOwn(runtimeKinds,t.path)&&!names.has(t.path)&&t.kind===runtimeKinds[t.path]&&o?.kind===t.kind&&o.archiveId===main?.archiveId&&o.archiveId===t.archiveId&&o.owners.includes('main')&&o.encodedLength===t.bytes,'runtime route invalid');
        names.add(t.path);used.add(objectKey(o.archiveId,o.id));
    }
    check(names.has('scene.json'),'runtime scene absent');
    check(Array.isArray(r.markers)&&r.markers.length<=c.archives.length,'metadata routes');
    const markerArchives=new Set();
    for(const t of r.markers){
        shape(t,'archiveId,objectId');const o=objects.get(objectKey(t.archiveId,t.objectId)),a=c.archives.find(x=>x.id===t.archiveId);
        check(a&&o?.kind==='metadata'&&o.archiveId===a.id&&!markerArchives.has(a.id)&&!used.has(objectKey(o.archiveId,o.id))&&same(o.owners,a.bundleIds)&&o.id===hash(canonical({version:1,archiveId:a.id,bundleIds:a.bundleIds,kind:'empty-bundle-metadata'}))&&[...objects.values()].filter(x=>x.archiveId===a.id).length===1,'metadata route invalid');
        markerArchives.add(a.id);used.add(objectKey(o.archiveId,o.id));
    }
    check(used.size===objects.size,'unrouted payload');
    const summary={archives:c.archives.length,objects:objectCount,payloadBytes:encoded,archiveBytes:size,loosePayloadFiles:0,runtimeFiles:r.runtime.length,sourceAssets:r.assets.length};
    check(same(summary,r.summary),'receipt metrics mismatch');return {receipt:r,catalog:c,pins,receiptSha256:expectedReceipt,summary};
}

// Same-parent staging + exclusive publisher lock + validated old-output
// preservation. Destination must be a dedicated AB2 directory, not a player.
export async function stagePackage(output,admission,{signal,beforePublish,afterPromote}={}){
    cancel(signal);check(isAbsolute(output),'absolute output required');output=resolve(output);
    const parent=dirname(output),name=basename(output);
    const pst=await lstat(parent);check(pst.isDirectory()&&!pst.isSymbolicLink()&&resolve(await realpath(parent))===parent,'output parent must be a real directory');
    check(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(name)&&!name.endsWith('.')&&validPath(name.toLowerCase()),'unsafe output name');
    const lock=join(parent,'.'+name+'.ab2-lock');await mkdir(lock);
    let stage,backup,published=false,oldMoved=false,committed=false;
    try{
        const hadOld=!(await missing(output));
        let oldPin;
        if(hadOld){
            const m=await lstat(output);check(m.isDirectory()&&!m.isSymbolicLink(),'existing output not an AB2 package');
            oldPin=hash(await small(join(output,'ab2-receipt.json')));
            const old=await verifyPackage(output,oldPin,{signal});
            check(old.catalog.packageId===admission.catalog.packageId,'existing package identity differs');
        }
        stage=await mkdtemp(join(parent,'.'+name+'.stage-'));const c=admission.catalog,cb=canonical(c),pins=[];
        validateCatalog(cb);
        let total=0,objectCount=0,payloadBytes=0;
        const plannedBytes=c.archives.reduce((n,a)=>n+layout(a,[...admission.groups.get(a.id).values()],c.packingMode==='pack-all'?c:null).bytes,0);
        check(plannedBytes<=LIMITS.file,'package total quota');
        for(const a of c.archives){
            cancel(signal);const os=[...admission.groups.get(a.id).values()].sort(sort);
            const pin=await writeArchive(join(stage,a.alias),a,os,c.packingMode==='pack-all'?c:null,{signal});
            total+=pin.bytes;check(total<=LIMITS.file,'package total quota');pins.push(pin);objectCount+=os.length;payloadBytes+=os.reduce((n,o)=>n+o.bytes.length,0);
        }
        const pb=canonical({version:1,packageId:c.packageId,generation:c.generation,catalogSha256:hash(cb),archives:pins});
        const summary={archives:c.archives.length,objects:objectCount,payloadBytes,archiveBytes:total,loosePayloadFiles:0,runtimeFiles:admission.runtime.length,sourceAssets:admission.assets.length};
        const r={version:1,status:'archived-content-candidate',buildQualified:false,sourceReceiptSha256:admission.sourceReceiptSha256,sourceFingerprint:admission.sourceFingerprint,planFingerprint:admission.planFingerprint,catalogSha256:hash(cb),pinsSha256:hash(pb),bundlePolicies:admission.bundlePolicies,assets:admission.assets,runtime:admission.runtime,markers:admission.markers,summary};
        const rb=canonical(r),rp=hash(rb);
        for(const [n,b] of [['catalog.json',cb],['pins.json',pb],['ab2-receipt.json',rb]]){check(b.length<=LIMITS.index,'metadata quota');await writeFile(join(stage,n),b,{flag:'wx'});}
        await verifyPackage(stage,rp,{signal});await beforePublish?.();cancel(signal);
        if(hadOld){check(hash(await small(join(output,'ab2-receipt.json')))===oldPin,'output changed before promotion');await verifyPackage(output,oldPin,{signal});backup=await mkdtemp(join(parent,'.'+name+'.previous-'));await rename(output,join(backup,'package'));oldMoved=true;}
        else check(await missing(output),'output appeared during staging');
        try{await rename(stage,output);published=true;await afterPromote?.(output);const verified=await verifyPackage(output,rp,{signal});committed=true;return verified;}
        catch(e){if(published){await rename(output,stage);published=false;}if(oldMoved){await rename(join(backup,'package'),output);oldMoved=false;}throw e;}
    }finally{
        if(stage&&!published)await rm(stage,{recursive:true,force:true});
        // If restoration itself fails, intentionally retain the backup.
        if(backup&&(!oldMoved||committed))await rm(backup,{recursive:true,force:true});
        await rm(lock,{recursive:true,force:true});
    }
}
export async function buildArchivedExport(root,receiptPin,request,output,{signal}={}){
    check(sha(receiptPin)&&isAbsolute(root)&&isAbsolute(output),'absolute paths and receipt pin required');
    root=resolve(root);output=resolve(output);const src=resolve(await realpath(root)),dst=join(resolve(await realpath(dirname(output))),basename(output));check(!under(src,dst)&&!under(dst,src),'output overlaps source');
    const sealed=await loadExport(root,receiptPin);cancel(signal);
    const admission=admitExport(sealed,request);
    return stagePackage(output,admission,{signal,beforePublish:async()=>{await loadExport(root,receiptPin);}});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    const controller=new AbortController();for(const ev of ['SIGINT','SIGTERM'])process.on(ev,()=>controller.abort());
    try{
        const [verb,root,pin,request,output]=process.argv.slice(2);let res;
        if(verb==='build'&&process.argv.length===7&&isAbsolute(request))res=await buildArchivedExport(root,pin,parseCanonical(await small(request)),output,{signal:controller.signal});
        else if(verb==='verify'&&process.argv.length===5&&isAbsolute(root))res=await verifyPackage(root,pin,{signal:controller.signal});
        else throw Error('Usage: ab2-package.mjs build <absolute export> <export receipt sha256> <absolute AB1 request> <absolute output> | verify <absolute package> <AB2 receipt sha256>');
        console.log(canonical(res).toString());
    }catch(e){console.error(e.message);process.exitCode=1;}
}
