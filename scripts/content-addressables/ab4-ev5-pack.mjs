import {readFile,writeFile,mkdir,lstat} from 'node:fs/promises';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadExport} from '../managed-game/export-server.mjs';
import {fixtureRequest} from './ab2-demo.mjs';
import {admitExport,stagePackage} from './ab2-package.mjs';
import {appendNativeImports} from './ab4-native-pack.mjs';
import {hash,canonical,check} from './ab2-archive.mjs';
// Read already-exported native EV5 package, exact independently pinned
// manifest. No execution or registry rewriting on the host.
export async function packEV5(source,sourcePin,ev5,ev5Pin,out){
 const raw=await readFile(join(ev5,'manifest.json'));check(hash(raw)===ev5Pin&&raw.length<=8*1024*1024,'AB4 EV5 manifest pin');
 const m=JSON.parse(raw),files=new Map(m.artifacts.map(f=>[f.path,f]));
 check(m.version===1&&m.abi==='cocos-native-event-production-v1'&&m.assets.length<=4096&&files.size===m.artifacts.length,'AB4 EV5 manifest ABI');
 const sealed=await loadExport(source,sourcePin),request=fixtureRequest(sealed,'pack-all'),admission=admitExport(sealed,request);
 const importDir=join(out,'imports');await mkdir(importDir,{recursive:true});const assets=[];
 for(const a of m.assets){
    check(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(a.uuid)&&a.path==='import/'+a.uuid.slice(0,2)+'/'+a.uuid+'.json','AB4 EV5 UUID/path');
    const f=files.get(a.path),path=join(ev5,a.path),st=await lstat(path);check(f&&st.isFile()&&!st.isSymbolicLink()&&st.size===f.bytes&&f.bytes<=32*1024*1024,'AB4 EV5 native table size');
    const bytes=await readFile(path);check(hash(bytes)===f.sha256,'AB4 EV5 imported object changed');
    const table=JSON.parse(bytes),deps=new Set();
    function visit(v,depth=0){check(depth<=64,'AB4 EV5 depth');if(!v||typeof v!=='object')return;if(Object.hasOwn(v,'__uuid__'))deps.add(v.__uuid__);Object.values(v).forEach(x=>visit(x,depth+1));}
    visit(table);assets.push({uuid:a.uuid,classId:a.classId,address:'ev5/'+a.uuid,bundleId:'main',labels:['ev5'],bytes:f.bytes,sha256:f.sha256,dependencies:[...deps].sort()});await writeFile(join(importDir,a.uuid+'.json'),bytes,{flag:'wx'});
 }
 const manifest=canonical({version:1,assets});await writeFile(join(importDir,'native-imports.json'),manifest,{flag:'wx'});await appendNativeImports(admission,importDir,hash(manifest));
 const p=await stagePackage(join(out,'package'),admission);await writeFile(join(out,'report.json'),canonical({version:1,ev5ManifestSha256:ev5Pin,archivePin:p.receiptSha256,assets:assets.length}));return p;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){try{const args=process.argv.slice(2);check(args.length===5&&[args[0],args[2],args[4]].every(isAbsolute),'AB4 EV5 packing arguments');console.log(JSON.stringify(await packEV5(...args)));}catch(e){console.error(e.message);process.exitCode=1;}}
