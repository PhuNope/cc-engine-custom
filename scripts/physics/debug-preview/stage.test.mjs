// Lightweight CLI regression: exercise the actual producer without ccbuild,
// npm install, browser or a solver binary. Run from an unrelated directory.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,stat,mkdir,writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {writePreviewReceipt} from './receipt.mjs';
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
