// AB7: measured packed payload, not the discarded loose FC6 staging inventory.
import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {hash,canonical,check} from './ab2-archive.mjs';
import {packageSnapshot} from './ab3-serve.mjs';
import {encodeArtifact} from '../managed-game/export-server.mjs';
import {localProfile,validatePolicy} from '../feature-clipping/production-package.mjs';
export const WEB_DEFAULT=Object.freeze({persistData:true,maxInstalledBytes:null,maxArchiveBytes:null,maxBootArchiveBytes:null});
const same=(a,b)=>canonical(a).equals(canonical(b));
const sha=x=>typeof x==='string'&&/^[0-9a-f]{64}$/.test(x);
const bytes=x=>Number.isSafeInteger(x)&&x>=0&&x<=1024*1024*1024;
export function validateWeb(web=WEB_DEFAULT){
 check(web&&Object.keys(web).sort().join(',')===Object.keys(WEB_DEFAULT).sort().join(',')&&typeof web.persistData==='boolean'&&Object.keys(WEB_DEFAULT).filter(k=>k!=='persistData').every(k=>web[k]===null||bytes(web[k])),'AB7 Web policy');
 return structuredClone(web);
}
export function sourceQualification(sealed,web){
 const p=sealed.receipt.preset,fc6=p.size?.limits??{},caps={};
 for(const k of ['installedBytes','rawTransferBytes','gzipTransferBytes','brotliTransferBytes'])if(Object.hasOwn(fc6,k)){check(bytes(fc6[k]),'AB7 FC6 total cap');caps[k]=fc6[k];}
 let fc8=null,reason=null;
 try{fc8=validatePolicy(sealed,localProfile(p.id));}catch(e){reason=e.message;}
 return {web:validateWeb(web),fc6TotalCaps:caps,sourceReceiptSha256:sealed.receiptSha256,fc8,fc8BlockedReason:reason,wrProfile:null,wrStatus:'WR runtime-profile qualification separate'};
}
export function enforcePacked(totals,web,caps={}){
 validateWeb(web);check(caps&&typeof caps==='object'&&!Array.isArray(caps)&&Object.entries(caps).every(([k,v])=>['installedBytes','rawTransferBytes','gzipTransferBytes','brotliTransferBytes'].includes(k)&&bytes(v)),'AB7 FC6 cap schema');
 const limits={...caps};for(const [key,v] of [['installedBytes',web.maxInstalledBytes],['archiveBytes',web.maxArchiveBytes],['bootArchiveBytes',web.maxBootArchiveBytes]])if(v!==null)limits[key]=Math.min(limits[key]??v,v);
 const violations=Object.entries(limits).filter(([k,v])=>!bytes(totals[k])||totals[k]>v).map(([metric,limit])=>({metric,actual:totals[metric]??null,limit}));
 check(violations.length===0,'AB7 packed size budget exceeded '+JSON.stringify(violations));return {limits,passed:true,violations:[]};
}
export function bootClosure(catalog,policies){
 const map=new Map(catalog.bundles.map(b=>[b.id,b])),ids=new Set(),archives=new Set();
 function visit(id){if(ids.has(id))return;const b=map.get(id);check(b,'AB7 missing boot dependency');ids.add(id);archives.add(b.archiveId);for(const d of b.dependencies)visit(d);}
 for(const p of policies)if(p.activation==='boot')visit(p.bundleId);
 return [...archives].sort();
}
export async function measurePacked(root,report,source,player=null,saved=null){
 check(source&&source.sourceReceiptSha256===report.sourceReceiptSha256&&source.wrProfile===null&&source.wrStatus==='WR runtime-profile qualification separate','AB7 source witness');
 const web=validateWeb(source.web),path=report.kind==='player'?join(root,'game','content'):join(root,'content'),snap=await packageSnapshot(path,report.archiveReceiptSha256),p=snap.verified;
 const files=player?new Map(player.files):new Map([...snap.files].map(([k,v])=>['content/'+k,v]));
 check((report.kind==='player')===!!player,'AB7 player inventory');
 if(player){
  const cfg=JSON.parse(files.get('config.json'));check((cfg.ab4.persistData??true)===web.persistData,'AB7 config Web policy mismatch');
  check((cfg.bf6?cfg.bf6.archiveAbi:cfg.ab6?.abi)===p.catalog.abi,'AB7 installed feature ABI mismatch');
  if(source.fc8)check(source.fc8.engineSha256===player.receipt.engineSha256&&source.fc8.executableUpdate===false,'AB7 FC8 engine mismatch');
  files.set('ab4-player.json',await readFile(join(root,'game','ab4-player.json')));
 }
 const bootIds=bootClosure(p.catalog,p.receipt.bundlePolicies),bootSet=new Set(bootIds);
 const originalToolchain=saved?.transport?.node!==undefined&&saved?.transport?.zlib!==undefined&&(saved.transport.node!==process.versions.node||saved.transport.zlib!==process.versions.zlib)?saved.transport:null;
 const originalRows=originalToolchain?new Map(saved.rows.map(r=>[r.path,r])):null;
 if(originalRows)check(originalRows.size===saved.rows.length&&originalRows.size===files.size,'AB7 encoded evidence inventory');
 const rows=[];for(const [path,b] of [...files].sort(([a],[b])=>a<b?-1:a>b?1:0)){
  const served=path!=='ab4-player.json',archive=path.endsWith('.data'),gzip=served&&!originalRows?encodeArtifact(b,'gzip'):null,br=served&&!originalRows?encodeArtifact(b,'br'):null;
  const old=originalRows?.get(path);if(originalRows)check(old&&old.sha256===hash(b)&&old.rawBytes===b.length&&[old.gzipTransferBytes,old.brotliTransferBytes].every(n=>bytes(n)&&n<=(served?b.length:0)),'AB7 encoded evidence identity');
  rows.push({path,sha256:hash(b),rawBytes:b.length,category:archive?'shared-mixed':path.startsWith('engine/')?'engine-js':/\.(js|mjs)$/.test(path)?'runtime-js':path.endsWith('.wasm')?'wasm':'metadata',served,rawTransferBytes:served?b.length:0,gzipTransferBytes:old?.gzipTransferBytes??gzip?.bytes.length??0,brotliTransferBytes:old?.brotliTransferBytes??br?.bytes.length??0});
 }
 const sum=k=>rows.reduce((n,r)=>n+r[k],0),totals={installedBytes:sum('rawBytes'),rawTransferBytes:sum('rawTransferBytes'),gzipTransferBytes:sum('gzipTransferBytes'),brotliTransferBytes:sum('brotliTransferBytes'),archiveBytes:p.pins.archives.reduce((n,a)=>n+a.bytes,0),bootArchiveBytes:p.pins.archives.filter(a=>bootSet.has(a.id)).reduce((n,a)=>n+a.bytes,0),archives:p.pins.archives.length,bootArchives:bootIds.length};
 check(totals.archiveBytes===report.summary.archiveBytes,'AB7 packed size differs');
 // Content-only must not be blocked by player-only transfer caps; its explicit
 // Web packed caps still apply. FC6 total caps apply to actual Player output.
 const budget=enforcePacked(totals,web,report.kind==='player'?source.fc6TotalCaps:{});
 return {version:1,status:'measured-packed-payload',source,totals,bootArchiveIds:bootIds,rows,budget,
  transport:{actualServerEncoding:'identity',rawBytesScope:'full served inventory, not measured cold boot',compressedScope:'actual encoded bodies using FC6 encoder, not served by loopback',node:originalToolchain?.node??process.versions.node,zlib:originalToolchain?.zlib??process.versions.zlib},
  memory:{status:'not-measured',jsHeapPeakSampledBytes:null,residentPeakSampledBytes:null,gpuAllocationBytes:null},device:'not-qualified'};
}
// Exact signed/pinned measurement retains its original encoder version.
// Different hosts verify all raw bytes and stored encoded counts bound to
// those hashes; they do not claim fresh compression results.
export function validateMeasurement(saved,recomputed){
 check(saved?.version===1&&saved.status==='measured-packed-payload','AB7 measurement schema');
 check(same(saved,recomputed),'AB7 measured receipt mismatch');return saved;
}
export function comparePacked(a,b){
 check(a.status==='measured-packed-payload'&&b.status==='measured-packed-payload'&&a.source.sourceReceiptSha256===b.source.sourceReceiptSha256&&a.transport.node===b.transport.node&&a.transport.zlib===b.transport.zlib,'AB7 NOT_COMPARABLE: source or encoder differs');
 return Object.fromEntries(Object.keys(a.totals).map(k=>[k,a.totals[k]-b.totals[k]]));
}
