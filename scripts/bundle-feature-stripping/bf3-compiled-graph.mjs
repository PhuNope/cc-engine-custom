// Independent inspection of actual emitted ESM. Never execute project scripts.
import {posix} from 'node:path';
import {digest} from './bf1-discovery.mjs';
const check=(v,m)=>{if(!v)throw Error('BF3 '+m)},sort=x=>[...new Set(x)].sort();
export const safePath=p=>typeof p==='string'&&p.length<=256&&/^[A-Za-z0-9_.@/-]+$/.test(p)&&p.split('/').every(x=>x&&x!=='.'&&x!=='..');
export function localModule(source,spec,files){
 check(typeof spec==='string'&&(spec.startsWith('./')||spec.startsWith('../'))&&!/[?#%\\]/.test(spec),'nonlocal or dynamic native module: '+source+' -> '+String(spec));
 const target=posix.normalize(posix.join(posix.dirname(source),spec));
 check(safePath(target)&&files.has(target)&&/\.(?:js|mjs)$/.test(target),'unsealed module: '+source+' -> '+spec);
 return target;
}
export function inspectModules(ts,files){
 const graph=new Map();
 for(const [path,bytes] of files){
  check(safePath(path)&&/\.(?:js|mjs)$/.test(path),'invalid ESM path');
  const sf=ts.createSourceFile(path,bytes.toString('utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.JS);
  check(!sf.parseDiagnostics.length,'invalid emitted ESM '+path);
  const row={path,static:[],dynamic:[],bindings:new Map(),named:new Map(),stars:[],nativeCalls:0};
  const target=n=>{check(n&&ts.isStringLiteralLike(n),'computed ESM import '+path);return localModule(path,n.text,files);};
  const add=(name,origin)=>{check(!row.named.has(name),'duplicate export '+path+' '+name);row.named.set(name,origin);};
  const modifier=(n,k)=>n.modifiers?.some(m=>m.kind===k);
  const local=name=>({path,name});
  for(const n of sf.statements){
   if(ts.isImportDeclaration(n)){
    const d=target(n.moduleSpecifier);row.static.push(d);const c=n.importClause;
    if(c?.name)row.bindings.set(c.name.text,{path:d,name:'default'});
    if(c?.namedBindings&&ts.isNamespaceImport(c.namedBindings))row.bindings.set(c.namedBindings.name.text,{path:d,name:'*namespace*'});
    else for(const e of c?.namedBindings?.elements??[])row.bindings.set(e.name.text,{path:d,name:(e.propertyName??e.name).text});
   }else if(ts.isExportDeclaration(n)){
    const d=n.moduleSpecifier?target(n.moduleSpecifier):null;if(d)row.static.push(d);
    if(!n.exportClause){check(d,'invalid star export '+path);row.stars.push(d);}
    else if(ts.isNamespaceExport(n.exportClause)){check(d,'invalid namespace export');add(n.exportClause.name.text,{path:d,name:'*namespace*'});}
    else for(const e of n.exportClause.elements){const name=(e.propertyName??e.name).text;add(e.name.text,d?{path:d,name}:local(name));}
   }else if(ts.isExportAssignment(n)){check(!n.isExportEquals,'CommonJS export in ESM');add('default',local(ts.isIdentifier(n.expression)?n.expression.text:'*default*'));}
   else if(modifier(n,ts.SyntaxKind.ExportKeyword)){
    if(modifier(n,ts.SyntaxKind.DefaultKeyword))add('default',local(n.name?.text??'*default*'));
    else if(ts.isVariableStatement(n))for(const d of n.declarationList.declarations){check(ts.isIdentifier(d.name),'destructured emitted export');add(d.name.text,local(d.name.text));}
    else {check(n.name&&ts.isIdentifier(n.name),'unsupported emitted export');add(n.name.text,local(n.name.text));}
   }
  }
  // An export alias may be declared before its import; resolve after all statements.
  for(const [name,o] of row.named)if(o.path===path&&row.bindings.has(o.name))row.named.set(name,row.bindings.get(o.name));
  function walk(n){if(ts.isCallExpression(n)){
    const e=n.expression;if(e.kind===ts.SyntaxKind.ImportKeyword){check(n.arguments.length===1,'dynamic import arguments');row.dynamic.push(target(n.arguments[0]));}
    if(ts.isIdentifier(e)&&e.text==='require')throw Error('BF3 runtime require in emitted ESM '+path);
    if(ts.isPropertyAccessExpression(e)&&(/^(?:jsb|native|globalThis\.jsb|window\.jsb)$/.test(e.expression.getText(sf))))row.nativeCalls++;
   }ts.forEachChild(n,walk);
  }walk(sf);
  row.static=sort(row.static);row.dynamic=sort(row.dynamic);row.stars=sort(row.stars);graph.set(path,row);
 }
 return graph;
}
export function closure(graph,roots,{dynamic=false}={}){
 const seen=new Set(),todo=[...roots];while(todo.length){const x=todo.pop();if(seen.has(x))continue;check(graph.has(x),'unknown closure root '+x);seen.add(x);const row=graph.get(x);todo.push(...row.static,...(dynamic?row.dynamic:[]));}return seen;
}
export function exportedNames(graph,start){
 // Resolve named forwarding and star exports per ESM rules. Ambiguous stars
 // are rejected instead of publishing an API that differs by entry order.
 const names=new Set(),seen=new Set();function collect(path,root){if(seen.has(path))return;seen.add(path);const row=graph.get(path);check(row,'missing export graph');for(const n of row.named.keys())if(n!=='default'||root)names.add(n);for(const d of row.stars)collect(d,false);}collect(start,true);
 function resolve(path,name,stack=new Set()){
  const key=path+'\0'+name;if(stack.has(key))return null;const next=new Set(stack);next.add(key);
  const row=graph.get(path);check(row,'unresolved export module '+path);const explicit=row.named.get(name);
  if(explicit){
   if(explicit.path===path||explicit.name==='*namespace*')return explicit.path+'#'+explicit.name;
   const d=resolve(explicit.path,explicit.name,next);check(d,'unresolved named reexport '+path+' '+name);return d;
  }
  if(name==='default')return null;
  const origins=sort(row.stars.map(p=>resolve(p,name,next)).filter(Boolean));check(origins.length<=1,'ambiguous star export '+path+' '+name);return origins[0]??null;
 }
 return sort([...names].filter(n=>resolve(start,n)));
}
export function auditCompilerGraph(graph,result,prefix){
 check(!result.hasCriticalWarns,'ccbuild critical warnings');const known=new Set(Object.keys(result.chunkDepGraph??{}).map(p=>prefix+p));
 for(const [p,row] of graph)if(p.startsWith(prefix)){check(known.has(p),'unreported compiler module '+p);const reported=sort((result.chunkDepGraph[p.slice(prefix.length)]??[]).map(x=>prefix+x));check(digest(reported)===digest(sort([...row.static,...row.dynamic])),'compiler dependency graph mismatch '+p);}
 check([...known].every(p=>graph.has(p)),'compiler graph references missing module');
 check(Object.values(result.assetDepGraph??{}).every(x=>Array.isArray(x)&&x.length===0),'native or external compiler assets not admitted');
 check(Object.keys(result.chunkAliases??{}).length===0,'compiler aliases not admitted');
}
export function auditSplit(graph,facades,plan,unitPaths,sourceEvidence){
 const boot=facades.get('boot');check(boot,'boot facade missing');
 const startup=closure(graph,[boot]),startupAll=closure(graph,[boot],{dynamic:true});
 const lazy=plan.chunks.filter(c=>c.id!=='boot'),deferredSources=new Set(lazy.flatMap(c=>c.sources.map(s=>s.path)));
 const bootSources=new Set([...startupAll].flatMap(p=>sourceEvidence.get(p)??[]));
 for(const p of bootSources)check(!deferredSources.has(p),'boot includes deferred source '+p);
 const scopes=new Map();for(const c of plan.chunks){const entry=facades.get(c.id);if(!entry){check(c.id!=='boot'&&c.features.length===0,'missing logical feature entry '+c.id);continue;}const reached=closure(graph,[entry],{dynamic:true});scopes.set(c.id,reached);
  if(c.id!=='boot'){
   check(!startupAll.has(entry),'boot couples deferred facade');
   for(const path of unitPaths.get(c.id)??[])check(!startupAll.has(path)&&reached.has(path),'boot couples deferred compiler entry '+path);
   const own=new Set(c.sources.map(s=>s.path));const mapped=[...reached].filter(p=>!startupAll.has(p)).flatMap(p=>sourceEvidence.get(p)??[]);
   check(mapped.some(p=>own.has(p)),'no real exclusive source code for '+c.id);
   for(const p of reached)if(!startupAll.has(p))check(graph.get(p).nativeCalls===0,'deferred native symbol call '+p);
  }
 }
 const all=new Set([...scopes.values()].flatMap(s=>[...s]));check(all.size===graph.size,'unreachable compiler JS file');
 const row=[];for(const p of sort(graph.keys())){const consumers=sort([...scopes].filter(([,s])=>s.has(p)).map(([id])=>id));const owner=startupAll.has(p)?'boot':consumers.length===1?consumers[0]:'shared-'+digest(consumers).slice(0,20);row.push({path:p,owner,consumers});}
 return {startup:sort(startup),startupPotential:sort(startupAll),all:sort(all),scopes,owners:row};
}
