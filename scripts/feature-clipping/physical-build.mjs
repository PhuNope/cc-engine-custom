// FC3 receipt and actual selected ESM + generated declarations. The project
// host must freshly evaluate FC2 before and after this detached compile.
import {createRequire} from 'node:module';
import {readFile,writeFile,mkdir,rm,mkdtemp,lstat,readdir} from 'node:fs/promises';
import {resolve,join,isAbsolute,relative,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {physicalSelection,hash,digest} from './physical-selection.mjs';
import {selectedDeclarations} from './selected-declarations.mjs';
const require=createRequire(import.meta.url);
function check(ok,message){if(!ok)throw Error('FC3: '+message);}
async function compilerSourceDigest(engine){
 // Exact trusted source inventory, tool/config and lock identity (not a
 // signature or attestation of every installed third-party package).
 const roots=['cocos','exports','engine-features','pal','editor/assets','external','@types','scripts/managed-game','scripts/feature-clipping',
  'cc.config.json','package.json','package-lock.json','tsconfig.json','predefine.ts','DebugInfos.json','node_modules/@cocos/ccbuild/package.json'];
 const records=[];let total=0;
 async function walk(p){
  const m=await lstat(p);
  if(m.isSymbolicLink())throw Error('FC3 nonplain compiler source');
  if(m.isDirectory()){
   for(const name of (await readdir(p)).sort()){if(name==='node_modules'||name.startsWith('.'))continue;await walk(join(p,name));}
  }else{
   check(m.isFile()&&m.size<=32*1024*1024&&records.length<30000,'compiler source quota');
   const b=await readFile(p);total+=b.length;check(b.length===m.size&&total<=256*1024*1024,'compiler source byte quota/change');
   records.push([relative(engine,p).split(sep).join('/'),hash(b)]);
  }
 }
 for(const rel of roots)await walk(join(engine,rel));
 return digest(records);
}
export async function readSelection({engine,requestPath,typescript,release,table,profile,fullBaseline=false}){
 check(isAbsolute(requestPath)&&isAbsolute(typescript),'absolute trusted request and compiler required');
 const info=await lstat(requestPath);
 check(info.isFile()&&!info.isSymbolicLink()&&info.size>0&&info.size<=2*1024*1024,'invalid snapshot input');
 const bytes=await readFile(requestPath);
 check(bytes.length===info.size,'snapshot input changed');
 const configBytes=await readFile(resolve(engine,'cc.config.json'));
 const config=JSON.parse(configBytes),receipt=JSON.parse(bytes);
 const selection=physicalSelection(receipt,config,{release,table,profile,fullBaseline});
 return {selection,bytes,configBytes,requestPath,typescript,compilerSourceSha256:await compilerSourceDigest(engine)};
}
const checkSymbols={
 audio:['AudioSource','AudioClip'],animation:['Animation','AnimationClip'],
 video:['VideoPlayer'],webview:['WebView'],physics2d:['PhysicsSystem2D'],physics3d:['RigidBody'],
 particle:['ParticleSystem'],tilemap:['TiledMap'],
};
export async function finalizePhysical({engine,assets,entry,context}){
 const {selection,bytes,configBytes,requestPath,typescript,compilerSourceSha256}=context;
 check(entry==='/engine/cc.js','expected one compiled WebGL2 ESM');
 const compiled=await readFile(join(assets,'engine','cc.js'));
 check(compiled.length>0&&compiled.length<=32*1024*1024,'engine artifact budget');
 const tmp=await mkdtemp(join(tmpdir(),'fc3-types-'));
 try{
  const declarations=await selectedDeclarations({engine,output:tmp,features:selection.features,compiled,typescript});
  const set=new Set(declarations.publicExports);
  const modules=new Set(selection.features);
  const enabled={audio:modules.has('audio'),animation:modules.has('animation'),video:modules.has('video'),webview:modules.has('webview'),physics2d:false,physics3d:false,particle:false,tilemap:false};
  for(const [kind,symbols] of Object.entries(checkSymbols)){
   for(const symbol of symbols)check(set.has(symbol)===enabled[kind],'unexpected '+symbol+' export for '+kind);
  }
  const dir=join(assets,'types');await mkdir(dir);
  const records=[];
  for(const [path,data] of [['types/cc.d.ts',declarations.index],['types/engine-types.json',declarations.archive],['types/unpack.mjs',await readFile(new URL('./unpack-selected-types.mjs',import.meta.url))]]){
   const b=Buffer.from(data);check(b.length<=32*1024*1024,'type artifact budget');await writeFile(join(assets,path),b,{flag:'wx'});
   records.push({path,bytes:b.length,sha256:hash(b)});
  }
  check((await readFile(requestPath)).equals(bytes)&&(await readFile(resolve(engine,'cc.config.json'))).equals(configBytes)&&await compilerSourceDigest(engine)===compilerSourceSha256,'compiler input changed');
  const receipt={version:1,status:'compiled-selected-webgl2',buildQualified:false,scope:'managed-camera-webgl2',
   ...selection,compilerSourceSha256,ccConfigSha256:hash(configBytes),engineToolVersion:JSON.parse(await readFile(join(engine,'node_modules','@cocos','ccbuild','package.json'),'utf8')).version,
   typescriptVersion:'5.8.3',engineFile:{path:'engine/cc.js',bytes:compiled.length,sha256:hash(compiled)},
   publicExports:declarations.publicExports,typeOnlyExports:declarations.typeOnlyExports,
   excludedExports:declarations.excluded,typedFiles:records,sourceDeclarationFiles:declarations.sourceDeclarationFiles,
   sourceEmitDiagnostics:declarations.sourceEmitDiagnostics,strictConsumerDiagnostics:0,
   limitations:['Source-derived declarations retain internal type dependencies; runtime exports are checked exactly.','No arbitrary gameplay scripts, native or GPU compute qualification; raw remote content only via explicit FC5 adapter.','FC4 asset/shader/font/native pruning and FC6–FC8 device/size gates are separate.']};
  await writeFile(join(assets,'fc3-receipt.json'),JSON.stringify({...receipt,fingerprint:digest(receipt)}),{flag:'wx'});
 }finally{await rm(tmp,{recursive:true,force:true});}
}
