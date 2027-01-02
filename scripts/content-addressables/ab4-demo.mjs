// Qualification fixture: actual sealed managed scene and separately generated
// native import tables (not pretending raw Editor source is a native import).
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join,resolve,isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadExport} from '../managed-game/export-server.mjs';
import {fixtureRequest} from './ab2-demo.mjs';
import {admitExport,stagePackage} from './ab2-package.mjs';
import {appendNativeImports} from './ab4-native-pack.mjs';
import {stagePlayer,verifyPlayer} from './ab4-player.mjs';
import assert from 'node:assert/strict';
import {canonical,hash,check} from './ab2-archive.mjs';
const id=i=>'ab400000-0000-4000-8000-'+String(i).padStart(12,'0');
export async function fixtureImports(sealed,root,bundles){
 await mkdir(root,{recursive:true});
 const shared=bundles.includes('optional-ui')?'optional-ui':'main',other=bundles.includes('optional-level')?'optional-level':'main';
 const scene=JSON.parse(sealed.files.get('scene.json'));scene[0]._name='AB4 Native Scene';scene[1]._name='AB4 Native Scene';
 // Native table fixture is deliberately detached from the baked managed game.
 // Strip managed extensions: direct native AssetManager must not interpret
 // those authoring packets as Cocos-native component fields.
 for(const k of ['meshV1','meshV2','meshV3','audioV1','systemsV1','animationV1','spriteV1','spriteV2','spriteV3','spritePassV1','rendererFeaturesV1'])delete scene[0][k];
 const node=structuredClone(scene.find(x=>x.__type__==='cc.Node'));check(node,'AB4 native fixture node');
 Object.assign(node,{_name:'AB4 prefab instance',_parent:null,_children:[],_components:[],_prefab:null,_id:'ab4-prefab'});
 const refs={__uuid__:id(1),__expectedType__:'cc.JsonAsset'};
 const tables=[
  {uuid:id(1),bundleId:shared,address:'ab4/shared',classId:'cc.JsonAsset',dependencies:[],table:[{__type__:'cc.JsonAsset',_name:'Shared',_native:'',json:{score:42}}]},
  {uuid:id(2),bundleId:other,address:'ab4/level-config',classId:'cc.JsonAsset',dependencies:[id(1)],table:[{__type__:'cc.JsonAsset',_name:'Level',_native:'',json:{shared:refs}}]},
  {uuid:id(3),bundleId:other,address:'ab4/prefab',classId:'cc.Prefab',dependencies:[],table:[{__type__:'cc.Prefab',_name:'AB4 prefab',_native:'',data:{__id__:1}},node]},
  {uuid:id(4),bundleId:other,address:'ab4/scene',classId:'cc.SceneAsset',dependencies:[],table:scene},
  {uuid:id(5),bundleId:'main',address:'ab4/ui-config',classId:'cc.JsonAsset',dependencies:[id(1)],table:[{__type__:'cc.JsonAsset',_name:'UI',_native:'',json:{shared:refs}}]},
  {uuid:id(6),bundleId:shared,address:'ab4/texture',classId:'cc.Texture2D',format:'rgba8',dependencies:[],table:{version:1,width:2,height:2,pixelsHex:'ff6020ff20c0ffff20ff60ffffe000ff'}},
  {uuid:id(7),bundleId:other,address:'ab4/material',classId:'cc.Material',format:'material-v1',dependencies:[],table:{version:1,effectName:'pipeline/copy-pass',technique:0}},
 ];
 // main boot must not require extra bundles just for the demonstration: main
 // consumer is moved to other group if cross-bundle would defeat on-demand.
 tables[4].bundleId=other;
 const assets=[];
 for(const {table,...a} of tables){const b=canonical(table);await writeFile(join(root,a.uuid+'.json'),b);assets.push({...a,labels:['ab4-demo'],bytes:b.length,sha256:hash(b)});}
 const raw=canonical({version:1,assets});await writeFile(join(root,'native-imports.json'),raw);return hash(raw);
}
export async function demo(source,sourcePin,out){
 const sealed=await loadExport(source,sourcePin);await mkdir(out,{recursive:true});
 const results=[];
 for(const mode of ['per-bundle','pack-all','custom']){
    const req=fixtureRequest(sealed,mode),admission=admitExport(sealed,req);
    // Use conventional actual class-table test data only in the demo; normal
    // stage command accepts the unchanged AB2 archives with no test assets.
    const root=join(out,'native-'+mode),nativePin=await fixtureImports(sealed,root,admission.catalog.bundles.map(x=>x.id));
    await appendNativeImports(admission,root,nativePin);
    const pack=join(out,'archive-'+mode),r=await stagePackage(pack,admission);
    const player=join(out,mode),p=await stagePlayer(source,sourcePin,pack,r.receiptSha256,player);
    await assert.rejects(stagePlayer(source,sourcePin,pack,r.receiptSha256,player),/already exists/);
    await assert.rejects(verifyPlayer(player,'0'.repeat(64)),/receipt pin/);
    await writeFile(join(player,'scene.json'),Buffer.from('loose payload'));
    await assert.rejects(verifyPlayer(player,p.pin),/loose or missing inventory/);
    const {unlink}=await import('node:fs/promises');await unlink(join(player,'scene.json'));await verifyPlayer(player,p.pin);
    const archiveFile=join(player,'content',r.catalog.archives[0].alias),good=await readFile(archiveFile),bad=Buffer.from(good);bad[bad.length-1]^=1;await writeFile(archiveFile,bad);
    await assert.rejects(verifyPlayer(player,p.pin),/file changed/);await writeFile(archiveFile,good);await verifyPlayer(player,p.pin);
    results.push({mode,playerPin:p.pin,archivePin:r.receiptSha256,archiveBytes:r.summary.archiveBytes,archives:r.summary.archives,nativeImportPin:nativePin});
 }
 const report={version:1,sourceReceiptSha256:sourcePin,scope:'archived-managed-player-with-explicit-native-import-fixture',results};
 await writeFile(join(out,'report.json'),canonical(report));console.log(JSON.stringify(report));return report;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{const [source,pin,out]=process.argv.slice(2);check(process.argv.length===5&&isAbsolute(source)&&isAbsolute(out),'AB4 demo <source> <source pin> <out>');await demo(source,pin,out);}catch(e){console.error(e.stack);process.exitCode=1;}
}
