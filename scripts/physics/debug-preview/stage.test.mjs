// Lightweight CLI regression: exercise the actual producer without ccbuild,
// npm install, browser or a solver binary. Run from an unrelated directory.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,stat,mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {writePreviewReceipt} from './receipt.mjs';
import {readAuthoredInput} from './authored-input.mjs';
import {tmpdir} from 'node:os';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('./stage.mjs',import.meta.url));

test('compiled preview CLI resolves local packager independently of cwd',async()=>{
    const cwd=await mkdtemp(resolve(tmpdir(),'cocos-preview-cli-'));
    try{
        const run=args=>spawnSync(process.execPath,[script,...args],{
            cwd,encoding:'utf8',timeout:5000,maxBuffer:64*1024,
        });
        const missing=run([]);
        assert.ifError(missing.error);
        assert.equal(missing.status,1);
        assert.match(missing.stderr,/Usage: stage\.mjs/);
        assert.doesNotMatch(missing.stderr,/MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND/);
        const output=resolve(cwd,'new-output');
        const invalid=run([resolve(cwd,'missing-package'),'invalid-digest',output]);
        assert.ifError(invalid.error);
        assert.equal(invalid.status,1);
        assert.match(invalid.stderr,/Trusted manifest SHA-256 required/);
        assert.doesNotMatch(invalid.stderr,/MODULE_NOT_FOUND|ERR_MODULE_NOT_FOUND/);
        await assert.rejects(stat(output),{code:'ENOENT'});
        const invalidMode=run([resolve(cwd,'missing-package'),'invalid-digest',output,resolve(cwd,'native'),'--unknown']);
        assert.equal(invalidMode.status,1);
        assert.match(invalidMode.stderr,/Invalid authored preview mode/);
        await assert.rejects(stat(output),{code:'ENOENT'});
        const playback=run([resolve(cwd,'missing-package'),'invalid-digest',output,resolve(cwd,'native'),'--playback']);
        assert.equal(playback.status,1);
        assert.match(playback.stderr,/Trusted manifest SHA-256 required/);
        await assert.rejects(stat(output),{code:'ENOENT'});
    }finally{
        await rm(cwd,{recursive:true,force:true});
    }
});

test('receipt hashes exact inventory and asset bytes; refuses overwrite and incomplete stage',async()=>{
    const output=await mkdtemp(resolve(tmpdir(),'cocos-preview-receipt-'));
    try{
        const root=resolve(output,'assets');
        await mkdir(root);
        const html=Buffer.from('<html>preview</html>');
        const wasm=Buffer.from([0,97,115,109,1,0,0,0]);
        const raw=Buffer.from('{"version":1,"files":["index.html","solver.wasm"]}\n');
        await writeFile(resolve(root,'index.html'),html);
        await writeFile(resolve(root,'solver.wasm'),wasm);
        await writeFile(resolve(output,'inventory.json'),raw);
        const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
        await writePreviewReceipt(output);
        const file=resolve(output,'receipt.json');
        const actual=await readFile(file);
        assert.deepEqual(JSON.parse(actual),{version:1,kind:'physics-debug-2d-fixture',
            inventory_sha256:hash(raw),assets:[{path:'index.html',sha256:hash(html)},
                {path:'solver.wasm',sha256:hash(wasm)}]});
        await assert.rejects(writePreviewReceipt(output),{code:'EEXIST'});
        assert.deepEqual(await readFile(file),actual);
        await rm(file);
        await rm(resolve(root,'solver.wasm'));
        await assert.rejects(writePreviewReceipt(output),{code:'ENOENT'});
        await assert.rejects(stat(file),{code:'ENOENT'});
    }finally{await rm(output,{recursive:true,force:true});}
});

