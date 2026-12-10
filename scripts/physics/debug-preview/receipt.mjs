// Trusted stable staging directory only, not a hostile filesystem scanner.
import {createHash} from 'node:crypto';
import {lstat,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const MAX_FILE=32*1024*1024,MAX_TOTAL=128*1024*1024,MAX_FILES=4096;
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
function validName(name){
    return typeof name==='string'&&name.length<=511&&!name.startsWith('__cocos_debug')
        &&name.split('/').every(part=>part!=='.'&&part!=='..'&&/^[A-Za-z0-9_.-]+$/.test(part));
}

export async function writePreviewReceipt(output,kind='physics-debug-2d-fixture'){
    assert.ok(['physics-debug-2d-fixture','physics-debug-2d-authored-native','physics-debug-2d-authored-continuous','physics-debug-2d-authored-playback'].includes(kind),'Invalid preview receipt kind');
    const raw=await readFile(resolve(output,'inventory.json'));
    assert.ok(raw.length<=3*1024*1024,'Inventory budget');
    const inventory=JSON.parse(raw.toString('utf8'));
    assert.ok(inventory.version===1&&Object.keys(inventory).length===2&&Array.isArray(inventory.files)
        &&inventory.files.length<=MAX_FILES&&inventory.files.includes('index.html'),'Invalid preview inventory');
    const assets=[],seen=new Set();
    let total=0;
    for(const name of inventory.files){
        assert.ok(validName(name)&&!seen.has(name),'Invalid receipt path');
        seen.add(name);
        const path=resolve(output,'assets',name);
        const info=await lstat(path);
        assert.ok(info.isFile()&&info.size<=MAX_FILE&&total+info.size<=MAX_TOTAL,'Receipt asset budget');
        const bytes=await readFile(path);
        assert.equal(bytes.length,info.size,'Staged asset changed');
        total+=bytes.length;
        assets.push({path:name,sha256:digest(bytes)});
    }
    if(kind!=='physics-debug-2d-fixture')assert.ok(seen.has('authored.scene'),'Missing authored scene');
    if(['physics-debug-2d-authored-continuous','physics-debug-2d-authored-playback'].includes(kind))
        assert.ok(seen.has('preview-clock.mjs'),'Missing continuous preview clock');
    if(kind==='physics-debug-2d-authored-playback'){
        assert.ok(seen.has('playback-peer.mjs')&&seen.has('config.json'),'Missing playback capability assets');
        assert.ok(assets.some(asset=>asset.path==='playback-peer.mjs'&&asset.sha256!==digest(Buffer.alloc(0)))
            &&assets.some(asset=>asset.path==='preview-clock.mjs'&&asset.sha256!==digest(Buffer.alloc(0))),'Empty playback capability module');
        const config=JSON.parse(await readFile(resolve(output,'assets/config.json'),'utf8'));
        assert.equal(config.mode,'continuous-playback','Playback config mode mismatch');
    }else assert.ok(!seen.has('playback-peer.mjs'),'Unexpected playback capability asset');
    const receipt={version:1,kind,inventory_sha256:digest(raw),assets};
    const bytes=JSON.stringify(receipt,null,2)+'\n';
    assert.ok(Buffer.byteLength(bytes)<=4*1024*1024,'Receipt metadata budget');
    await writeFile(resolve(output,'receipt.json'),bytes,{flag:'wx'});
}
