// Explicit cross-repo qualification: never compile a substitute fixture.
import test from 'node:test';
import assert from 'node:assert/strict';
import { isAbsolute } from 'node:path';
import { qualifyBoot } from './boot-oracle.mjs';

test('actual detached Rust-authored Camera artifact boots and submits renders', async () => {
    const assetsPath = process.env.COCOS_AUTHORED_CAMERA_ASSETS;
    const sceneSha256 = process.env.COCOS_AUTHORED_CAMERA_SCENE_SHA256;
    assert.ok(assetsPath && isAbsolute(assetsPath), 'Required absolute authored Camera assets');
    assert.match(sceneSha256 || '', /^[a-f0-9]{64}$/, 'Required authored scene SHA-256');
    await qualifyBoot(true, { assetsPath, sceneSha256 });
});
