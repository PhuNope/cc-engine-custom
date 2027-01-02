// Build-time installed manifest from an exact BF3 compiler package. No code is evaluated.
import {readFile,writeFile} from 'node:fs/promises';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {canonical,digest} from './bf1-discovery.mjs';
import {verifyBF3} from './bf3-compiled-build.mjs';
import {inspectModules,localModule,closure,exportedNames} from './bf3-compiled-graph.mjs';
const require=createRequire(import.meta.url),hash=b=>createHash('sha256').update(b).digest('hex'),sort=x=>[...new Set(x)].sort(),check=(v,m)=>{if(!v)throw Error('BF4 '+m)};
const eq=(a,b)=>canonical(a)===canonical(b);
export const CLASS_FEATURES=Object.freeze({
 'cc.Scene':{feature:'base',export:'Scene',kind:'node'},'cc.Node':{feature:'base',export:'Node',kind:'node'},'cc.SceneAsset':{feature:'base',export:'SceneAsset',kind:'asset'},'cc.Component':{feature:'base',export:'Component',kind:'component'},
 ...Object.fromEntries(['Asset','Prefab','JsonAsset','TextAsset','ManagedScriptableAsset','Material','Texture2D'].map(n=>['cc.'+n,{feature:'base',export:n,kind:'asset'}])),
 'cc.SpriteFrame':{feature:'2d',export:'SpriteFrame',kind:'asset'},
 'cc.Camera':{feature:'3d',export:'Camera',kind:'component'},'cc.Sprite':{feature:'2d',export:'Sprite',kind:'component'},'cc.Label':{feature:'2d',export:'Label',kind:'component'},
 'cc.UITransform':{feature:'2d',export:'UITransform',kind:'component'},'cc.Canvas':{feature:'ui',export:'Canvas',kind:'component'},'cc.Button':{feature:'ui',export:'Button',kind:'component'},
 'cc.Graphics':{feature:'graphics',export:'Graphics',kind:'component'},'cc.AudioSource':{feature:'audio',export:'AudioSource',kind:'component'},'cc.AudioClip':{feature:'audio',export:'AudioClip',kind:'asset'},
 'cc.Animation':{feature:'animation',export:'Animation',kind:'component'},'cc.AnimationClip':{feature:'animation',export:'AnimationClip',kind:'asset'},
 'cc.SkeletalAnimation':{feature:'skeletal-animation',export:'SkeletalAnimation',kind:'component'},'cc.VideoPlayer':{feature:'video',export:'VideoPlayer',kind:'component'},'cc.WebView':{feature:'webview',export:'WebView',kind:'component'},
 'cc.Mask':{feature:'mask',export:'Mask',kind:'component'},'cc.RichText':{feature:'rich-text',export:'RichText',kind:'component'},
 ...Object.fromEntries(['SceneGlobals','AmbientInfo','ShadowsInfo','SkyboxInfo','FogInfo','OctreeInfo','SkinInfo','LightProbeInfo','PostSettingsInfo','Vec2','Vec3','Vec4','Quat','Color','Rect','Size','Mat3','Mat4'].map(n=>['cc.'+n,{feature:'base',export:n,kind:'data'}]))
});
const adapters=new Set(['base','2d','3d','ui','custom-pipeline','gfx-webgl2','audio','graphics','tween','animation','skeletal-animation','video','webview','mask','rich-text','sorting-2d']);
function dagOrder(nodes,adj){const seen=new Set(),visiting=new Set(),out=[];function visit(n){check(!visiting.has(n),'cyclic verified Blob ESM graph');if(seen.has(n))return;check(nodes.has(n),'unknown module '+n);visiting.add(n);for(const d of sort(adj(n)))visit(d);visiting.delete(n);seen.add(n);out.push(n);}for(const n of sort(nodes.keys()))visit(n);return out;}
function literalSpans(ts,path,bytes,files){
 const text=bytes.toString('utf8'),sf=ts.createSourceFile(path,text,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),out=[];
 check(!sf.parseDiagnostics.length,'invalid compiler JS');
 function add(n,kind){check(n&&ts.isStringLiteralLike(n),'unsealed computed import '+path);out.push({start:n.getStart(sf),end:n.end,raw:n.getText(sf),target:localModule(path,n.text,files),kind});}
 function visit(n){if(ts.isImportDeclaration(n))add(n.moduleSpecifier,'static');else if(ts.isExportDeclaration(n)&&n.moduleSpecifier)add(n.moduleSpecifier,'static');else if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword)add(n.arguments[0],'dynamic');ts.forEachChild(n,visit);}
 visit(sf);out.sort((a,b)=>a.start-b.start);let last=0;for(const p of out){check(p.start>=last&&p.end>p.start&&text.slice(p.start,p.end)===p.raw,'overlapping literal rewrite');last=p.end;}return out;
}
export async function createAdmission(root,expected,typescript){
 check(isAbsolute(root)&&isAbsolute(typescript)&&/^[a-f0-9]{64}$/.test(expected),'trusted BF3 output, manifest pin and TS required');
 const bf3=await verifyBF3(root,expected),ts=require(typescript);check(ts.version==='5.8.3','pinned TS required');
 const bytes=new Map();for(const f of bf3.executableFiles){const b=await readFile(join(root,f.path));check(hash(b)===f.sha256&&b.length===f.bytes,'BF3 executable drift');bytes.set(f.path,b);}
 const graph=inspectModules(ts,bytes),fileOrder=dagOrder(graph,p=>[...graph.get(p).static,...graph.get(p).dynamic]);
 const files=bf3.executableFiles.map(f=>{
  const row=graph.get(f.path);check(eq(row.static,f.static)&&eq(row.dynamic,f.dynamic),'BF3 graph drift '+f.path);
  const spans=literalSpans(ts,f.path,bytes.get(f.path),bytes);check(eq(sort(spans.filter(x=>x.kind==='static').map(x=>x.target)),row.static)&&eq(sort(spans.filter(x=>x.kind==='dynamic').map(x=>x.target)),row.dynamic),'literal graph mismatch');
  return {path:f.path,bytes:f.bytes,sha256:f.sha256,static:row.static,dynamic:row.dynamic,spans,utf16Length:bytes.get(f.path).toString('utf8').length};
 });
 const chunks=bf3.chunks.map(c=>{check(eq(exportedNames(graph,c.entry),c.publicExports),'BF3 chunk export drift');return{id:c.id,entry:c.entry,features:c.features,publicExports:c.publicExports,files:sort(closure(graph,[c.entry],{dynamic:true}))};});
 const boot=chunks.find(c=>c.id==='boot');check(boot&&eq(boot.files,bf3.startupPotentialFiles),'boot closure drift');
 const chunkById=new Map(chunks.map(c=>[c.id,c])),features=new Map(),entryByPath=new Map(chunks.map(c=>[c.entry,c.id]));
 for(const c of chunks)for(const f of c.features){check(adapters.has(f)&&!features.has(f),'unsupported/duplicate feature '+f);features.set(f,c.id);}
 for(const c of chunks)c.dependencies=sort(c.files.filter(p=>entryByPath.has(p)&&p!==c.entry).map(p=>entryByPath.get(p)).concat(c.id==='boot'?[]:['boot']));
 const chunkOrder=dagOrder(chunkById,id=>chunkById.get(id).dependencies);
 const classRequirements=Object.entries(CLASS_FEATURES).filter(([,v])=>features.has(v.feature)).map(([id,v])=>({id,...v}));
 for(const c of classRequirements){const owner=chunkById.get(features.get(c.feature));check(owner.publicExports.includes(c.export),'known class missing compiled public export '+c.export);}
 const plan=JSON.parse(await readFile(join(root,'bf2-plan.json'),'utf8')),logical=plan.modes.find(m=>m.mode==='bundle-lazy');check(plan.fingerprint===bf3.pins.bf2Fingerprint,'BF2 source pin mismatch');
 const bundles=bf3.bundles.map(b=>{const ids=sort(b.entries.map(e=>entryByPath.get(e)));check(ids.every(id=>chunkById.has(id))&&ids.includes('boot'),'bundle entry closure mismatch');const need=logical.bundles.find(x=>x.id===b.id);check(need,'bundle source route missing');
  const requested=sort(need.requestedFeatures);check(requested.every(f=>features.has(f)&&ids.includes(features.get(f))),'bundle feature missing owner');return {id:b.id,chunks:chunkOrder.filter(id=>ids.includes(id)),requiredFeatures:requested,files:sort(ids.flatMap(id=>chunkById.get(id).files))};
 });
 const body={version:1,status:'installed-compiled-admission',target:'web-webgl2',bf3Fingerprint:bf3.fingerprint,compiledAbiSha256:bf3.abi.compiledAbiSha256,registrySourceSha256:bf3.abi.registrySourceSha256,files,fileOrder,chunks,chunkOrder,featureOwners:[...features].map(([id,chunkId])=>({id,chunkId})).sort((a,b)=>a.id<b.id?-1:1),classRequirements,bundles,
  limits:{maxFileBytes:32*1024*1024,maxExecutableBytes:64*1024*1024,maxManifestBytes:8*1024*1024},runtimeQualified:false,remoteExecutableAllowed:false};
 const result={...body,fingerprint:digest(body)};return {manifest:result,raw:canonical(result),sha256:hash(canonical(result))};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [root,pin,ts,out]=process.argv.slice(2);const r=await createAdmission(root,pin,ts);if(out)await writeFile(out,r.raw,{flag:'wx'});console.log(r.sha256);
}
