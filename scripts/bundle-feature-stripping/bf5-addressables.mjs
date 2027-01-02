// Trusted application bridge between an independently pinned BF4 installed
// registry and verified AB2 content. Archive bytes can never add executable routes.
import {canonical,parseCanonical} from '../content-addressables/ab0-wire.mjs';
const check=(ok,msg)=>{if(!ok)throw Error('BF5 '+msg)};
const sorted=x=>[...new Set(x)].sort(),same=(a,b)=>canonical(a)===canonical(b),hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x),enc=new TextEncoder();
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
const safeClass=x=>typeof x==='string'&&/^[A-Za-z0-9_.:@/-]{1,128}$/.test(x);
export function nativeClasses(table){
 check(Array.isArray(table)&&table.length>0&&table.length<=100000,'bounded native table');
 const classes=new Set();let visits=0;
 function walk(v,d){check(d<=64&&++visits<=1000000,'native class scan quota');if(v===null||typeof v!=='object')return;
  for(const k of ['__type__','__expectedType__'])if(Object.hasOwn(v,k)){check(safeClass(v[k]),'invalid class identity');classes.add(v[k]);}
  for(const [k,x] of Object.entries(v)){check(!['__proto__','constructor','prototype'].includes(k),'unsafe native key');walk(x,d+1);}
 }walk(table,0);return sorted(classes);
}
export function checkRoutes(manifest,description,assetClasses){
 const routes=new Map(manifest.bundles.map(x=>[x.id,x])),owners=new Map(manifest.featureOwners.map(x=>[x.id,x.chunkId])),classes=new Map(manifest.classRequirements.map(x=>[x.id,x])),catalog=description.catalog;
 check(routes.size===manifest.bundles.length&&classes.size===manifest.classRequirements.length&&owners.size===manifest.featureOwners.length,'duplicate installed route');
 const rows=catalog.bundles.map(b=>{
  const route=routes.get(b.id);check(route,'catalog bundle absent from installed Engine: '+b.id);
  const assets=assetClasses.filter(a=>a.bundleId===b.id),requiredClasses=sorted(assets.flatMap(a=>a.classes));
  for(const name of requiredClasses){const c=classes.get(name);check(c&&route.chunks.includes(owners.get(c.feature)),'unqualified class '+name+' in '+b.id);}
  return {id:b.id,dependencies:[...b.dependencies],requiredFeatures:[...route.requiredFeatures],requiredClasses,chunks:[...route.chunks]};
 });
 return rows;
}
export function bindingBody(manifest,description,assetClasses){
 check(hex(manifest.admissionSha256)&&hex(manifest.compiledAbiSha256)&&hex(description.receiptSha256)&&hex(description.catalog.abi),'exact independent identities required');
 const assets=[...assetClasses].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 const native=description.catalog.assets.filter(a=>a.type.startsWith('source:native-')||a.type.startsWith('source:imported-'));
 check(assets.length===native.length&&new Set(assets.map(a=>a.id)).size===assets.length,'native asset inventory');
 for(const a of assets){const row=native.find(x=>x.id===a.id);check(row&&a.bundleId===row.bundleId&&a.objectId===row.objectId&&Array.isArray(a.classes)&&a.classes.length>0&&same(a.classes,sorted(a.classes))&&a.classes.every(safeClass),'native asset route mismatch');}
 return {version:1,status:'installed-addressables-feature-binding',target:'web-webgl2',runtimeQualified:false,playerBuildQualified:false,nativeQualified:false,admissionSha256:manifest.admissionSha256,compiledAbiSha256:manifest.compiledAbiSha256,archiveReceiptSha256:description.receiptSha256,archiveAbi:description.catalog.abi,packageId:description.catalog.packageId,generation:description.catalog.generation,bundles:checkRoutes(manifest,description,assets),assets};
}
function bump(map,keys,n){for(const k of keys){const v=(map.get(k)??0)+n;check(v>=0,'feature reference underflow');if(v)map.set(k,v);else map.delete(k);}}
const counts=m=>Object.fromEntries([...m].sort(([a],[b])=>a<b?-1:a>b?1:0));
export class AddressableFeatureAdmission{
 #registry;#binding;#pin;#description;#cc;#assets;#bundles;#features=new Map();#chunks=new Map();#pending=0;#attached=false;
 static async Open({registry,provider,cc,bindingBytes,expectedBindingSha256}){
  check(hex(expectedBindingSha256)&&bindingBytes instanceof Uint8Array&&bindingBytes.byteLength<=4*1024*1024,'trusted binding bytes/pin required');
  check(await hash(bindingBytes)===expectedBindingSha256,'binding SHA-256 mismatch');
  const binding=parseCanonical(bindingBytes),description=provider.Describe();
  check(registry.IsBootNamespace(cc),'exact boot namespace required');
  const rebuilt=bindingBody(registry.Describe(),description,binding.assets??[]);check(same(binding,rebuilt),'binding ABI/receipt/generation/routes mismatch');
  return new AddressableFeatureAdmission(PRIVATE,{registry,binding,description,cc,pin:expectedBindingSha256});
 }
 constructor(token,{registry,binding,description,cc,pin}){check(token===PRIVATE,'use pinned Open');this.#registry=registry;this.#binding=binding;this.#pin=pin;this.#description=description;this.#cc=cc;this.#assets=new Map(binding.assets.map(x=>[x.id,x]));this.#bundles=new Map(binding.bundles.map(x=>[x.id,x]));}
 Attach(description,cc){check(!this.#attached&&cc===this.#cc&&same(description.catalog,this.#description.catalog)&&description.receiptSha256===this.#description.receiptSha256,'binding already mounted or package/Engine identity differs');this.#attached=true;}
 ValidateTable(row,table){const pinned=this.#assets.get(row.id);check(pinned&&row.bundleId===pinned.bundleId&&row.objectId===pinned.objectId&&same(nativeClasses(table),pinned.classes),'native class witness differs '+row.id);
  if(pinned.classes.includes('cc.Graphics'))check(this.#cc.builtinResMgr?.get('ui-sprite-material')?.passes?.length,'verified UI sprite material required before native Graphics');
 }
 #intents(ids){check(this.#attached,'binding not mounted');const unique=sorted(ids),set=new Set(unique);return unique.map(id=>{const b=this.#bundles.get(id);check(b&&b.dependencies.every(x=>set.has(x)),'incomplete/unknown bundle dependency closure');return {bundleId:id,compiledAbiSha256:this.#binding.compiledAbiSha256,requiredFeatures:b.requiredFeatures,requiredClasses:b.requiredClasses};});}
 Validate(ids){for(const intent of this.#intents(ids))this.#registry.ValidateBundleIntent(intent);}
 async Acquire(ids,options={}){
  const intents=this.#intents(ids);this.#pending++;
  try{const handles=await this.#registry.AdmitBundles(intents,{signal:options.signal,timeout:options.featureTimeoutMs});check(!options.signal?.aborted,'cancelled');
   const features=sorted(handles.flatMap(x=>x.features)),chunks=sorted(handles.flatMap(x=>x.chunks));bump(this.#features,features,1);bump(this.#chunks,chunks,1);let live=true;
   return Object.freeze({Value:Object.freeze({features:Object.freeze(features),chunks:Object.freeze(chunks)}),get IsReleased(){return !live;},Release:()=>{if(!live)return;live=false;bump(this.#features,features,-1);bump(this.#chunks,chunks,-1);}});
  }finally{this.#pending--;}
 }
 Stats(){const registry=this.#registry.Stats();return {bindingSha256:this.#pin,features:counts(this.#features),chunks:counts(this.#chunks),pending:this.#pending,resident:{readyFeatures:registry.readyFeatures,readyChunks:registry.readyChunks,verifiedFiles:registry.verifiedFiles,imports:registry.imports},jsModulesUnloadable:false};}
}
const PRIVATE=Symbol('verified BF5 binding');
