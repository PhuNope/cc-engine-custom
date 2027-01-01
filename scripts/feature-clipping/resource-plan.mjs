// FC4 physical raw resource admission: same captured FC1 bytes and exact FC2
// cache key, selected scene, explicit extra packs, typed edges and preserves.
// No source edits, no native execution and no speculative glyph/variant cuts.
import {hash,digest} from './physical-selection.mjs';
import model from './project-feature-plan.cjs';
const {legacyUuid,strictJson}=model;
const check=(ok,msg)=>{if(!ok)throw Error('FC4: '+msg);};
const order=(a,b)=>a<b?-1:a>b?1:0;
const sha=/^[a-f0-9]{64}$/;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const slug=/^[a-z][a-z0-9-]{0,39}$/;
const pathOk=p=>typeof p==='string'&&p.startsWith('assets/')&&p.length<=512&&!/[:\\\u0000-\u001f]/.test(p)&&p.split('/').every(s=>s&&s!=='.'&&s!=='..');
const resource=p=>pathOk(p)&&!(/\.(?:meta|tmp|[cm]?[jt]sx?)$/i.test(p));
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sorted=xs=>[...new Set(xs)].sort(order);
const shader=/\.(effect|chunk|mtl|shadergraph|renderer)$/i,font=/\.(fnt|ttf|otf|woff2?)$/i;
const textual=/\.(scene|fire|prefab|asset|mtl|renderer|shadergraph|animclip|advancedmesh|uitheme|uilocale|tilemap|tileset|particle|vfx|gltf|anim|json)$/i;
export function nativeArtifact(path,bytes){
 const head=Buffer.from(bytes).subarray(0,8).toString('hex');
 return /\.(dll|exe|so(?:\.\d+)*|dylib|node|wasm|a|lib|obj|o|apk|aar|ipa|framework|jar|dex)$/i.test(path)
  ||/^(0061736d|7f454c46|4d5a|feedface|feedfacf|cefaedfe|cffaedfe|cafebabe|bebafeca|213c617263683e0a)/.test(head);
}
export function planResources(snapshot,report,advisory,request,ts){
 check(advisory.profile.target==='web-webgl2'&&advisory.profile.architecture==='browser'&&advisory.plan&&!advisory.conflict&&advisory.discovery.openFindings===0&&report.closure.status==='captured-closure-checked','only exact checked WebGL2 profile');
 check(report.fingerprint===advisory.discovery.fingerprint,'FC1/FC2 discovery mismatch');
 check(exact(request,['profile','scene','assets','packs','edges'])&&pathOk(request.scene)&&/\.(scene|fire)$/i.test(request.scene),'invalid request');
 const bytes=new Map(snapshot.files.map(f=>[f.path,Buffer.from(f.bytes)]));
 const captures=new Map(report.files.filter(f=>resource(f.path)).map(f=>[f.path,f]));
 const identity=bytes.has('settings/asset-identities.json')?strictJson(bytes.get('settings/asset-identities.json').toString('utf8'),ts):null;
 const ids=new Map((identity?.rows??[]).filter(r=>!r.is_dir).map(r=>[r.url.slice(5),r.uuid]));
 check(Array.isArray(request.assets)&&request.assets.length===captures.size&&captures.size<=4096&&Array.isArray(request.packs)&&request.packs.length<=65&&Array.isArray(request.edges)&&request.edges.length<=24000,'inventory quota/mismatch');
 const assets=new Map(),byUuid=new Map(),packs=new Set(request.packs);
 check(packs.size===request.packs.length&&request.packs.every(s=>slug.test(s)&&s!=='editor-only'),'invalid selected packs');
 const bundleDoc=bytes.has('settings/asset-bundles.json')?strictJson(bytes.get('settings/asset-bundles.json').toString('utf8'),ts):{main_dependencies:[],bundles:[]};
 const bundleRoots=new Map(),deps=new Map([['main',bundleDoc.main_dependencies]]);
 for(const b of bundleDoc.bundles){
  const root=report.references.find(r=>r.source==='settings/asset-bundles.json'&&r.location==='bundle:'+b.id)?.target;
  check(root&&report.directories.includes(root)&&!bundleRoots.has(b.id),'bundle root not captured');
  check(![...bundleRoots.values()].some(p=>root===p||root.startsWith(p+'/')||p.startsWith(root+'/')),'overlapping bundle roots');
  bundleRoots.set(b.id,root);deps.set(b.id,b.dependencies);
 }
 for(const id of packs)check(deps.has(id)&&deps.get(id).every(x=>packs.has(x)),'selected pack dependency missing');

 for(const a of request.assets){
  check(exact(a,['path','uuid','bundle','bytes'])&&resource(a.path)&&uuid.test(a.uuid)&&slug.test(a.bundle)&&a.bundle!=='editor-only'&&!assets.has(a.path)&&!byUuid.has(a.uuid),'invalid or duplicate supplied asset');
  const expectedBundle=[...bundleRoots].find(([,p])=>a.path.startsWith(p+'/'))?.[0]??'main';
  check(a.bundle===expectedBundle,'bundle assignment differs from captured settings '+a.path);
  const source=captures.get(a.path);
  check(source&&source.bytes===a.bytes&&sha.test(source.sha256)&&a.uuid===(identity?ids.get(a.path):legacyUuid('db://'+a.path))&&hash(bytes.get(a.path))===source.sha256,'asset identity/bytes drift '+a.path);
  assets.set(a.path,{...a,sha256:source.sha256});byUuid.set(a.uuid,a.path);
 }
 check(assets.has(request.scene),'selected scene missing');
 const adj=new Map();
 function edge(from,to,kind){if(!bytes.has(from)||!bytes.has(to))return;const list=adj.get(from)??[];if(!list.some(r=>r.to===to&&r.kind===kind))list.push({to,kind});adj.set(from,list);}
 for(const e of report.closure.edges)edge(e.source,e.target,e.kind);
 for(const e of request.edges){check(exact(e,['from','to'])&&assets.has(e.from)&&assets.has(e.to),'invalid captured Editor edge');edge(e.from,e.to,'editor-typed-reference');}
 // Catch UUIDs/URLs held in plain serialized fields (layout, animation,
 // material, localization and maps of asset IDs). This adds conservative
 // edges, never removes the typed FC1/Editor edges. JSON bounded upstream.
 function references(from,root){
  const stack=[root];let visited=0;while(stack.length){
   check(++visited<=200000,'serialized resource scan quota');
   const value=stack.pop();
   if(typeof value==='string'){
    const target=byUuid.get(value)??(value.startsWith('db://')?value.slice(5):value);
    if(assets.has(target))edge(from,target,'exact-serialized-reference');
   }else if(Array.isArray(value))for(const v of value)stack.push(v);
   else if(value&&typeof value==='object')for(const [k,v] of Object.entries(value)){stack.push(k,v);}
  }
 }
 for(const [p,b] of bytes)if((assets.has(p)&&textual.test(p))||p==='settings/project.json'||p==='settings/audio-mixer.json'||p==='settings/runtime-systems.json'){
  // The selected preset alone controls scene admission. Strip other saved
  // entry-scene selectors before scanning project settings.
  const data=strictJson(b.toString('utf8'),ts);
  if(p==='settings/project.json'){delete data.export_presets;delete data.game_start_scene;}
  references(p,data);
 }
 const reached=new Map(),queue=[];
 function root(path,kind,via=null){if(!bytes.has(path)||reached.has(path))return;reached.set(path,{kind,via,root:via===null?path:reached.get(via).root});queue.push(path);}
 root(request.scene,'selected-scene');
 for(const r of report.closure.roots)if(!['saved-scene','all-saved-scenes','declared-bundle'].includes(r.kind))root(r.file,r.kind);
 for(const p of ['settings/project.json','settings/audio-mixer.json','settings/runtime-systems.json'])root(p,'runtime-settings');
 // Do not accidentally follow unselected presets or declared bundle roots.
 if(adj.has('settings/project.json'))adj.set('settings/project.json',adj.get('settings/project.json').filter(e=>!report.references.some(r=>r.source==='settings/project.json'&&r.target===e.to&&/^(game_start_scene|export_presets:)/.test(r.location))||e.kind==='exact-serialized-reference'));
 for(const a of assets.values())if(packs.has(a.bundle))root(a.path,'explicit-pack');
 for(const w of report.witnesses)if(advisory.inputs.preserve.includes(w.feature)&&assets.has(w.source))root(w.source,'preserved-feature');
 // A reviewed opaque/dynamic source is permission to keep feature roots,
 // never permission to guess which resource it might load. Keep all assets.
 const conservative=report.issues.some(i=>i.reviewed&&!i.resolved)||advisory.inputs.preserve.includes('gameplay-update');
 if(conservative)for(const p of assets.keys())root(p,'reviewed-dynamic-preserve');
 for(let i=0;i<queue.length;i++){const p=queue[i];for(const e of (adj.get(p)??[]).sort((a,b)=>order(a.to,b.to)||order(a.kind,b.kind)))root(e.to,e.kind,p);}
 const fontPages=new Set(report.closure.edges.filter(e=>e.kind==='font-page').map(e=>e.target));
 const rows=[...assets.values()].sort((a,b)=>order(a.path,b.path)).map(a=>{
  const reason=reached.get(a.path),kind=shader.test(a.path)?'shader':font.test(a.path)?'font':fontPages.has(a.path)?'font-page':'asset';
  if(reason)check(!nativeArtifact(a.path,bytes.get(a.path)),'native/JSB/WASM asset unavailable in WebGL2: '+a.path);
  const dependencies=reason?sorted((adj.get(a.path)??[]).filter(e=>assets.has(e.to)).map(e=>assets.get(e.to).uuid)):[];
  return {...a,kind,decision:reason?'keep':'prune',reason:reason??{kind:'unreachable',via:null,root:null},artifact:reason?'resources/shared/'+a.sha256+'.bin':null,dependencies};
 });
 const kept=rows.filter(a=>a.decision==='keep'),objects=new Map(kept.map(a=>[a.sha256,a.bytes]));
 const sum=xs=>xs.reduce((n,x)=>n+x.bytes,0),sourceBytes=sum(rows),retainedBytes=sum(kept),physicalBytes=[...objects.values()].reduce((a,b)=>a+b,0);
 check(kept.length<=4096&&kept.every(a=>a.bytes<=16*1024*1024)&&physicalBytes<=128*1024*1024,'physical resource budget');
 const summary={sourceBytes,retainedBytes,physicalBytes,prunedBytes:sourceBytes-retainedBytes,deduplicatedBytes:retainedBytes-physicalBytes,sourceCount:rows.length,retainedCount:kept.length,objectCount:objects.size};
 const body={version:1,status:'physical-resource-plan',target:'web-webgl2',profileId:advisory.profile.id,cacheKey:advisory.cacheKey,discoveryFingerprint:report.fingerprint,scene:request.scene,packs:sorted(packs),conservative,rows,summary,policies:{shaderVariants:'retain-all-within-reached-source',fontGlyphs:'retain-all-within-reached-font',native:'unqualified-no-native-artifacts',remote:'data-only-preserve-declared-roots'}};
 return {...body,fingerprint:digest(body)};
}
