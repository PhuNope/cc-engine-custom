// Lightweight CLI regression: exercise the actual producer without ccbuild,
// npm install, browser or a solver binary. Run from an unrelated directory.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtemp,rm,stat} from 'node:fs/promises';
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
