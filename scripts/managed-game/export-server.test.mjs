import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { loadExport,serveExport } from './export-server.mjs';
async function fixture(){
    const root=await mkdtemp(join(tmpdir(),'gd15-export-'));
    const files=['config.json','export-server.mjs','game-entry.mjs','index.html','resource-manifest.json','run-web.cmd','scene.json'].sort().map(path=>({path,bytes:1,sha256:createHash('sha256').update('x').digest('hex')}));
    for(const f of files)await writeFile(join(root,f.path),'x');
    await writeFile(join(root,'export-receipt.json'),JSON.stringify({version:1,target:'webgl2',files,total_bytes:files.length}));
    return root;
}
test('verified detached loopback listing; refuses tamper, extras and traversal',async()=>{
    const root=await fixture();let server;
    try{
        await assert.rejects(loadExport(root,'0'.repeat(64)),/changed since publication/);
        const boot=await serveExport(root);server=boot.server;
        assert.equal(await (await fetch(boot.url)).text(),'x');
        assert.equal((await fetch(boot.url+'%2e%2e%2findex.html')).status,404);
        assert.equal((await fetch(boot.url+'run-web.cmd')).status,404);
        assert.equal((await fetch(boot.url,{method:'POST'})).status,404);
        const {request}=await import('node:http');
        const foreign=await new Promise((resolve,reject)=>{const r=request(boot.url,{headers:{Host:'example.invalid'}},res=>{res.resume();resolve(res.statusCode)});r.on('error',reject);r.end();});
        assert.equal(foreign,404);
        await writeFile(join(root,'index.html'),'y');
        assert.equal(await (await fetch(boot.url)).text(),'x');
        await assert.rejects(loadExport(root),/receipt mismatch/);
        await writeFile(join(root,'index.html'),'x');
        await writeFile(join(root,'extra.txt'),'x');
        await assert.rejects(loadExport(root),/Unexpected/);
    }finally{if(server)await new Promise(ok=>server.close(ok));await rm(root,{recursive:true,force:true});}
});
