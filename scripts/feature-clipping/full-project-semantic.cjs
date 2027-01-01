'use strict';
// Pinned TS TypeChecker on captured bytes only. The sole external read is the
// trusted compiler's standard libraries, whose exact hashes are reported.
// No tsconfig execution, npm, package entry execution or synthetic cc d.ts.
const path=require('node:path').posix;
const {createHash}=require('node:crypto');
const mapping=require('./project-feature-map.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex');
const order=(a,b)=>a<b?-1:a>b?1:0,sorted=a=>[...new Set(a)].sort(order);
const ROOT='/__fc1_project__';
const sourceFile=p=>/\.(?:[cm]?[jt]sx?)$/i.test(p);
const decl=p=>/\.d\.[cm]?ts$/i.test(p);
const safe=p=>typeof p==='string'&&p.length<=512&&!p.includes('\\')&&!p.includes(':')&&!p.split('/').some(s=>!s||s==='.'||s==='..'||/[\u0000-\u001f]/.test(s));
const packageName=p=>typeof p==='string'&&/^(?:@[a-zA-Z0-9_.-]+\/)?[a-zA-Z0-9_.-]+$/.test(p)&&!p.split('/').some(x=>x==='.'||x==='..');
function parsePolicy(files,ts){
 const bytes=files.get('settings/feature-discovery.json');
 const v=bytes?require('./project-feature-plan.cjs').strictJson(bytes.toString('utf8'),ts):{version:1};
 if(!v||v.version!==1||Object.keys(v).some(k=>!['version','entries','additive','preserveAssets','declarations','packages'].includes(k)))throw Error('Invalid FC1 discovery settings');
 const list=(name,valid)=>{const a=v[name]??[];if(!Array.isArray(a)||a.length>256||new Set(a).size!==a.length||a.some(x=>!valid(x)))throw Error('Invalid FC1 '+name);return sorted(a);};
 return {version:1,entries:list('entries',x=>safe(x)&&x.startsWith('assets/')&&sourceFile(x)&&!decl(x)),additive:list('additive',x=>safe(x)&&x.startsWith('assets/')),preserveAssets:list('preserveAssets',x=>safe(x)&&x.startsWith('assets/')),declarations:list('declarations',x=>safe(x)&&decl(x)&&!x.startsWith('node_modules/')),packages:list('packages',packageName)};
}
function analyzeSemantic(files,policy,ts){
 const issues=[],symbols=[],classes=[],edges=[],generic=[],converters=[],libHashes=new Map(),pkgRows=[];
 for(const [p,b] of files)if(p.startsWith('node_modules/')&&p.endsWith('/package.json'))require('./project-feature-plan.cjs').strictJson(b.toString('utf8'),ts);
 let visited=0;
 const issue=(code,source,location,detail,reviewable=false)=>{if(issues.length>=4096)throw Error('FC1 semantic diagnostic budget');issues.push({code,source,location,detail:String(detail).slice(0,512),reviewable});};
 const loc=(n)=>{const f=n.getSourceFile(),p=f.getLineAndCharacterOfPosition(n.getStart(f));return (p.line+1)+':'+(p.character+1);};
 const canon=p=>p.replace(/\\/g,'/');const id=p=>{const n=canon(p);return n.startsWith(ROOT+'/')?n.slice(ROOT.length+1):null;};
 const absolute=p=>ROOT+'/'+p;
 const dirs=new Set([ROOT]);for(const p of files.keys()){let d=path.dirname(absolute(p));while(d.startsWith(ROOT)){dirs.add(d);if(d===ROOT)break;d=path.dirname(d);}}
 const defaultLib=canon(ts.getDefaultLibFilePath({target:ts.ScriptTarget.ES2020})),libDir=path.dirname(defaultLib);
 const libName=p=>path.dirname(canon(p))===libDir&&/^lib\.[A-Za-z0-9.-]+\.d\.ts$/.test(path.basename(canon(p)));
 const read=p=>{const rel=id(p);if(rel!==null){const b=files.get(rel);return b?new TextDecoder('utf-8',{fatal:true}).decode(b):undefined;}
  if(libName(p)){const b=ts.sys.readFile(p);if(b!==undefined)libHashes.set(path.basename(canon(p)),sha(b));return b;}return undefined;};
 const exists=p=>{const r=id(p);return r!==null?files.has(r):libName(p)&&ts.sys.fileExists(p);};
 const compiler={target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.Preserve,moduleResolution:ts.ModuleResolutionKind.Bundler,customConditions:['browser'],strict:true,noEmit:true,allowJs:true,checkJs:false,skipLibCheck:true,types:[],lib:['lib.es2020.d.ts','lib.dom.d.ts','lib.dom.iterable.d.ts'],experimentalDecorators:true,resolveJsonModule:true,allowImportingTsExtensions:true};
 // A narrow captured path alias configuration only, not inherited project compiler/emit policy.
 if(files.has('tsconfig.json')){
  const raw=ts.parseConfigFileTextToJson('tsconfig.json',files.get('tsconfig.json').toString('utf8'));
  if(raw.error)issue('invalid-tsconfig','tsconfig.json','$',ts.flattenDiagnosticMessageText(raw.error.messageText,' '));
  const c=raw.config?.compilerOptions;
  if(raw.config?.extends)issue('compiler-extends-unqualified','tsconfig.json','extends','FC1 uses fixed discovery profile; inherited compiler settings are not used');
  if(c?.baseUrl!==undefined){if(c.baseUrl==='.'||safe(c.baseUrl))compiler.baseUrl=absolute(c.baseUrl==='.'?'':c.baseUrl).replace(/\/$/,'');else issue('invalid-base-url','tsconfig.json','compilerOptions.baseUrl','Outside captured project');}
  if(c?.paths){if(typeof c.paths!=='object'||Array.isArray(c.paths)||Object.keys(c.paths).length>128)issue('invalid-paths','tsconfig.json','compilerOptions.paths','Invalid aliases');else{
    const safeAliases=Object.create(null);
    for(const [k,values] of Object.entries(c.paths)){if(typeof k!=='string'||k.length>128||!Array.isArray(values)||!values.length||values.length>16||values.some(v=>!(safe(v.replace(/^\.\//,''))||v==='.')||v.includes('..')))issue('invalid-paths','tsconfig.json','compilerOptions.paths',k);else safeAliases[k]=values;}
    compiler.paths=safeAliases;compiler.baseUrl??=ROOT;
  }}
 }
 const host={
  getSourceFile(p,lang,onError){try{const value=read(p);return value===undefined?undefined:ts.createSourceFile(canon(p),value,lang,true);}catch(e){if(onError)onError(e.message);return undefined;}},
  getDefaultLibFileName:()=>defaultLib,writeFile(){throw Error('FC1 must not emit');},getCurrentDirectory:()=>ROOT,
  getDirectories(p){const c=canon(p);return [...dirs].filter(d=>path.dirname(d)===c&&d!==c).map(d=>path.basename(d));},
  directoryExists(p){const c=canon(p);return dirs.has(c)||c===libDir;},fileExists:exists,readFile:read,
  realpath:canon,useCaseSensitiveFileNames:()=>true,getCanonicalFileName:canon,getNewLine:()=>'\n',
 };
 const rewrite=(spec,from)=>{if(spec.startsWith('db://assets/')){const p=spec.slice(5);if(!safe(p))return null;let r=path.relative(path.dirname(from),absolute(p));return r.startsWith('.')?r:'./'+r;}return spec;};
 const resolve=(spec,from,runtime=false,kind='import')=>{
  const request=rewrite(spec,from);if(!request||request.startsWith('node:')||/^[a-z]+:\/\//i.test(request)||request.startsWith('/'))return undefined;
  return ts.resolveModuleName(request,from,{...compiler,...(runtime?{noDtsResolution:true}:{})},host,undefined,undefined,kind==='require'?ts.ModuleKind.CommonJS:ts.ModuleKind.ESNext).resolvedModule;
 };
 host.resolveModuleNameLiterals=(literals,from)=>literals.map(l=>({resolvedModule:resolve(l.text,from)}));
 const declarations=sorted([...files.keys()].filter(p=>decl(p)&&!p.startsWith('node_modules/')&&(p.startsWith('assets/')||p.startsWith('types/')||policy.declarations.includes(p)||!p.includes('/'))));
 for(const p of policy.declarations)if(!files.has(p))issue('missing-declaration','settings/feature-discovery.json','declarations',p);
 const scripts=sorted([...files.keys()].filter(p=>sourceFile(p)&&!decl(p)&&(p.startsWith('assets/')||p.startsWith('node_modules/'))));
 const program=ts.createProgram([...scripts,...declarations].map(absolute),compiler,host);
 const checker=program.getTypeChecker();
 const unalias=s=>{if(!s)return undefined;try{return s.flags&ts.SymbolFlags.Alias?checker.getAliasedSymbol(s):s;}catch{return undefined;}};
 const engine=new Map();
 for(const m of checker.getAmbientModules())if(m.name==='"cc"')for(const e of checker.getExportsOfModule(m)){const s=unalias(e);if(s&&s.declarations?.length){const a=engine.get(s)??[];a.push(e.name);engine.set(s,a);}}
 const engineDeclarations=sorted([...engine.keys()].flatMap(s=>(s.declarations??[]).map(d=>id(d.getSourceFile().fileName)).filter(Boolean)));
 // Do not fabricate a catalog-based module or assume unresolved aliases are real types.
 if(scripts.length&&!engineDeclarations.length)issue('missing-cc-declarations',scripts[0],'$','No captured cc module declarations; semantic origin incomplete');
 function engineNames(n){const s=unalias(checker.getSymbolAtLocation(n));return s?engine.get(s)??[]:[];}
 function engineWitness(n,p){for(const symbol of engineNames(n)){const features=mapping.symbols[symbol];if(features)symbols.push({source:p,location:loc(n),symbol,features:sorted(features)});else issue('unknown-semantic-engine-symbol',p,loc(n),symbol,true);if(symbols.length>8192)throw Error('FC1 semantic symbol budget');}}
 // Exact symbol identity for decorator aliases, including local destructuring.
 const decorators=new Set(),ccclass=new Set();
 for(const [sym,names] of engine){if(names.includes('_decorator'))decorators.add(sym);if(names.includes('ccclass'))ccclass.add(sym);}
 for(const sym of decorators){const declaration=sym.valueDeclaration??sym.declarations?.[0];if(declaration){const t=checker.getTypeOfSymbolAtLocation(sym,declaration);const member=unalias(t.getProperty('ccclass'));if(member)ccclass.add(member);}}
 const isCcclass=e=>{const sym=unalias(checker.getSymbolAtLocation(e));if(ccclass.has(sym))return true;
  if(ts.isPropertyAccessExpression(e)&&e.name.text==='ccclass'&&decorators.has(unalias(checker.getSymbolAtLocation(e.expression))))return true;
  for(const d of sym?.declarations??[]){if(ts.isBindingElement(d)&&d.parent&&ts.isObjectBindingPattern(d.parent)&&d.parent.parent?.initializer){const init=d.parent.parent.initializer;if((d.propertyName??d.name).getText()==='ccclass'&&decorators.has(unalias(checker.getSymbolAtLocation(init))))return true;}}
  return false;};
 const registry=new Map(),registrySymbols=new Map(),converterRegistry=new Map(),classNodes=[];
 // TS's declaration resolver may continue to a default branch when the
 // selected browser export is absent. Physical bundler parity is not implied:
 // validate exact conditional export selection for runtime package demands.
 function packageRuntime(spec,p,kind){
  if(spec.startsWith('.')||spec.startsWith('db://')||spec==='cc'||spec==='cc/env')return {checked:false};
  const parts=spec.split('/'),name=parts[0].startsWith('@')?parts.slice(0,2).join('/'):parts[0];
  if(!packageName(name))return {checked:false};
  let from=path.dirname(p),root=null;
  for(;;){const candidate=path.join(from,'node_modules',name);if(files.has(candidate+'/package.json')){root=candidate;break;}if(from==='.')break;from=path.dirname(from);}
  if(!root)return {checked:false};
  const pkg=JSON.parse(files.get(root+'/package.json').toString('utf8'));
  const rest=spec.slice(name.length),sub=rest?'.'+rest:'.';
  const error=detail=>({checked:true,error:detail});
  if(pkg.exports!==undefined){
   let value=pkg.exports,replacement=null;
   if(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).some(k=>k.startsWith('.'))){
    if(Object.hasOwn(value,sub))value=value[sub];
    else {
     const matches=[];for(const key of Object.keys(value)){const star=key.indexOf('*');if(star<0||key.indexOf('*',star+1)>=0)continue;const before=key.slice(0,star),after=key.slice(star+1);if(sub.startsWith(before)&&sub.endsWith(after)&&sub.length>=before.length+after.length)matches.push({key,before,after,part:sub.slice(before.length,sub.length-after.length)});}
     matches.sort((a,b)=>b.before.length-a.before.length||b.key.length-a.key.length||order(a.key,b.key));
     if(!matches.length)return error('No package export for '+sub);
     if(matches.length>1&&matches[0].before.length===matches[1].before.length&&matches[0].key.length===matches[1].key.length)return error('Ambiguous wildcard package export');
     const match=matches[0];if(!safe(match.part))return error('Unsafe wildcard package export');
     value=value[match.key];replacement=match.part;
    }
   }else if(sub!=='.')return error('Package root export does not admit '+sub);
   const cond=new Set(['browser',kind==='require'?'require':'import','default']);
   let depth=0;while(value&&typeof value==='object'&&!Array.isArray(value)){
    if(++depth>32)return error('Package export condition nesting limit');
    const key=Object.keys(value).find(k=>cond.has(k));if(!key)return error('No applicable browser runtime export');
    value=value[key];
   }
   if(typeof value==='string'&&replacement!==null)value=value.replaceAll('*',replacement);
   if(typeof value!=='string'||!value.startsWith('./')||!safe(value.slice(2))||value.includes('*'))return error('Unsupported package export target; review explicitly');
   const target=root+'/'+value.slice(2);
   if(!files.has(target)||decl(target))return error('Selected browser runtime export absent: '+target);
   return {checked:true,target};
  }
  if(pkg.browser!==undefined){if(typeof pkg.browser!=='string'||rest)return error('Legacy browser mapping requires explicit review');
   const rel=pkg.browser.replace(/^\.\//,'');if(!safe(rel)||!files.has(root+'/'+rel))return error('Browser package entry absent');return {checked:true,target:root+'/'+rel};
  }
  return {checked:false};
 }
 const edge=(p,n,spec,kind,typeOnly=false)=>{
  if(spec==='cc'||spec==='cc/env')return;
  const from=absolute(p),r=resolve(spec,from,false,kind),run=typeOnly?null:resolve(spec,from,true,kind);
  const types=r?id(r.resolvedFileName):null;let runtime=run?id(run.resolvedFileName):null;
  if(!typeOnly){try{const exact=packageRuntime(spec,p,kind);if(exact.checked&&(exact.error||exact.target!==runtime)){issue('package-runtime-selection',p,loc(n),exact.error??('TypeScript runtime selection differs from exact browser export: '+exact.target),true);runtime=null;}}catch(e){issue('invalid-package-runtime',p,loc(n),e.message);runtime=null;}}
  if(!typeOnly&&(!runtime||decl(runtime)))issue('unresolved-runtime-module',p,loc(n),spec,true);
  if(!types)issue('unresolved-type-module',p,loc(n),spec,true);
  edges.push({source:p,location:loc(n),specifier:spec,typeOnly,types,runtime:runtime&& !decl(runtime)?runtime:null});
  if(edges.length>8192)throw Error('FC1 semantic edge budget');
 };
 const getClassId=n=>{for(const d of ts.getDecorators(n)??[]){const c=d.expression;if(ts.isCallExpression(c)&&isCcclass(c.expression)){
  if(c.arguments.length===1&&ts.isStringLiteral(c.arguments[0])&&c.arguments[0].text.length<=128&&c.arguments[0].text)return c.arguments[0].text;
  issue('semantic-dynamic-class-id',id(n.getSourceFile().fileName),loc(n),'Class ID must be an explicit literal',true);
 }}return null;};
 const interfaceSet=(type,seen=new Set(),out=new Set())=>{
  const s=type?.getSymbol();if(!s||seen.has(s))return out;seen.add(s);
  if(s.flags&ts.SymbolFlags.Interface)out.add(s);
  for(const d of s.declarations??[])for(const h of d.heritageClauses??[])for(const t of h.types)interfaceSet(checker.getTypeAtLocation(t),seen,out);
  return out;
 };
 const baseSymbols=(type,seen=new Set(),out=new Set())=>{
  const sym=type?.getSymbol();if(!sym||seen.has(sym))return out;seen.add(sym);
  for(const d of sym.declarations??[])for(const h of d.heritageClauses??[])if(h.token===ts.SyntaxKind.ExtendsKeyword)for(const t of h.types){
   const base=checker.getTypeAtLocation(t),b=base?.getSymbol();if(b){out.add(b);baseSymbols(base,seen,out);}
  }return out;
 };
 const symbolKey=s=>{const n=s?.declarations?.[0];const p=n&&id(n.getSourceFile().fileName);return p?p+'#'+s.name:null;};
 for(const f of program.getSourceFiles()){
  const p=id(f.fileName);if(!p||f.isDeclarationFile||!files.has(p)||!sourceFile(p))continue;
  const pending=[f];
  while(pending.length){const n=pending.pop();if(++visited>200000)throw Error('FC1 typechecker AST quota');
   if(ts.isIdentifier(n)&&!ts.isPropertyAccessExpression(n.parent))engineWitness(n,p);
   if(ts.isPropertyAccessExpression(n))engineWitness(n.name,p);
   if(ts.isImportDeclaration(n)&&ts.isStringLiteral(n.moduleSpecifier)){const c=n.importClause;edge(p,n,n.moduleSpecifier.text,'import',!!c?.isTypeOnly||!!(c?.namedBindings&&ts.isNamedImports(c.namedBindings)&&!c.name&&c.namedBindings.elements.length&&c.namedBindings.elements.every(e=>e.isTypeOnly)));}
   if(ts.isExportDeclaration(n)&&n.moduleSpecifier&&ts.isStringLiteral(n.moduleSpecifier))edge(p,n,n.moduleSpecifier.text,'import',!!n.isTypeOnly);
   if(ts.isImportEqualsDeclaration(n)&&ts.isExternalModuleReference(n.moduleReference)&&ts.isStringLiteral(n.moduleReference.expression))edge(p,n,n.moduleReference.expression.text,'require',!!n.isTypeOnly);
   if(ts.isCallExpression(n)&&(n.expression.kind===ts.SyntaxKind.ImportKeyword||ts.isIdentifier(n.expression)&&n.expression.text==='require')){
    if(n.arguments.length===1&&ts.isStringLiteral(n.arguments[0]))edge(p,n,n.arguments[0].text,n.expression.kind===ts.SyntaxKind.ImportKeyword?'import':'require');
    else issue('semantic-dynamic-import',p,loc(n),'Nonliteral import/require',true);
   }
   if(ts.isClassDeclaration(n)&&n.name){const classId=getClassId(n);if(classId){const sym=unalias(checker.getSymbolAtLocation(n.name)),interfaces=interfaceSet(checker.getTypeAtLocation(n));const row={id:classId,source:p,location:loc(n),interfaces:sorted([...interfaces].map(symbolKey).filter(Boolean)),abstract:!!n.modifiers?.some(m=>m.kind===ts.SyntaxKind.AbstractKeyword)};
    if(registry.has(classId)){issue('duplicate-semantic-class',p,loc(n),classId);registry.set(classId,null);}else registry.set(classId,row);
    if(sym)registrySymbols.set(sym,row);classNodes.push({row,interfaces,bases:baseSymbols(checker.getTypeAtLocation(n))});classes.push(row);
    for(const member of n.members??[])for(const d of ts.getDecorators(member)??[]){
     const call=d.expression;if(!ts.isCallExpression(call)||!engineNames(call.expression).includes('EventConverter'))continue;
     const arg=call.arguments[0];const property=arg&&ts.isObjectLiteralExpression(arg)&&arg.properties.find(x=>ts.isPropertyAssignment(x)&&x.name?.getText(f).replace(/['"]/g,'')==='id');
     const converterId=property&&ts.isStringLiteral(property.initializer)?property.initializer.text:null;
     if(!converterId||converterId.length>128||!ts.isMethodDeclaration(member)||!member.modifiers?.some(x=>x.kind===ts.SyntaxKind.StaticKeyword)){issue('invalid-converter-declaration',p,loc(member),'Explicit static converter ID required');continue;}
     const row={id:converterId,classId,source:p,location:loc(member)};converters.push(row);
     if(converterRegistry.has(converterId)){converterRegistry.set(converterId,null);issue('duplicate-converter-id',p,loc(member),converterId);}else converterRegistry.set(converterId,row);
    }
   }}
   ts.forEachChild(n,x=>{pending.push(x);});
  }
 }
 const derivedClasses=new Map();
 for(const c of classNodes){
  c.row.baseClassIds=sorted([...c.bases].map(sym=>registrySymbols.get(sym)).filter(Boolean).map(row=>row.id));
  for(const id of c.row.baseClassIds)if(!c.row.abstract&&registry.get(c.row.id)===c.row)(derivedClasses.get(id)??(derivedClasses.set(id,[]),derivedClasses.get(id))).push(c.row);
 }
 for(const f of program.getSourceFiles()){
  const p=id(f.fileName);if(!p||f.isDeclarationFile||!files.has(p)||!sourceFile(p))continue;
  const pending=[f];while(pending.length){const n=pending.pop();
   if(ts.isCallExpression(n)&&n.typeArguments?.length===1&&ts.isPropertyAccessExpression(n.expression)&&['getComponent','getComponents','getComponentInChildren','getComponentsInChildren','addComponent','getComponentByInterface','getComponentsByInterface'].includes(n.expression.name.text)){
    const method=unalias(checker.getSymbolAtLocation(n.expression.name));
    if(!method?.declarations?.some(d=>engineDeclarations.includes(id(d.getSourceFile().fileName)))){ts.forEachChild(n,x=>{pending.push(x);});continue;}
    const type=checker.getTypeAtLocation(n.typeArguments[0]),sym=type.getSymbol();
    const cls=registrySymbols.get(sym);let targetRows=[];
    if(cls&&registry.get(cls.id)===cls)targetRows=[...(!cls.abstract?[cls]:[]),...(derivedClasses.get(cls.id)??[])];
    else if(sym&&sym.flags&ts.SymbolFlags.Interface)targetRows=classNodes.filter(c=>!c.row.abstract&&registry.get(c.row.id)===c.row&&c.interfaces.has(sym)).map(c=>c.row);
    if(targetRows.length)generic.push({source:p,location:loc(n),type:symbolKey(sym)??sym?.name??'registered',targets:sorted(targetRows.map(r=>r.source)),classIds:sorted(targetRows.map(r=>r.id))});
    else issue('unresolved-generic-root',p,loc(n),'No verified registered concrete type',true);
   }ts.forEachChild(n,x=>{pending.push(x);});
  }
 }
 // Report semantic diagnostics; an unresolved or unsupported project is not
 // promoted to a qualified discovery result by lexical evidence.
 for(const d of ts.getPreEmitDiagnostics(program)){
  if(d.category!==ts.DiagnosticCategory.Error)continue;
  const p=d.file&&id(d.file.fileName);if(!p)continue;
  const point=d.file.getLineAndCharacterOfPosition(d.start??0);
  issue('typescript-diagnostic',p,(point.line+1)+':'+(point.character+1),'TS'+d.code+': '+ts.flattenDiagnosticMessageText(d.messageText,' '));
  if(issues.length>=1024)break;
 }
 for(const p of files.keys())if(/^node_modules\/(?:@[^/]+\/)?[^/]+\/package\.json$/.test(p)||p.includes('/node_modules/')&&p.endsWith('/package.json')){
  try{const q=JSON.parse(files.get(p).toString('utf8'));pkgRows.push({source:p,name:typeof q.name==='string'?q.name:'unknown',version:typeof q.version==='string'?q.version:'unknown'});}catch{issue('invalid-installed-package',p,'$','Malformed package.json');}
 }
 const stableIds=[];
 if(files.has('settings/interface-ids.json')){
  const data=require('./project-feature-plan.cjs').strictJson(files.get('settings/interface-ids.json').toString('utf8'),ts);
  const seen=new Set();if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length>4096)throw Error('Invalid persisted interface ID map');
  for(const [key,id] of Object.entries(data)){if(typeof id!=='string'||!/^if_[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)||seen.has(id)||key.length>700)throw Error('Invalid or duplicate persisted interface ID');seen.add(id);stableIds.push({key,id});}
 }
 for(const key of sorted(classes.flatMap(c=>c.interfaces)).filter(k=>k.startsWith('assets/')))if(!stableIds.some(x=>x.key===key))issue('interface-id-not-persisted',classes.find(c=>c.interfaces.includes(key)).source,'interface',key,true);
 const uniq=a=>[...new Map(a.map(x=>[JSON.stringify(x),x])).values()].sort((x,y)=>order(JSON.stringify(x),JSON.stringify(y)));
 return {issues:uniq(issues),symbols:uniq(symbols),classes:uniq(classes),edges:uniq(edges),generic:uniq(generic),converters:uniq(converters),interfaceIds:uniq(stableIds),packages:uniq(pkgRows),declarations,engineDeclarations,standardLibraries:[...libHashes].sort((a,b)=>order(a[0],b[0])).map(([name,sha256])=>({name,sha256})),registry,converterRegistry,derivedClasses};
}
module.exports={parsePolicy,analyzeSemantic,packageName,safe,sourceFile,decl};
