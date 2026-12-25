// Real boot of the staged *cold-reopened* Rust scene; never run viewer controls.
import assert from 'node:assert/strict';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import png from 'pngjs';
import { qualifyBoot } from './boot-oracle.mjs';
import { verifySavedLayoutPixels } from './saved-layout-pixels.mjs';

assert.equal(process.argv.length, 5);
const [, , assetsPath, receiptSha256, sceneSha256] = process.argv;
const table = JSON.parse(await readFile(join(assetsPath, 'scene.json'), 'utf8'));
assert.equal(table[1]._id, '5e747522-2bfb-b29f-7c7b-68e0816f4e78');
const bindings = table[0].meshV2.bindings;
assert.equal(bindings.length, 3);
const expected = [
    ['Left','5e747022-2bfb-aa20-817b-70bf816f56f7',-9.25,2,0],
    ['Center','5e747222-2bfb-ad86-837b-73e5816f5a5d',1.5,-2,0],
    ['Right','5e747c22-2bfb-be84-757b-5ddb816f4293',90,0,0],
];
assert.equal(table[0].meshV2.meshes.length, 1);
assert.equal(table[0].meshV2.materials.length, 2);
for (const [i, binding] of bindings.entries()) {
    const item = table[table[1]._children[binding.child].__id__];
    assert.deepEqual([item._name,item._id,item._lpos.x,item._lpos.y,item._lpos.z],expected[i]);
}
process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;
let first, last, initialPixels, livePixels, director;
function verify(bytes) {
    const { width, height, data } = png.PNG.sync.read(bytes);
    return verifySavedLayoutPixels(width, height, data);
}
const shutdown = await qualifyBoot(true, {assetsPath, receiptSha256, sceneSha256, genericCamera:true},
    async (live, pause, _terminate, capture) => {
        assert.ok(first);
        director = await live();
        assert.ok(director > 0);
        last = await capture();
        livePixels = verify(last);
        await pause();
    }, undefined, {editorCI:true, editorFrame:bytes => {
        first=bytes; initialPixels=verify(bytes);
    }});
assert.equal(shutdown.chromiumShutdown, 'graceful');
assert.equal(shutdown.cleanExit, true);
const report = { phase:'verified', receiptSha256, sceneSha256, owners:expected,
    director, initialPixels, livePixels, shutdown, pauseAndClose:true };
console.log(JSON.stringify(report));
const output = process.env.COCOS_SAVED_LAYOUT_DEMO_DIR;
if (output) {
    // A new destination only, preserving the verified artifact untouched.
    await mkdir(output);
    await cp(assetsPath,join(output,'assets'),{recursive:true});
    await writeFile(join(output,'Initial.png'),first);
    await writeFile(join(output,'Live.png'),last);
    await writeFile(join(output,'Verification.json'),JSON.stringify(report,null,2)+'\n');
}
