import {readFile,writeFile,lstat,mkdtemp,mkdir,rename,rm,realpath} from 'node:fs/promises';
import {join,dirname,basename,isAbsolute,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {verifySaved} from './bf4-qualify-cli.mjs';
import {packageSnapshot} from '../content-addressables/ab3-serve.mjs';
import {hash,canonical} from '../content-addressables/ab2-archive.mjs';
import {parseHeader,validateIndex} from '../content-addressables/ab0-contract.mjs';
import {inspectNativeTable,nativeClass} from '../content-addressables/ab4-native-table.mjs';
import {nativeClasses,bindingBody} from './bf5-addressables.mjs';
const here=dirname(fileURLToPath(import.meta.url)),check=(x,m)=>{if(!x)throw Error('BF5 '+m)};
const pin=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export async function createBinding(bf4,bf4Pin,archive,archivePin){
 check([bf4,archive].every(isAbsolute)&&[bf4Pin,archivePin].every(pin),'absolute inputs and independent SHA pins');
 const receipt=await verifySaved(bf4,bf4Pin),manifest=JSON.parse(await readFile(join(bf4,'bf4-admission.json')));
 manifest.admissionSha256=receipt.admissionSha256;
 const snap=await packageSnapshot(archive,archivePin),d=snap.verified,byUuid=new Map(d.catalog.assets.filter(a=>a.subasset===null).map(a=>[a.uuid,a])),assets=[];
 const indexed=new Map();
 for(const a of d.catalog.archives){const bytes=snap.files.get(a.alias),h=parseHeader(bytes.subarray(0,64),bytes.length),idx=validateIndex(bytes.subarray(64,64+h.indexLength),h);indexed.set(a.id,{bytes,objects:new Map(idx.objects.map(o=>[o.id,o]))});}
 let total=0;
 for(const a of d.catalog.assets){if(!nativeClass(a)){check(!a.type.startsWith('source:native-')&&!a.type.startsWith('source:imported-'),'unknown native importer');continue;}
  const r=d.receipt.assets.find(x=>x.id===a.id),i=indexed.get(r.archiveId),o=i?.objects.get(r.objectId);check(o,'native object absent');const object=i.bytes.subarray(o.offset,o.offset+o.encodedLength);check(hash(object)===r.objectId,'native object bytes differ');total+=object.length;check(total<=128*1024*1024,'native inspection byte quota');
  const inspected=inspectNativeTable(object,a,byUuid);assets.push({id:a.id,bundleId:a.bundleId,objectId:a.objectId,classes:nativeClasses(inspected.table)});
 }
 const binding=bindingBody(manifest,d,assets),raw=canonical(binding);check(raw.length<=4*1024*1024,'binding quota');return {binding,raw,pin:hash(raw),bf4Receipt:receipt};
}
export async function sealBinding(bf4,bf4Pin,archive,archivePin,out){
 check(isAbsolute(out),'absolute output');const requested=dirname(out),st=await lstat(requested);check(st.isDirectory()&&!st.isSymbolicLink(),'plain output parent');out=join(await realpath(requested),basename(out));
 const absent=async()=>!(await lstat(out).catch(e=>{if(e.code==='ENOENT')return null;throw e;}));check(await absent(),'fresh output directory');
 const a=await createBinding(bf4,bf4Pin,archive,archivePin),stage=await mkdtemp(join(dirname(out),'.bf5-stage-'));let promoted=false;
 try{
  const files=new Map([['bf5-binding.json',a.raw],['bf5-addressables.mjs',await readFile(join(here,'bf5-addressables.mjs'))]]);
  for(const n of ['ab0-wire.mjs','ab3-cache.mjs','ab3-metadata.mjs','ab3-provider.mjs','ab4-native-table.mjs','ab4-resource-package.mjs','ab4-resource-package.d.mts'])files.set('content-addressables/'+n,await readFile(join(here,'../content-addressables',n)));
  files.set('bundle-feature-stripping/bf5-addressables.mjs',files.get('bf5-addressables.mjs'));files.delete('bf5-addressables.mjs');files.set('bundle-feature-stripping/bf5-addressables.d.mts',await readFile(join(here,'bf5-addressables.d.mts')));
  for(const [p,b] of files){await mkdir(dirname(join(stage,p)),{recursive:true});await writeFile(join(stage,p),b,{flag:'wx'});}
  const body={version:1,status:'installed-addressables-feature-binding-sealed',target:'web-webgl2',runtimeQualified:false,playerBuildQualified:false,nativeQualified:false,bindingSha256:a.pin,bf4ReceiptFingerprint:bf4Pin,archiveReceiptSha256:archivePin,compiledAbiSha256:a.binding.compiledAbiSha256,bundles:a.binding.bundles.length,assets:a.binding.assets.length,files:[...files].map(([path,b])=>({path,bytes:b.length,sha256:hash(b)})).sort((a,b)=>a.path<b.path?-1:1)};
  const report={...body,fingerprint:hash(canonical(body))};await writeFile(join(stage,'bf5-receipt.json'),canonical(report),{flag:'wx'});
  const fresh=await createBinding(bf4,bf4Pin,archive,archivePin);check(fresh.pin===a.pin,'input changed before publish');
  for(const f of report.files){const bytes=await readFile(join(stage,f.path));check(bytes.length===f.bytes&&hash(bytes)===f.sha256,'output pin');}
  check(await absent(),'output collision');await rename(stage,out);promoted=true;return report;
 }finally{if(!promoted)await rm(stage,{recursive:true,force:true});}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const [op,...args]=process.argv.slice(2);check(op==='--seal'&&args.length===5,'--seal <BF4> <pin> <AB2> <pin> <new output>');process.stdout.write(canonical(await sealBinding(...args)).toString()+'\n');}catch(e){console.error(e.stack);process.exitCode=1;}}
