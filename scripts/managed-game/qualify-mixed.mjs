// CI-only paired check. Rust supplies the verified original scene and receipt.
import assert from 'node:assert/strict';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import png from 'pngjs';
import { qualifyBoot, snapshot } from './boot-oracle.mjs';
import { artifactIdentity } from './artifact-identity.mjs';
import { mixedVariant } from './crp-builtin/mixed-cases.mjs';

const [, , assetsPath, receiptSha256, sceneSha256] = process.argv;
assert.equal(process.argv.length, 5);
process.env.COCOS_MANAGED_GAME_CHROME = process.env.COCOS_TEST_CHROME;

// Independent straight-alpha prediction. The stencil writer is also a base
// Sprite with alpha 1/255, within the tolerance for framebuffer rounding.
const clear = [18, 32, 58], mesh = [54, 113, 182];
const blend = (src, dst) => src.map((v, i) => (128 * v + 127 * dst[i]) / 255);
const stripe = dst => blend([80, 164, 248], dst);
const override = dst => stripe(blend([255, 146, 38], dst));

function verifyFrame(bytes, mode) {
    const { width, height, data } = png.PNG.sync.read(bytes);
    function check(x, y, expected) {
        const i = 4 * (Math.floor(height / 2 - height * y / 20) * width + Math.floor(width / 2 + height * x / 20));
        const actual = [...data.subarray(i, i + 3)];
        assert.ok(expected.every((v, j) => Math.abs(v - actual[j]) <= 2),
            mode + ' (' + x + ', ' + y + ') expected ' + expected.map(Math.round) + ', got ' + actual);
    }
    check(0, 0, mesh);
    check(0, 8, clear);
    for (const y of [0.9, -0.9]) {
        const after = mode === 'reverse' ? y > 0 : y < 0;
        check(0, y, mode !== 'base' && after ? override(mesh) : stripe(mesh));
        for (const side of [-1, 1]) {
            check(side * 5, y, mode === 'base' ? stripe(clear) : override(clear));
            check(side * 8, y, mode === 'unmasked' ? override(clear) : stripe(clear));
        }
    }
}

async function run(path, identity, mode) {
    const camera = { ...identity, assetsPath: path, genericCamera: true };
    let initial = false;
    await qualifyBoot(true, camera, async (live, pause, _terminate, capture) => {
        assert.ok(await live() > 0);
        assert.ok(initial);
        verifyFrame(await capture(), mode);
        await pause();
    }, undefined, { editorCI: true, editorFrame: bytes => {
        verifyFrame(bytes, mode);
        initial = true;
    } });
}

await run(assetsPath, { receiptSha256, sceneSha256 }, 'original');
// Negative controls use disposable copies with their own identities.
const root = await mkdtemp(join(tmpdir(), 'mixed-controls-'));
try {
    const scene = await readFile(join(assetsPath, 'scene.json'));
    await cp(assetsPath, root, { recursive: true });
    for (const mode of ['reverse', 'unmasked', 'base']) {
        await writeFile(join(root, 'scene.json'), mixedVariant(scene, mode));
        await run(root, artifactIdentity(await snapshot(root)), mode);
    }
} finally {
    await rm(root, { recursive: true, force: true });
}

// Optional local preview. Require a new directory, leaving existing files intact.
const output = process.env.COCOS_MIXED_DEMO_DIR;
if (output) {
    await mkdir(output);
    await cp(assetsPath, join(output, 'assets'), { recursive: true });
    for (const name of ['mixed.html', 'serve-mixed.mjs', 'mixed-cases.mjs', 'serve.mjs']) {
        await cp(new URL('./crp-builtin/' + name, import.meta.url), join(output, name));
    }
    await cp(new URL('../../LICENSE.md', import.meta.url), join(output, 'LICENSE.md'));
}
