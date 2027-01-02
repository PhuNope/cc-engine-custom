import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtemp,mkdir,rm,writeFile,readFile} from 'node:fs/promises';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {migrateLoose,verifyMigration} from './ab8-migrate.mjs';
test('AB8 migration never overwrites unrelated destination or accepts unpinned source',async t=>{
 const root=await mkdtemp(join(tmpdir(),'ab8-migrate-'));t.after(()=>rm(root,{recursive:true,force:true}));const source=join(root,'source'),out=join(root,'output');await mkdir(source);await mkdir(out);await writeFile(join(out,'user.txt'),'keep');await writeFile(join(root,'request.json'),'{}');
 await assert.rejects(migrateLoose({source,sourcePin:'invalid',requestPath:join(root,'request.json'),output:out}),/exact source pin/);
 await assert.rejects(verifyMigration(out,'invalid'),/independent migration pin/);
 await assert.rejects(migrateLoose({source,sourcePin:'a'.repeat(64),requestPath:join(root,'request.json'),output:join(source,'child')}));assert.equal(await readFile(join(out,'user.txt'),'utf8'),'keep');
});
