// Reproduce AB2 from a previously verified FC6/FC8 fixture. This adapter
// uses retained rows only, explicitly not a full saved project capture.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,join,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadExport} from '../managed-game/export-server.mjs';
import {hash,canonical,check,verifyArchive} from './ab2-archive.mjs';
import {buildArchivedExport} from './ab2-package.mjs';
import assert from 'node:assert/strict';

export function fixtureRequest(sealed,packingMode){
    const rows=JSON.parse(sealed.files.get('fc4-plan.json')).rows.filter(r=>r.decision==='keep');
    const bundles=[...new Set(['main',...rows.map(r=>r.bundle)])].sort();
    // Existing FC6 fixture only has main. Two explicitly empty bundle
    // candidates prove empty-archive marker behavior, not real content in them.
    if(bundles.length===1)bundles.push('optional-ui','optional-level');
    bundles.sort();
    const assets=rows.map(r=>{
        const text=r.path.endsWith('.txt'),kind=text?'text':r.path.endsWith('.scene')?'scene':'raw';
        return {uuid:r.uuid,url:'db://'+r.path,kind,bundle:r.bundle,bytes:r.bytes,sourceSha256:r.sha256,importKey:hash(canonical(text?['raw-source-v1','text','txt']:['fixture-isolated-source',r.uuid]))};
    }).sort((a,b)=>a.uuid.localeCompare(b.uuid));
    const edges=rows.flatMap(r=>r.dependencies.map(to=>({from:r.uuid,to}))).sort((a,b)=>(a.from+':'+a.to).localeCompare(b.from+':'+b.to));
    const byId=new Map(rows.map(r=>[r.uuid,r]));
    const inventory={bundles:bundles.map(id=>({id,dependencies:[...new Set(rows.filter(r=>r.bundle===id).flatMap(r=>r.dependencies.map(d=>byId.get(d)?.bundle)).filter(x=>x&&x!==id))].sort()})),assets,edges,issues:[],excludedScripts:0};
    const profile={id:'demo',packageId:'ab2-fixture',generation:1,mode:sealed.receipt.preset.mode.toLowerCase(),packingMode,packAllName:'game',selectedBundles:[],archiveGroups:packingMode==='custom'?[{id:'frontend',bundleIds:bundles.includes('optional-ui')?['main','optional-ui']:bundles.slice(0,2)}]:[],policies:[]};
    return {version:1,config:{version:1,entries:[],collectors:[],profiles:[profile],selected:'demo'},profileId:'demo',inventory,sourceFingerprint:hash(canonical(inventory))};
}
export async function demo(root,pin,out){
    const sealed=await loadExport(root,pin);await mkdir(out,{recursive:true});
    const results=[];
    for(const mode of ['per-bundle','pack-all','custom']){
        const req=fixtureRequest(sealed,mode);await writeFile(join(out,mode+'-request.json'),canonical(req));
        const dir=join(out,mode),first=await buildArchivedExport(root,pin,req,dir);
        const second=await buildArchivedExport(root,pin,req,dir);assert.equal(first.receiptSha256,second.receiptSha256);assert.deepEqual(first.pins,second.pins);
        for(const t of first.receipt.runtime){
            const route=first.catalog.archives.find(a=>a.id===t.archiveId),ap=first.pins.archives.find(p=>p.id===route.id);
            const obj=await verifyArchive(join(dir,route.alias),route,ap,first.catalog,{objectId:t.objectId});
            assert.deepEqual(obj.object,sealed.files.get(t.path));
        }
        for(const t of first.receipt.assets){
            const row=req.inventory.assets.find(a=>a.uuid+':'===t.id),route=first.catalog.archives.find(a=>a.id===t.archiveId),ap=first.pins.archives.find(p=>p.id===route.id);
            const obj=await verifyArchive(join(dir,route.alias),route,ap,first.catalog,{objectId:t.objectId});
            assert.deepEqual(obj.object,sealed.files.get('resources/shared/'+row.sourceSha256+'.bin'));
        }
        results.push({mode,summary:first.summary,pin:first.receiptSha256,archives:first.pins.archives,emptyArchives:first.receipt.markers.length});
    }
    const report={version:1,sourceReceiptSha256:pin,scope:'actual-sealed-export-content-readback-not-player',allRuntimeBytesEqual:true,retainedSourceBytesEqual:true,deterministicRepeat:true,results};
    await writeFile(join(out,'report.json'),canonical(report));console.log(JSON.stringify(report));return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
    try{const [root,pin,out]=process.argv.slice(2);check(process.argv.length===5&&isAbsolute(root)&&isAbsolute(out),'usage: ab2-demo.mjs <absolute export> <receipt pin> <absolute output>');await demo(root,pin,out);}catch(e){console.error(e);process.exitCode=1;}
}
