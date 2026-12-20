// Build host for the Engine's editor-only graph compiler. No browser globals,
// require hooks, game scripts, or changes to the player module.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path/posix';
import { compileFunction } from 'node:vm';
import ts from 'typescript';

const sources = new URL('../../../cocos/', import.meta.url);
const modules = new Map([
    ['internal:constants', { HTML5: true, COCOS_RUNTIME: false, EDITOR: false }],
    ['core', { assert, error: assert.fail, warn: assert.fail, cclegacy: {} }],
    ['core/platform/debug', { logID: assert.fail }],
]);
const aliases = new Map([['gfx', 'gfx/base/define'], ['core/memop', 'core/memop/recycle-pool']]);
const allowed = new Set([
    'core/data/gc-object', 'core/data/garbage-collection', 'gfx/base/define',
    'core/memop/recycle-pool', 'core/memop/scalable-container', 'core/utils/array', 'rendering/define',
    ...['types', 'types-names', 'graph', 'layout-graph', 'layout-graph-utils', 'layout-graph-names',
        'layout-graph-editor', 'serialization', 'binary-archive'].map(name => 'rendering/custom/' + name),
]);

function load(id) {
    if (modules.has(id)) return modules.get(id);
    assert.ok(allowed.has(id), 'Unexpected layout tool dependency: ' + id);
    const fileName = id + '.ts';
    let source = readFileSync(new URL(fileName, sources), 'utf8');
    if (id === 'rendering/define') {
        // Camera masks pull in the scene graph. Only retain descriptor definitions
        // preceding them, letting TypeScript elide the unused Layers import.
        const end = source.indexOf('export const CAMERA_DEFAULT_MASK');
        assert.ok(end > 0, 'Review Engine descriptor definitions');
        source = source.slice(0, end);
    }
    const compiled = ts.transpileModule(source, { fileName, reportDiagnostics: true,
        compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } });
    assert.deepEqual(compiled.diagnostics, []);
    const exports = {};
    modules.set(id, exports);
    const resolve = specifier => {
        const path = specifier.startsWith('.') ? join(dirname(id), specifier) : specifier;
        return load(aliases.get(path) ?? path);
    };
    compileFunction(compiled.outputText, ['exports', 'require'], { filename: fileName })(exports, resolve);
    return exports;
}

export const gfx = load('gfx/base/define');
export const { globalDescriptorSetLayout, localDescriptorSetLayout } = load('rendering/define');
export const { UpdateFrequency } = load('rendering/custom/types');
export const graph = {
    ...load('rendering/custom/layout-graph'), ...load('rendering/custom/layout-graph-editor'),
    ...load('rendering/custom/binary-archive'), ...load('rendering/custom/layout-graph-utils'),
};
