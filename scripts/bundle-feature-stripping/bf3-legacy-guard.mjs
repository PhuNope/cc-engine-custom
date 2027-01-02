// BF3 managed package is not a legacy executable script/package loader.
// Only four existing Cocos core computed imports may be disabled, and only
// when actual compiler source-map provenance resolves the exact source call.
// All other computed, native and external imports remain rejected.
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {dirname,resolve,relative,sep} from 'node:path';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url);
const {TraceMap,originalPositionFor}=require('@jridgewell/trace-mapping');
const hash=b=>createHash('sha256').update(b).digest('hex');
const known=new Map([
 ['cocos/asset/asset-manager/factory.ts',new Set(['import(`virtual:///prerequisite-imports/${bundle.name}`)'])],
 ['cocos/core/settings.ts',new Set(['import(settingsModule)'])],
 ['cocos/game/game.ts',new Set(['import(pack)','import(bundleName)'])]
]);
const replacement='globalThis.Promise.reject(new globalThis.Error("BF3 legacy executable import disabled; verified BF4 admission required"))';
const check=(v,m)=>{if(!v)throw Error('BF3 '+m)};
function normal(root,file,source){if(!source||typeof source!=='string'||source.includes('\0'))return null;const p=resolve(dirname(file),source),r=relative(root,p).split(sep).join('/');return r.startsWith('../')?null:r;}
export function disableLegacyImports(ts,{engine,absolute,path,code,map,sourcePins}){
 const trace=new TraceMap(map),sf=ts.createSourceFile(path,code,ts.ScriptTarget.Latest,true,ts.ScriptKind.JS),matches=[],sourceCache=new Map();
 check(!sf.parseDiagnostics.length,'invalid emitted source '+path);
 function originals(src){
  if(sourceCache.has(src))return sourceCache.get(src);
  const allowed=known.get(src);if(!allowed)return [];
  const raw=Buffer.from(readFileSync(resolve(engine,src),'utf8').replace(/\r\n/g,'\n'));
  check(sourcePins.get(src)===hash(raw),'legacy import source hash changed '+src);
  const parsed=ts.createSourceFile(src,raw.toString('utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TS),rows=[];
  function visit(n){if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword&&allowed.has(n.getText(parsed).replace(/\r\n/g,'\n'))){
   const start=parsed.getLineAndCharacterOfPosition(n.getStart(parsed)),end=parsed.getLineAndCharacterOfPosition(n.end);
   rows.push({source:src,sourceSha256:hash(raw),originalExpression:n.getText(parsed),start,end});
  }ts.forEachChild(n,visit);}visit(parsed);sourceCache.set(src,rows);return rows;
 }
 function guard(n){
  const positions=[n.getStart(sf),n.expression.getStart(sf),n.arguments[0]?.getStart(sf),Math.max(n.getStart(sf),n.end-1)].filter(Number.isInteger);
  let found=null;
  for(const p of positions){
   const l=sf.getLineAndCharacterOfPosition(p),o=originalPositionFor(trace,{line:l.line+1,column:l.character});
   const src=normal(engine,absolute,o.source);if(!src||!known.has(src)||o.line==null||o.column==null)continue;
   const line=o.line-1,col=o.column;
   const valid=originals(src).find(x=>(line>x.start.line||line===x.start.line&&col>=x.start.character)&&(line<x.end.line||line===x.end.line&&col<=x.end.character));
   if(valid){found=valid;break;}
  }
  check(found,'unreviewed computed executable import '+path+' '+n.getText(sf).slice(0,150));
  matches.push({start:n.getStart(sf),end:n.end,source:found.source,sourceSha256:found.sourceSha256,line:found.start.line+1,expressionSha256:hash(found.originalExpression),replacementSha256:hash(replacement)});
 }
 function walk(n){if(ts.isCallExpression(n)&&n.expression.kind===ts.SyntaxKind.ImportKeyword&&!(n.arguments.length===1&&ts.isStringLiteralLike(n.arguments[0])))guard(n);ts.forEachChild(n,walk);}
 walk(sf);
 let output=code;for(const m of matches.sort((a,b)=>b.start-a.start))output=output.slice(0,m.start)+replacement+output.slice(m.end);
 return {code:output,guards:matches.sort((a,b)=>a.start-b.start).map(({start,end,...m})=>({path,...m}))};
}