test('authored input is explicit native scene and verified solver settings',async()=>{
    const root=await mkdtemp(resolve(tmpdir(),'cocos-authored-preview-'));
    try{
        await mkdir(resolve(root,'scenes'));
        const scene=Buffer.from('[{"__type__":"cc.SceneAsset"}]');
        const digest='a'.repeat(64);
        const settings={physics:{backend2D:'cocos.box2d-v3-components',collisionMatrix:Object.fromEntries(Array.from({length:32},(_,i)=>[i,0])),
            box2DWasm:{baseUrl:'./physics/',expectedManifestSha256:digest,capacity:48,solverSubsteps:4,timeoutMs:30000}}};
        await writeFile(resolve(root,'scenes/current.cocos.scene'),scene);
        await writeFile(resolve(root,'physics-settings.json'),JSON.stringify(settings));
        const loaded=await readAuthoredInput(root,digest);
        assert.deepEqual(loaded.scene,scene);
        assert.equal(loaded.physics.box2DWasm.expectedManifestSha256,digest);
        assert.equal(loaded.physics.box2DWasm.baseUrl,undefined);
        await assert.rejects(readAuthoredInput(root,'b'.repeat(64)),/settings mismatch/);
        settings.physics.collisionMatrix[31]=-1;
        await writeFile(resolve(root,'physics-settings.json'),JSON.stringify(settings));
        await assert.rejects(readAuthoredInput(root,digest),/collision matrix/);
        await mkdir(resolve(root,'assets'));
        await writeFile(resolve(root,'assets/index.html'),'preview');
        await writeFile(resolve(root,'assets/authored.scene'),scene);
        await writeFile(resolve(root,'inventory.json'),JSON.stringify({version:1,files:['index.html','authored.scene']}));
        await writePreviewReceipt(root,'physics-debug-2d-authored-native');
        assert.equal(JSON.parse(await readFile(resolve(root,'receipt.json'))).kind,'physics-debug-2d-authored-native');
        await rm(resolve(root,'receipt.json'));
        await assert.rejects(writePreviewReceipt(root,'physics-debug-2d-authored-continuous'),/Missing continuous preview clock/);
        await writeFile(resolve(root,'assets/preview-clock.mjs'),'clock');
        await writeFile(resolve(root,'inventory.json'),JSON.stringify({version:1,files:['index.html','authored.scene','preview-clock.mjs']}));
        await writePreviewReceipt(root,'physics-debug-2d-authored-continuous');
        assert.equal(JSON.parse(await readFile(resolve(root,'receipt.json'))).kind,'physics-debug-2d-authored-continuous');
    }finally{await rm(root,{recursive:true,force:true});}
});


test('playback receipt is distinct and requires capability modules and matching config',async()=>{
    const output=await mkdtemp(resolve(tmpdir(),'cocos-playback-receipt-'));
    try{
        const root=resolve(output,'assets'),receipt=resolve(output,'receipt.json');
        await mkdir(root);
        const files=['index.html','authored.scene','preview-clock.mjs','config.json'];
        for(const name of files)await writeFile(resolve(root,name),'fixture');
        const inventory=()=>writeFile(resolve(output,'inventory.json'),JSON.stringify({version:1,files}));
        await inventory();
        const kind='physics-debug-2d-authored-playback';
        await assert.rejects(writePreviewReceipt(output,kind),/Missing playback capability/);
        files.push('playback-peer.mjs');await inventory();
        await writeFile(resolve(root,'playback-peer.mjs'),'');
        await assert.rejects(writePreviewReceipt(output,kind),/Empty playback capability/);
        await writeFile(resolve(root,'playback-peer.mjs'),'export {};');
        await writeFile(resolve(root,'config.json'),JSON.stringify({mode:'continuous'}));
        await assert.rejects(writePreviewReceipt(output,kind),/Playback config mode mismatch/);
        await assert.rejects(writePreviewReceipt(output,'physics-debug-2d-authored-continuous'),/Unexpected playback capability/);
        await assert.rejects(stat(receipt),{code:'ENOENT'});
        await writeFile(resolve(root,'config.json'),JSON.stringify({mode:'continuous-playback'}));
        await writePreviewReceipt(output,kind);
        assert.equal(JSON.parse(await readFile(receipt)).kind,kind);
    }finally{await rm(output,{recursive:true,force:true});}
});
