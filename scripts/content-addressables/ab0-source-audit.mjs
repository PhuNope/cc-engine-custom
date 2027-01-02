// AB0-only read-only inventory; no archive build or runtime substitution.
import {loadExport} from '../managed-game/export-server.mjs';
const boot=new Set(['index.html','config.json']);
const payload=new Set(['scene.json','builtin-meta.json','effects.json','effect-settings.bin','sprite-material.json','sprite-pass.json','sprite.rgba','audio.wavpack']);
const metadata=new Set(['fc3-receipt.json','fc4-plan.json','fc5-installed.json','fc6-context.json','resource-manifest.json','export-receipt.json']);
export function classify(path){
 if(boot.has(path))return 'bootstrap';
 if(payload.has(path))return 'runtime-resource';
 if(/^resources\//.test(path))return 'bundle-source-object';
 if(metadata.has(path)||path.startsWith('types/'))return 'receipt-metadata';
 if(['run-web.cmd','export-server.mjs'].includes(path))return 'host-launcher';
 if(/\.(mjs|js)$/.test(path))return 'executable-runtime';
 if(/\.wasm$/.test(path))return 'runtime-binary';
 return 'unclassified';
}
export async function auditArchive(root,receiptPin){
 const p=await loadExport(root,receiptPin);
 const rows=p.receipt.files.map(r=>({...r,category:classify(r.path)}));
 const categories=Object.fromEntries([...new Set(rows.map(r=>r.category))].sort().map(k=>[k,{files:rows.filter(r=>r.category===k).length,bytes:rows.filter(r=>r.category===k).reduce((n,r)=>n+r.bytes,0)}]));
 return {version:1,scope:'baseline-loose-v2-fixture-not-archive-qualification',receiptSha256:p.receiptSha256,rows,categories,unclassified:rows.filter(r=>r.category==='unclassified').map(r=>r.path),archiveQualified:false};
}
