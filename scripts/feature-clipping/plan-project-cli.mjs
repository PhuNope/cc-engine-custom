import {lstat,realpath,readdir} from 'node:fs/promises';
import {resolve,relative,join,sep,dirname,basename,isAbsolute} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {readBounded} from './bounded-input.mjs';
import model from './project-feature-plan.cjs';
const {assertSameSnapshot,MAX_FILES,MAX_TOTAL,MAX_FILE,settings}=model;
import full from './full-project-discovery.cjs';
import semantic from './full-project-semantic.cjs';
const {fullProject}=full;
import profiles from './feature-profiles.cjs';
import {discover as discoverBundles,parseRequest as parseBundleRequest} from '../bundle-feature-stripping/bf1-discovery.mjs';
import {inventory as inventoryEngine} from '../bundle-feature-stripping/bf0-inventory.mjs';
import {planSplit} from '../bundle-feature-stripping/bf2-split.mjs';
import {fileURLToPath} from 'node:url';
import {planResources} from './resource-plan.mjs';
const {profileCatalog,normalizeProfile,evaluateProfile}=profiles;
const require=createRequire(import.meta.url);
const order=(a,b)=>a<b?-1:a>b?1:0;
const args=process.argv.slice(2);
if(args[0]==='--catalog'){
 if(args.length!==1)throw Error('Usage: node plan-project-cli.mjs --catalog');
 process.stdout.write(JSON.stringify(profileCatalog())+'\n');process.exit(0);
}
const splitMode=args[0]==='--bundle-split';
const bundleMode=args[0]==='--bundle-features'||splitMode;
const resourceMode=args[0]==='--resources';
const profileMode=args[0]==='--profile'||resourceMode;
const requestMode=profileMode||bundleMode;
const cwd=args[requestMode?1:0],compiler=args[requestMode?2:1],requestPath=requestMode?args[3]:null,expected=profileMode?(args[4]??null):null;
let profile=null,resourceRequest=null,bundleRequest=null,requestBytes=null,requestCanonical=null;
if(requestMode){
 if(bundleMode&&args.length!==4||resourceMode&&args.length!==5||args.length<4||args.length>5||!isAbsolute(requestPath)||expected!==null&&!/^[a-f0-9]{64}$/.test(expected))throw Error('Usage: --profile <project> <trusted TypeScript module> <absolute request.json> [expected cache key]');
 const absolute=resolve(requestPath);
 requestCanonical=await realpath(absolute);
 requestBytes=await readBounded(absolute,resourceMode||bundleMode?4*1024*1024:128*1024,requestCanonical);
 // Use the pinned compiler after resolving only the trusted host path.
}else if(args.length<2||args.length>3)throw Error('Usage: node plan-project-cli.mjs <project-directory> <trusted absolute TypeScript module> [target]');
if(!cwd||!compiler||!isAbsolute(compiler))throw Error('TypeScript path must be trusted and absolute');
const ts=require(resolve(compiler));
if(ts.version!=='5.8.3')throw Error('Pinned TS 5.8.3 required');
if(bundleMode)bundleRequest=parseBundleRequest(requestBytes);
if(profileMode){const raw=model.strictJson(requestBytes.toString('utf8'),ts);if(resourceMode)resourceRequest=raw;profile=normalizeProfile(resourceMode?raw.profile:raw);}
const target=bundleMode?'web-webgl2':profile?.target??args[2]??'web-webgl2';
const root=await realpath(resolve(cwd));
const fileToken=path=>relative(root,path).split(sep).join('/');
async function plain(path,kind){
 const meta=await lstat(path,{bigint:true});
 if(meta.isSymbolicLink()||await realpath(path)!==path||(kind==='directory'?!meta.isDirectory():!meta.isFile()))throw Error('Nonplain project input: '+fileToken(path));
 return meta;
}
async function capture(){
 const files=[], excluded=[],directories=[], captured=new Map();
 const pending=[join(root,'assets')];let total=0,visited=0;
 async function file(abs){
  if(captured.has(abs))return captured.get(abs);
  const meta=await plain(abs,'file');
  if(++visited>MAX_FILES||meta.size>BigInt(MAX_FILE)||(total+=Number(meta.size))>MAX_TOTAL)throw Error('Project input byte/file quota exceeded: '+fileToken(abs));
  const bytes=meta.size===0n?Buffer.alloc(0):await readBounded(abs,MAX_FILE,abs);
  // Empty file still bound to plain path/stat; second full scan checks bytes and inventory.
  if(meta.size===0n&&(await plain(abs,'file')).size!==0n)throw Error('Empty input changed');
  const row={path:fileToken(abs),bytes};files.push(row);captured.set(abs,row);return row;
 }
 while(pending.length){
  const dir=pending.pop();await plain(dir,'directory');
  const rel=fileToken(dir);
  if(++visited>MAX_FILES)throw Error('Project directory/file quota exceeded');
  const entries=(await readdir(dir,{withFileTypes:true})).sort((a,b)=>order(a.name,b.name));
  if(entries.length>MAX_FILES||visited+entries.length>2*MAX_FILES)throw Error('Directory entry quota exceeded');
  if(rel!=='assets'&&(rel.split('/').at(-1).toLowerCase()==='editor'||entries.some(e=>e.name==='.editor-only'))){excluded.push(rel);continue;}
  if(rel!=='assets')directories.push(rel);
  for(const e of entries){
    const abs=join(dir,e.name);
    if(e.isSymbolicLink())throw Error('Project symlink/reparse point: '+fileToken(abs));
    if(e.name.startsWith('.')&&e.name!=='.editor-only'){excluded.push(fileToken(abs));continue;}
    if(e.name==='.editor-only')continue;
    if(e.isDirectory())pending.push(abs);
    else if(e.isFile())await file(abs);
    else throw Error('Unsupported filesystem entry: '+fileToken(abs));
  }
 }
 for(const rel of settings){
  const abs=join(root,...rel.split('/'));
  try{
    if(rel.startsWith('settings/'))await plain(join(root,'settings'),'directory');
    await file(abs);
  }catch(e){if(e.code!=='ENOENT')throw e;}
 }
 // Configured declarations plus common project declaration paths. Only exact
 // explicitly scoped files/dirs, never arbitrary tsconfig extends or downloads.
 const snapshotFiles=()=>new Map(files.map(f=>[f.path,f.bytes]));
 const policy=semantic.parsePolicy(snapshotFiles(),ts);
 async function checkedRelative(rel){
  if(!semantic.safe(rel))throw Error('Invalid captured project path');
  let q=root;for(const part of rel.split('/').slice(0,-1)){q=join(q,part);await plain(q,'directory');}
  const abs=join(root,...rel.split('/'));return file(abs);
 }
 for(const rel of ['cc.d.ts','cc-native.d.ts','cc-features.d.ts',...policy.declarations]){
  if(rel.startsWith('assets/')&&excluded.some(p=>rel===p||rel.startsWith(p+'/')))continue;
  try{await checkedRelative(rel);}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 async function tree(dir,predicate,skipNodeModules=false){
  const todo=[dir];while(todo.length){
   const current=todo.pop();await plain(current,'directory');if(++visited>MAX_FILES)throw Error('Package/type directory quota exceeded');
   const children=(await readdir(current,{withFileTypes:true})).sort((a,b)=>order(a.name,b.name));
   if(children.length>MAX_FILES)throw Error('Directory entry quota');
   for(const child of children){if(child.name.startsWith('.')||skipNodeModules&&child.name==='node_modules')continue;
    const abs=join(current,child.name);if(child.isSymbolicLink())throw Error('Nonplain package/type input: '+fileToken(abs));
    if(child.isDirectory())todo.push(abs);else if(child.isFile()&&predicate(fileToken(abs)))await file(abs);else if(!child.isFile())throw Error('Unsupported package/type entry');
   }
  }
 }
 try{await tree(join(root,'types'),p=>semantic.decl(p));}catch(e){if(e.code!=='ENOENT')throw e;}
 function packageDeps(bytes){
  const doc=bytes?model.strictJson(bytes.toString('utf8'),ts):undefined;
  if(!doc)return [];
  const names=[];for(const key of ['dependencies','optionalDependencies','peerDependencies']){if(doc[key]!==undefined&&(typeof doc[key]!=='object'||doc[key]===null||Array.isArray(doc[key])))throw Error('Invalid dependencies in package');
   for(const name of Object.keys(doc[key]??{})){if(!semantic.packageName(name))throw Error('Invalid dependency name');names.push(name);}
  }return [...new Set(names)].sort(order);
 }
 const prod=packageDeps(snapshotFiles().get('package.json'));
 const pendingPackages=[...new Set([...prod,...policy.packages])].sort(order).map(name=>({name,from:root}));
 const packages=new Set();
 async function findPackage(name,from){
  let current=from;
  while(current===root||current.startsWith(root+sep)){
   const target=join(current,'node_modules',...name.split('/'));
   let exists=true;try{await lstat(join(target,'package.json'));}catch(e){if(e.code==='ENOENT')exists=false;else throw e;}
   if(exists){
    const rel=fileToken(target);let q=root;for(const part of rel.split('/')){q=join(q,part);await plain(q,'directory');}
    return target;
   }
   if(current===root)break;current=dirname(current);
  }return null;
 }
 for(let i=0;i<pendingPackages.length;i++){
  if(pendingPackages.length>2048||packages.size>256)throw Error('Package closure quota exceeded');
  const {name,from}=pendingPackages[i],dir=await findPackage(name,from);
  if(!dir||packages.has(dir))continue;packages.add(dir);
  const manifest=await file(join(dir,'package.json'));
  // Captures package source/metadata/decls/native artifacts; unused package
  // executables are not executed. Binaries are classified as unresolved.
  await tree(dir,()=>true,true);
  for(const dep of packageDeps(manifest.bytes))pendingPackages.push({name:dep,from:dir});
 }
 files.sort((a,b)=>order(a.path,b.path));excluded.sort(order);directories.sort(order);
 return {files,excluded,directories,target};
}
const snapshot=await capture();
let report=bundleMode?discoverBundles(snapshot,bundleRequest,ts):fullProject(snapshot,ts);
if(splitMode){const engineRoot=fileURLToPath(new URL('../../',import.meta.url));const graph=await inventoryEngine(engineRoot,{typescriptRoot:resolve(compiler)});report=planSplit(report,graph.full,engineRoot);}
// Detect a modified directory inventory, preserve policy or asset byte before
// releasing the report. No writes, no publication/authorization.
const second=await capture();
assertSameSnapshot(snapshot,second);
if(bundleMode){
 const current=await readBounded(resolve(requestPath),4*1024*1024,requestCanonical);
 if(!requestBytes.equals(current))throw Error('BF1 request changed during analysis');
 process.stdout.write(JSON.stringify(report)+'\n');
}else if(profileMode){
 const path=resolve(requestPath);const current=await readBounded(path,resourceMode?4*1024*1024:128*1024,requestCanonical);
 if(!requestBytes.equals(current))throw Error('FC2 profile request changed during evaluation');
 const global=snapshot.files.find(f=>f.path==='settings/feature-preserve.json');
 const result=evaluateProfile(profile,report,global?model.strictJson(global.bytes.toString('utf8'),ts):{},expected);
 process.stdout.write(JSON.stringify(resourceMode?planResources(snapshot,report,result,resourceRequest,ts):result)+'\n');
}else process.stdout.write(JSON.stringify(report)+'\n');
