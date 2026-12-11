// CI/development fixture producer. Explicit trusted inputs; never a game
// release packager or an arbitrary project directory scanner.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve,relative,sep} from 'node:path';
import {mkdir,readdir,lstat,readFile,writeFile,rm,copyFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {writePreviewReceipt} from './receipt.mjs';
import {readAuthoredInput} from './authored-input.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const engine=resolve(here,'../../..');
const require=createRequire(resolve(engine,'package.json'));
// Local tooling is relative to this script, not the root package.json.
const {verifyPackage}=require(resolve(here,'../package-box2d-wasm.cjs'));
const MAX_FILE=32*1024*1024,MAX_TOTAL=128*1024*1024,MAX_FILES=4096;
function validName(name){
    return name.length<=511&&name.split('/').every(part=>part!=='.'&&part!=='..'&&/^[A-Za-z0-9_.-]+$/.test(part))
        &&!name.startsWith('__cocos_debug');
}
async function inventory(root){
    const names=[];let total=0;
    async function visit(dir){
        for(const entry of await readdir(dir,{withFileTypes:true})){
            const file=resolve(dir,entry.name),name=relative(root,file).split(sep).join('/');
            assert.ok(validName(name),'Invalid staged asset path');
            const info=await lstat(file);
            if(info.isDirectory()){await visit(file);continue;}
            assert.ok(info.isFile()&&info.size<=MAX_FILE,'Invalid staged asset file');
            total+=info.size;names.push(name);
            assert.ok(total<=MAX_TOTAL&&names.length<=MAX_FILES,'Staged asset budget exceeded');
        }
    }
    await visit(root);
    return names.sort();
}
async function stage(packageRoot,digest,output,authoredExport,mode){
    const {files}=verifyPackage(packageRoot,digest);
    // verifyPackage authenticates the raw manifest; recheck the copy below
    // against the independently supplied digest before staging it.
    const raw=await readFile(resolve(packageRoot,'manifest.json'));
    const {createHash}=await import('node:crypto');
    assert.equal(createHash('sha256').update(raw).digest('hex'),digest);
    files.set('manifest.json',raw);
    const authored=authoredExport?await readAuthoredInput(authoredExport,digest):null;
    await mkdir(output); // never overwrite an existing directory
    try{
        const root=resolve(output,'assets'),out=resolve(root,'engine');
        await mkdir(root);
        const {buildEngine}=require('@cocos/ccbuild');
        const build=await buildEngine({engine,out,moduleFormat:'esm',mode:'BUILD',platform:'HTML5',
            features:['base','2d','ui','gfx-webgl','legacy-pipeline','physics-2d-framework'],
            split:false,compress:false,sourceMap:false});
        assert.ok(!build.hasCriticalWarns,'Engine compile critical warnings');
        const url=name=>{
            const clean=name.replace(/^\.\//,'');
            assert.ok(validName(clean),'Invalid compiled module path');
            return '/engine/'+clean;
        };
        const entry=url(build.exports?.cc||'cc.js');
        const aliases=Object.fromEntries(Object.entries(build.chunkAliases||{}).map(([k,v])=>[k,url(v)]));
        const html='<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer"><body>'
            +'<div id="GameDiv"><div id="Cocos3dGameContainer"><canvas id="GameCanvas" width="640" height="480"></canvas></div></div>'
            +'<script type="importmap">'+JSON.stringify({imports:aliases}).replace(/</g,'\\u003c')+'</script>'
            +'<script type="module" src="/browser.mjs"></script>';
        await mkdir(resolve(root,'solver'));
        for(const [name,bytes] of files)await writeFile(resolve(root,'solver',name),bytes,{flag:'wx'});
        await writeFile(resolve(root,'index.html'),html,{flag:'wx'});
        const config=authored?{entry,physics:authored.physics,...(mode?{mode}:{})}:{entry,manifestSha256:digest};
        await writeFile(resolve(root,'config.json'),JSON.stringify(config),{flag:'wx'});
        if(authored)await writeFile(resolve(root,'authored.scene'),authored.scene,{flag:'wx'});
        await copyFile(resolve(here,authored?'authored-browser.mjs':'browser.mjs'),resolve(root,'browser.mjs'));
        if(authored){
            await copyFile(resolve(here,'preview-clock.mjs'),resolve(root,'preview-clock.mjs'));
            await copyFile(resolve(here,'preview-shutdown.mjs'),resolve(root,'preview-shutdown.mjs'));
        }
        if(mode==='continuous-playback')await copyFile(resolve(here,'playback-peer.mjs'),resolve(root,'playback-peer.mjs'));
        const names=await inventory(root);
        assert.ok(names.includes(entry.slice(1))&&Object.values(aliases).every(v=>names.includes(v.slice(1))),'Missing compiled module');
        await writeFile(resolve(output,'inventory.json'),JSON.stringify({version:1,files:names},null,2)+'\n',{flag:'wx'});
        await writePreviewReceipt(output,mode==='continuous-playback'?'physics-debug-2d-authored-playback':mode==='continuous'?'physics-debug-2d-authored-continuous':authored?'physics-debug-2d-authored-native':'physics-debug-2d-fixture'); // completion metadata written last
    }catch(error){await rm(output,{recursive:true,force:true});throw error;}
}
const [packageRoot,digest,output,authoredExport,mode]=process.argv.slice(2);
assert.ok([5,6,7].includes(process.argv.length),'Usage: stage.mjs <verified-package> <trusted-digest> <new-output> [native-export-dir [--continuous|--playback]]');
assert.ok(mode===undefined||(['--continuous','--playback'].includes(mode)&&authoredExport),'Invalid authored preview mode');
await stage(resolve(packageRoot),digest,resolve(output),authoredExport?resolve(authoredExport):null,
    mode==='--playback'?'continuous-playback':mode==='--continuous'?'continuous':undefined);
