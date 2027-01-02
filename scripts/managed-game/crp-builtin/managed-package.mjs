import { createHash } from 'node:crypto';
import { copyFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildBuiltin } from './package.mjs';
import { compileLayout } from './layout.mjs';
import { opaqueDescriptors, opaqueEffect } from './opaque-effect.mjs';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// The forward queue needs the Engine Camera and model descriptor sets even
// when a Camera only clears. No synthetic shader or test mesh goes to Play.
function forwardLayout() {
    const program = 'managed/forward-layout';
    return { name: program, techniques: [{ passes: [{ program, phase: 'default' }] }],
        shaders: [{ name: program, descriptors: opaqueDescriptors() }] };
}

export async function stageCameraPipeline(output, mesh = false, extraEffects = []) {
    const { effects, builtin } = await buildBuiltin();
    if (mesh) effects.push(opaqueEffect('managed/opaque-vertex-color'));
    effects.push(...extraEffects);
    const layout = compileLayout(mesh ? effects : [...effects, forwardLayout()]);
    const metadata = JSON.stringify(effects);
    const identity = { version: 1, effectsSha256: digest(metadata), layoutSha256: digest(layout) };
    for (const [path, bytes] of [
        ['builtin.mjs', builtin], ['effects.json', metadata], ['effect-settings.bin', layout],
        ['builtin-meta.json', JSON.stringify(identity)],
    ]) await writeFile(join(output, path), bytes, { flag: 'wx' });
    for (const path of ['builtin-runtime.mjs', 'camera-pipeline.mjs']) {
        await copyFile(new URL(path, import.meta.url), join(output, path));
    }
}
