import {lstat,realpath,readdir} from 'node:fs/promises';
import {resolve,relative,join,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import {readBounded} from './bounded-input.mjs';
import model from './project-feature-plan.cjs';
const {inspectProject,assertSameSnapshot,MAX_FILES,MAX_TOTAL,MAX_FILE,settings}=model;
const require=createRequire(import.meta.url);
const order=(a,b)=>a<b?-1:a>b?1:0;
const cwd=process.argv[2],compiler=process.argv[3],target=process.argv[4]??'web-webgl2';
if(!cwd||!compiler||process.argv.length>5||!resolve(compiler)||!resolve(cwd))throw Error('Usage: node plan-project-cli.mjs <project-directory> <trusted absolute TypeScript module> [target]');
if(!/^([A-Za-z]:[\\/]|\/)/.test(compiler))throw Error('TypeScript path must be trusted and absolute');
const ts=require(resolve(compiler));
const root=await realpath(resolve(cwd));
const fileToken=path=>relative(root,path).split(sep).join('/');
async function plain(path,kind){
 const meta=await lstat(path,{bigint:true});
 if(meta.isSymbolicLink()||await realpath(path)!==path||(kind==='directory'?!meta.isDirectory():!meta.isFile()))throw Error('Nonplain project input: '+fileToken(path));
 return meta;
}
async function capture(){
 const files=[], excluded=[],directories=[];
 const pending=[join(root,'assets')];let total=0,visited=0;
 async function file(abs){
  const meta=await plain(abs,'file');
  if(++visited>MAX_FILES||meta.size>BigInt(MAX_FILE)||(total+=Number(meta.size))>MAX_TOTAL)throw Error('Project input byte/file quota exceeded: '+fileToken(abs));
  const bytes=meta.size===0n?Buffer.alloc(0):await readBounded(abs,MAX_FILE,abs);
  // Empty file still bound to plain path/stat; second full scan checks bytes and inventory.
  if(meta.size===0n&&(await plain(abs,'file')).size!==0n)throw Error('Empty input changed');
  files.push({path:fileToken(abs),bytes});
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
 files.sort((a,b)=>order(a.path,b.path));excluded.sort(order);directories.sort(order);
 return {files,excluded,directories,target};
}
const snapshot=await capture();
const report=inspectProject(snapshot,ts);
// Detect a modified directory inventory, preserve policy or asset byte before
// releasing the report. No writes, no publication/authorization.
const second=await capture();
assertSameSnapshot(snapshot,second);
process.stdout.write(JSON.stringify(report)+'\n');
