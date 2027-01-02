import {lstat,readFile} from 'node:fs/promises';
import {join,isAbsolute,resolve,relative,dirname,basename,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {realpath} from 'node:fs/promises';
import {loadExport} from '../managed-game/export-server.mjs';
import {admitExport,stagePackage} from './ab2-package.mjs';
import {hash,canonical,check} from './ab2-archive.mjs';
import {validateCatalog,parseCanonical,LIMITS} from './ab0-contract.mjs';
import {inspectNativeTable,NATIVE_PREFIX,NATIVE_CLASSES,DIRECT_CLASSES} from './ab4-native-table.mjs';
async function read(path,max){const st=await lstat(path);check(st.isFile()&&!st.isSymbolicLink()&&st.size<=max,'AB4 native import file');const b=await readFile(path);check(b.length===st.size,'AB4 native file drift');return b;}
// Manifest must be captured from the native importer, independently pinned.
// The manifest declares exact imported class, owning bundle, and dependencies.
// This does not compile project scripts nor turn raw assets into imported ones.
export async function appendNativeImports(admission,root,expectedPin){
 const raw=await read(join(root,'native-imports.json'),LIMITS.index);check(hash(raw)===expectedPin,'AB4 native import manifest pin');const m=parseCanonical(raw);
 check(m.version===1&&Object.keys(m).sort().join(',')==='assets,version'&&Array.isArray(m.assets)&&m.assets.length>0&&m.assets.length<=4096,'AB4 native manifest shape');
 const c=admission.catalog,groups=admission.groups,all=new Map(c.assets.map(x=>[x.uuid,x])),rows=[],bundles=new Map(c.bundles.map(b=>[b.id,b]));
 for(const a of m.assets){
    check(['address,bundleId,bytes,classId,dependencies,labels,sha256,uuid','address,bundleId,bytes,classId,dependencies,format,labels,sha256,uuid'].includes(Object.keys(a).sort().join(','))&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(a.uuid)&&!all.has(a.uuid)&&(a.format?DIRECT_CLASSES['source:imported-'+a.format]===a.classId:NATIVE_CLASSES.has(a.classId))&&bundles.has(a.bundleId),'AB4 invalid native import row');
    check(a.dependencies.every(d=>typeof d==='string')&&Number.isSafeInteger(a.bytes)&&a.bytes>0&&a.bytes<=LIMITS.entry,'AB4 native import bounds');
    const b=await read(join(root,a.uuid+'.json'),a.bytes);check(b.length===a.bytes&&hash(b)===a.sha256,'AB4 native import bytes changed');
    const row={id:a.uuid+':',uuid:a.uuid,subasset:null,type:a.format?'source:imported-'+a.format:NATIVE_PREFIX+a.classId,address:a.address,labels:a.labels,bundleId:a.bundleId,objectId:a.sha256,dependencies:a.dependencies.map(d=>d+':')};
    all.set(row.uuid,row);rows.push({row,b});
 }
 for(const {row,b} of rows)inspectNativeTable(b,row,all);
 // Derive cross-bundle dependency closure mechanically from native references;
 // retain AB1's previously selected dependencies, reject cycles via catalog.
 for(const {row} of rows)for(const id of row.dependencies){
    const dep=all.get(id.slice(0,-1));check(dep,'AB4 absent imported dependency');
    if(dep.bundleId!==row.bundleId){const bundle=bundles.get(row.bundleId);bundle.dependencies=[...new Set([...bundle.dependencies,dep.bundleId])].sort();}
 }
 for(const {row,b} of rows){
    const archiveId=bundles.get(row.bundleId).archiveId,group=groups.get(archiveId);
    // Empty marker no longer represents this archive.
    const marker=admission.markers.find(x=>x.archiveId===archiveId);if(marker){group.delete(marker.objectId);admission.markers=admission.markers.filter(x=>x!==marker);}
    const old=group.get(row.objectId);check(!old||old.kind==='raw'&&old.identity==='native:'+row.type,'AB4 incompatible native object collision');
    if(old)old.owners=[...new Set([...old.owners,row.bundleId])].sort();else group.set(row.objectId,{id:row.objectId,kind:'raw',identity:'native:'+row.type,bytes:b,owners:[row.bundleId]});
    c.assets.push(row);admission.assets.push({id:row.id,archiveId,objectId:row.objectId});
 }
 c.assets.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);admission.assets.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 validateCatalog(canonical(c));admission.planFingerprint=hash(canonical({base:admission.planFingerprint,nativeImports:expectedPin}));return admission;
}

// CLI for an actual independently exported native manifest; AB5 will call
// this transaction from its Build Content worker rather than hand-written UI.
export async function buildNativeArchive(source,sourcePin,request,nativeRoot,nativePin,out,{signal}={}){
    check([source,request,nativeRoot,out].every(isAbsolute)&&/^[a-f0-9]{64}$/.test(sourcePin)&&/^[a-f0-9]{64}$/.test(nativePin),'AB4 absolute paths and pins');
    const dest=join(await realpath(dirname(out)),basename(out));
    for(const root of [source,nativeRoot]){
        const r=await realpath(root),a=relative(r,dest),b=relative(dest,r),outside=x=>x==='..'||x.startsWith('..'+sep)||isAbsolute(x);
        check(outside(a)&&outside(b),'AB4 native archive overlaps input');
    }
    const req=parseCanonical(await read(request,LIMITS.index)),sealed=await loadExport(source,sourcePin),admission=await appendNativeImports(admitExport(sealed,req),nativeRoot,nativePin);
    return stagePackage(out,admission,{signal,beforePublish:async()=>{const fresh=await loadExport(source,sourcePin),nextReq=parseCanonical(await read(request,LIMITS.index));check(canonical(req).equals(canonical(nextReq)),'AB4 request changed before promote');await appendNativeImports(admitExport(fresh,nextReq),nativeRoot,nativePin);}});
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    try{const args=process.argv.slice(2);check(args.length===6,'AB4 native pack <source> <source-pin> <AB1 request> <native import root> <native-manifest-pin> <output>');console.log(JSON.stringify(await buildNativeArchive(...args)));}
    catch(e){console.error(e.message);process.exitCode=1;}
}
