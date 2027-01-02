// Emit real selected source declarations privately, then expose only names
// that the compiled ESM actually exports (plus selected TS-only symbols).
// No execution of game code, no full-engine cc.d.ts fallback.
import {createRequire} from 'node:module';
import {resolve,relative,dirname,sep,isAbsolute} from 'node:path';
import {mkdir,writeFile,readFile,readdir,lstat} from 'node:fs/promises';
import {hash} from './physical-selection.mjs';
const require=createRequire(import.meta.url);
const order=(a,b)=>a<b?-1:a>b?1:0;
function check(ok,message){if(!ok)throw Error('FC3 declarations: '+message);}
export function esmExports(ts,bytes){
 const source=ts.createSourceFile('cc.js',bytes.toString('utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
 check(!source.parseDiagnostics.length,'compiled module parse error');
 const names=new Set();
 for(const node of source.statements){
  if(ts.isExportDeclaration(node)){
   check(!node.moduleSpecifier&&node.exportClause&&ts.isNamedExports(node.exportClause),'unresolved export forwarding');
   for(const e of node.exportClause.elements)names.add(e.name.text);
  }else if(ts.isExportAssignment(node)){names.add('default');}
  else if(node.modifiers?.some(m=>m.kind===ts.SyntaxKind.ExportKeyword)){
   if(node.modifiers.some(m=>m.kind===ts.SyntaxKind.DefaultKeyword))names.add('default');
   else if(ts.isVariableStatement(node))for(const d of node.declarationList.declarations){check(ts.isIdentifier(d.name),'destructured output export');names.add(d.name.text);}
   else {check(node.name&&ts.isIdentifier(node.name),'unsupported output export');names.add(node.name.text);}
  }
 }
 check(names.size>0&&[...names].every(n=>/^[A-Za-z_$][\w$]*$/.test(n)&&n!=='default'),'invalid or empty ESM export set');
 return [...names].sort(order);
}
export async function selectedDeclarations({engine,output,features,compiled,typescript,publicNames,requireCore=true,unitsOverride,probeImports=[]}){
 check(isAbsolute(typescript),'trusted TypeScript path must be absolute');
 const ts=require(typescript);
 check(ts.version==='5.8.3','pinned TypeScript 5.8.3 required');
 const {StatsQuery}=require('@cocos/ccbuild');
 const query=await StatsQuery.create(engine),units=unitsOverride??query.getUnitsOfFeatures(features);
 const names=publicNames===undefined?esmExports(ts,compiled):[...publicNames].sort(order);
 check(names.length>0&&new Set(names).size===names.length&&names.every(n=>/^[A-Za-z_$][\w$]*$/.test(n)&&n!=='default'),'invalid explicit compiled export surface');
 const sourcePath=resolve(engine,'fc3-virtual-index.ts');
 const virtual=query.evaluateIndexModuleSource(units,unit=>'./'+relative(engine,query.getFeatureUnitFile(unit)).split(sep).join('/').replace(/\.ts$/,''));
 const loaded=ts.getParsedCommandLineOfConfigFile(query.tsConfigPath,{noEmit:false,declaration:true,emitDeclarationOnly:true,
  noEmitOnError:false,rootDir:engine,outDir:resolve(output,'engine-types'),sourceMap:false,declarationMap:false,incremental:false}, {...ts.sys,onUnRecoverableConfigFileDiagnostic:d=>{throw Error(ts.flattenDiagnosticMessageText(d.messageText,' '));}});
 check(loaded,'invalid Engine tsconfig');
 const options=loaded.options,host=ts.createCompilerHost(options),read=host.readFile.bind(host),exists=host.fileExists.bind(host),get=host.getSourceFile.bind(host);
 host.readFile=p=>resolve(p)===sourcePath?virtual:read(p);
 host.fileExists=p=>resolve(p)===sourcePath||exists(p);
 host.getSourceFile=(p,...args)=>resolve(p)===sourcePath?ts.createSourceFile(p,virtual,args[0],true):get(p,...args);
 const program=ts.createProgram([sourcePath],options,host),checker=program.getTypeChecker();
 const sf=program.getSourceFile(sourcePath),module=checker.getSymbolAtLocation(sf);
 check(module,'missing source export module');
 const symbols=new Map(checker.getExportsOfModule(module).map(s=>[s.name,s]));
 const types=[];
 const symbol=s=>s.flags&ts.SymbolFlags.Alias?checker.getAliasedSymbol(s):s;
 for(const [name,s] of symbols){
  if(!/^[A-Za-z_$][\w$]*$/.test(name)||name==='default')continue;
  if(!names.includes(name)&&!(symbol(s).flags&ts.SymbolFlags.Value)&&(symbol(s).flags&ts.SymbolFlags.Type))types.push(name);
 }
 // Preserve every actual public runtime export. Unknown source names are
 // compiler/typing drift and must not become guessed any declarations.
 const missing=names.filter(n=>!symbols.has(n));
 check(!missing.length,'unmatched compiler exports: '+missing.slice(0,30).join(', '));
 const files=new Map();let total=0;
 const root=resolve(output,'engine-types');
 const emitted=program.emit(undefined,(path,text)=>{
  const rel=relative(root,resolve(path)).split(sep).join('/');
  check(!rel.startsWith('../')&&!isAbsolute(rel)&&rel.endsWith('.d.ts')&&/^[a-zA-Z0-9_.@/-]+$/.test(rel),'unsafe declaration output');
  // Lowercase-only output inventory in the managed runtime is a separate
  // boundary; encode case and @ without changing import resolution by using
  // a single archive later rather than deploying arbitrary source paths.
  const bytes=Buffer.from(text);total+=bytes.length;
  check(total<=24*1024*1024&&files.size<4096&&!files.has(rel),'declaration budget/collision');
  files.set(rel,text);
 },undefined,true);
 check(files.has('fc3-virtual-index.d.ts'),'missing emitted selected index');
 // Validate strict consumers from an in-memory declaration tree, preserving
 // original relative resolution. Package the tree as a JSON archive with
 // exact paths and hashes, not runtime JS or a hidden full cc declaration.
 const index='// FC3 selected compiler exports; map "cc" to this file.\nexport { '+names.join(', ')+' } from "./engine-types/fc3-virtual-index";\n'+
  (types.length?'export type { '+types.sort(order).join(', ')+' } from "./engine-types/fc3-virtual-index";\n':'');
 const support=[...files].sort(([a],[b])=>order(a,b)).map(([path,text])=>({path:'engine-types/'+path,sha256:hash(text),text}));
 // Write a private materialized declaration tree for the strict oracle.
 // Nothing in this tree is used by the runtime.
 const probeRoot=resolve(output,'probe');
 await mkdir(probeRoot,{recursive:true});
 for(const item of support){const p=resolve(probeRoot,item.path);await mkdir(dirname(p),{recursive:true});await writeFile(p,item.text,{flag:'wx'});}
 const ccPath=resolve(probeRoot,'cc.d.ts');await writeFile(ccPath,index,{flag:'wx'});
 const required=['Node','Component','Camera','SceneAsset','SerializableEvent'];
 if(requireCore)check(required.every(n=>names.includes(n)),'missing retained public class');
 const excluded=['AudioSource','Animation','PhysicsSystem2D','RigidBody','ParticleSystem','TiledMap','VideoPlayer','WebView',...(publicNames===undefined?[]:['Graphics','graphicsAssembler','Tween','tween'])].filter(n=>!names.includes(n));
 const probe=resolve(probeRoot,'consumer.ts');
 const present=requireCore?[...required,...['AudioSource','Animation','VideoPlayer','WebView',...(publicNames===undefined?[]:['Graphics','graphicsAssembler','Tween','tween'])].filter(n=>names.includes(n))]:[...new Set(probeImports.length?probeImports:names.slice(0,3))];
 check(present.every(n=>names.includes(n)),'missing compiled feature probe import');
 await writeFile(probe,'import { '+present.join(', ')+' } from "cc";\n'+(requireCore?'const node: Node = new Node("FC3");\nconst component: typeof Component = Component;\nconst event = new SerializableEvent();\n// @ts-expect-error position is not a string\nnode.setPosition("not-a-vector");\n':'')+excluded.map(n=>'// @ts-expect-error absent from selected runtime\nimport { '+n+' } from "cc";').join('\n'),{flag:'wx'});
 const opts={strict:true,noEmit:true,skipLibCheck:true,target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,
  moduleResolution:ts.ModuleResolutionKind.Bundler,baseUrl:probeRoot,paths:{cc:['./cc.d.ts']},types:[]};
 const verify=ts.createProgram([probe],opts),errors=ts.getPreEmitDiagnostics(verify);
 check(!errors.length,'strict consumer diagnostics: '+errors.slice(0,5).map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join('; '));
 const archive=JSON.stringify({version:1,files:support});
 return {index,archive,publicExports:names,typeOnlyExports:types,excluded,sourceEmitDiagnostics:emitted.diagnostics.length,sourceDeclarationFiles:support.length,strictConsumerDiagnostics:0};
}
