import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {verifyBuild,stageBuild,serveBuild} from './ab5-build.mjs';
test('AB5 output and receipt admission fail closed',async t=>{
 const root=await mkdtemp(join(tmpdir(),'ab5-'));t.after(()=>rm(root,{recursive:true,force:true}));const out=join(root,'out');await mkdir(out);await writeFile(join(out,'user.txt'),'keep');
 await assert.rejects(stageBuild({source:root,sourcePin:'a'.repeat(64),requestPath:join(root,'req'),output:out,action:'player'}),/overlap/);
 await assert.rejects(verifyBuild(out,'notsha'),/report pin/);await assert.rejects(serveBuild(out,'a'.repeat(64)));
});
