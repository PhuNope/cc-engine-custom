import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname as fsDirname, join } from 'node:path';
import { basename, dirname, join as posixJoin } from 'node:path/posix';
import { fileURLToPath } from 'node:url';
import { compileEffects } from './effects.mjs';
import { markerEffect } from './marker-effect.mjs';
import { opaqueEffect } from './opaque-effect.mjs';
import { stageOpaqueScene } from './opaque-scene.mjs';
import { compileLayout } from './layout.mjs';
import { CRP_CLEAR_FEATURES } from '../crp-probe/stage.mjs';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const { extractEffectSource } = require('../../shader-precompile/effect-source.cjs');
const { scanIncludes } = require('../../shader-precompile/shader-sources.cjs');
const assetRoot = 'editor/assets';
const features = ['custom-pipeline', 'custom-pipeline-builtin-scripts'];
const includeOptions = Object.freeze({ allowRelative: true, spliceContinuations: true });
const here = new URL('./', import.meta.url);
const defaultEngine = fileURLToPath(new URL('../../..', here));
const uuidPattern = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

function scriptId(uuid) {
    // Cocos script requiring-frame IDs use a five-hex prefix and pack the
    // other 27 hex digits as pairs of base64 characters.
    const hex = uuid.replaceAll('-', '');
    const keys = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    let value = hex.slice(0, 5);
    for (let i = 5; i < hex.length; i += 3) {
        const bits = Number.parseInt(hex.slice(i, i + 3), 16);
        value += keys[bits >> 6] + keys[bits & 63];
    }
    return value;
}

async function inventory(engine, dir = assetRoot) {
    const entries = await readdir(join(engine, dir), { withFileTypes: true });
    return (await Promise.all(entries.map(entry => {
        const path = posixJoin(dir, entry.name);
        return entry.isDirectory() ? inventory(engine, path) : entry.isFile() ? [path] : [];
    }))).flat();
}

export async function collectBuiltin(engine, read = readFile) {
    const source = path => read(join(engine, path));
    const configBytes = await source('cc.config.json');
    const config = JSON.parse(configBytes);
    const paths = new Set(await inventory(engine));
    const meta = new Map(), byUuid = new Map();
    for (const path of [...paths].filter(path => /\.(ts|effect)\.meta$/.test(path)).sort()) {
        const bytes = await source(path);
        const { uuid } = JSON.parse(bytes);
        const file = path.slice(0, -5);
        assert.ok(uuidPattern.test(uuid) && paths.has(file), 'Invalid Builtin source metadata: ' + path);
        assert.ok(!byUuid.has(uuid), 'Duplicate Builtin UUID ' + uuid);
        byUuid.set(uuid, file);
        meta.set(file, { uuid, metaSha256: hash(bytes) });
    }
    const roots = [];
    for (const feature of features) {
        const row = config.features?.[feature];
        assert.ok(row, 'Missing Builtin feature ' + feature);
        for (const field of ['dependentScripts', 'dependentAssets']) {
            for (const uuid of row[field] ?? []) {
                const path = byUuid.get(uuid);
                assert.ok(path, 'Unresolved Builtin UUID ' + uuid + ' in ' + feature + '.' + field);
                roots.push({ feature, field, uuid, path, kind: path.endsWith('.ts') ? 'script' : 'effect' });
            }
        }
    }

    const scripts = new Map(), scriptSources = new Map(), activeScripts = new Set();
    async function visitScript(path) {
        assert.ok(!activeScripts.has(path), 'Builtin script import cycle at ' + path);
        if (scripts.has(path)) return;
        assert.ok(meta.has(path), 'Missing Builtin script ' + path);
        activeScripts.add(path);
        const bytes = await source(path), text = bytes.toString('utf8'), imports = {};
        for (const { fileName: specifier } of ts.preProcessFile(text).importedFiles) {
            if (specifier === 'cc' || specifier === 'cc/env') continue;
            assert.match(specifier, /^\.\/[a-z0-9-]+$/, 'Unsupported Builtin script import in ' + path);
            const file = posixJoin(dirname(path), specifier + '.ts');
            imports[specifier] = file;
            await visitScript(file);
        }
        const classNames = [...text.matchAll(/^@ccclass\(['"]([A-Za-z][A-Za-z0-9]*)['"]\)/gm)].map(m => m[1]);
        assert.ok(classNames.length < 2, 'Expected at most one Cocos class in ' + path);
        scripts.set(path, { path, ...meta.get(path), sha256: hash(bytes), classId: scriptId(meta.get(path).uuid), classNames, imports });
        scriptSources.set(path, bytes);
        activeScripts.delete(path);
    }

    const effects = new Map(), chunks = new Map(), effectSources = new Map(), chunkSources = new Map();
    const edges = [], active = new Set(), done = new Set();
    async function visitIncludes(path, program, includeNames, programs, owner) {
        const node = program ? path + '#' + program : path;
        assert.ok(!active.has(node), 'Builtin shader include cycle: ' + node);
        if (done.has(node)) return;
        active.add(node);
        for (const include of includeNames) {
            if (!include.startsWith('./') && programs.has(include)) {
                const to = owner + '#' + include;
                edges.push({ from: node, include, kind: 'program', to });
                await visitIncludes(owner, include, programs.get(include), programs, owner);
                continue;
            }
            const to = posixJoin(include.startsWith('./') ? dirname(path) : assetRoot + '/chunks', include + '.chunk');
            assert.ok(paths.has(to), 'Missing Builtin chunk ' + include + ' from ' + node);
            edges.push({ from: node, include, kind: 'chunk', to });
            if (!chunks.has(to)) {
                const blob = await source(to);
                chunks.set(to, { path: to, sha256: hash(blob) });
                chunkSources.set(to, blob);
            }
            await visitIncludes(to, null, scanIncludes(chunkSources.get(to).toString('utf8'), includeOptions), new Map(), owner);
        }
        active.delete(node);
        done.add(node);
    }
    for (const row of roots) {
        if (row.kind === 'script') {
            await visitScript(row.path);
        } else if (!effects.has(row.path)) {
            const bytes = await source(row.path);
            const effect = extractEffectSource(bytes, includeOptions);
            const packages = new Map(effect.programs.map(p => [p.id, p.includes]));
            effects.set(row.path, { path: row.path, ...meta.get(row.path), sha256: hash(bytes),
                programs: [...packages.keys()].sort() });
            effectSources.set(row.path, bytes);
            for (const [id, includes] of packages) await visitIncludes(row.path, id, includes, packages, row.path);
        }
    }
    const sorted = map => [...map.values()].sort((a, b) => compare(a.path, b.path));
    assert.ok([...scripts.keys()].some(path => path.endsWith('/builtin-pipeline.ts')), 'Missing Builtin registration entry');
    return { configSha256: hash(configBytes), roots, scripts: [...scripts.values()], effects: sorted(effects), chunks: sorted(chunks), edges,
        sources: new Map([...scriptSources, ...effectSources, ...chunkSources]) };
}

function moduleSource(scripts, sources) {
    const lines = ["import * as cc from './engine/cc.js';", 'const modules = Object.create(null);',
        'const flags = Object.freeze({ DEBUG: false, EDITOR: false });'];
    for (const script of scripts) {
        const body = ts.transpileModule(sources.get(script.path).toString('utf8'), {
            fileName: script.path, reportDiagnostics: true, compilerOptions: {
                target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, experimentalDecorators: true,
            },
        });
        assert.ok(!body.diagnostics.some(d => d.category === ts.DiagnosticCategory.Error), 'Cannot transpile ' + script.path);
        const name = JSON.stringify(script.path);
        // The original sources are trusted and taken only from the pinned Engine
        // tree. No project source, runtime eval, fetch, or dynamic module lookup.
        lines.push('{ const module = { exports: {} };',
            'const imports = ' + JSON.stringify(script.imports) + ';',
            "const require = id => { if (id === 'cc') return cc; if (id === 'cc/env') return flags;",
            "if (!Object.hasOwn(imports,id) || !Object.hasOwn(modules,imports[id])) throw Error('Unbound Builtin import '+id);",
            'return modules[imports[id]]; };',
            'cc.cclegacy._RF.push(module, ' + JSON.stringify(script.classId) + ', ' + JSON.stringify(basename(script.path, '.ts')) + ');',
            'try { ((exports, require, module) => {', body.outputText, '})(module.exports, require, module);',
            '} finally { cc.cclegacy._RF.pop(); }', 'modules[' + name + '] = module.exports; }');
    }
    const pipeline = scripts.find(s => s.path.endsWith('/builtin-pipeline.ts'));
    lines.push('export const { addBuiltinOpaquePass } = modules[' + JSON.stringify(pipeline.path) + '];');
    lines.push('export const registeredClasses = ' + JSON.stringify(scripts.flatMap(s => s.classNames.map(name => ({ name, id: s.classId })))) + ';');
    return lines.join('\n') + '\n';
}

export async function buildBuiltin(engine = defaultEngine) {
    const { sources, ...inventory } = await collectBuiltin(engine);
    const effects = compileEffects({ sources, ...inventory });
    const builtin = moduleSource(inventory.scripts, sources);
    return { inventory, sources, effects, builtin };
}

export async function stageBuiltinProbe(output, {
    engine = defaultEngine,
    compile = options => require('@cocos/ccbuild').buildEngine(options),
} = {}) {
    assert.deepEqual(await readdir(output), [], 'Builtin probe requires an empty output directory');
    const { inventory, sources, effects, builtin } = await buildBuiltin(engine);
    const opaque = opaqueEffect();
    const markers = markerEffect();
    effects.push(opaque, markers);
    const json = async path => JSON.parse(await readFile(new URL(path, here)));
    const { scene, assets } = stageOpaqueScene(await json('../fixtures/camera.scene.json'), await json('opaque.json'), opaque);
    assets.markers = { effectName: markers.name, beforeOpaque: 0, afterOpaque: 1 };
    const sceneBytes = JSON.stringify(scene);
    const assetBytes = JSON.stringify(assets);
    const metadata = JSON.stringify(effects);
    const layout = compileLayout(effects);
    const engineOut = join(output, 'engine');
    await mkdir(engineOut);
    const compiled = await compile({ engine, out: engineOut, moduleFormat: 'esm', mode: 'BUILD', platform: 'HTML5',
        features: [...CRP_CLEAR_FEATURES, '3d'], split: false, compress: false, sourceMap: false });
    assert.ok(compiled && !compiled.hasCriticalWarns && compiled.exports?.cc === 'cc.js', 'Builtin probe Engine compile failed');
    assert.deepEqual(await readdir(engineOut), ['cc.js'], 'Unexpected Builtin probe Engine inventory');
    const engineBytes = await readFile(join(engineOut, 'cc.js'));
    assert.ok(engineBytes.length && !Object.keys(compiled.chunkAliases ?? {}).length, 'Expected one nonempty Engine module');
    const manifest = { schemaVersion: 4, pipeline: 'Builtin', ...inventory,
        engineSha256: hash(engineBytes), builtinSha256: hash(builtin),
        sceneSha256: hash(sceneBytes), assetsSha256: hash(assetBytes), surfaceEffect: opaque.name, markerEffect: markers.name,
        effectsSha256: hash(metadata), layoutSha256: hash(layout),
        readiness: { matchingCompiledLayout: true, renderQualified: false } };
    await writeFile(join(output, 'effects.json'), metadata, { flag: 'wx' });
    await writeFile(join(output, 'effect-settings.bin'), layout, { flag: 'wx' });
    await writeFile(join(output, 'scene.json'), sceneBytes, { flag: 'wx' });
    await writeFile(join(output, 'assets.json'), assetBytes, { flag: 'wx' });
    await writeFile(join(output, 'builtin.mjs'), builtin, { flag: 'wx' });
    await writeFile(join(output, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
    for (const row of [...inventory.effects, ...inventory.chunks]) {
        const path = join(output, 'source', row.path);
        await mkdir(fsDirname(path), { recursive: true });
        await writeFile(path, sources.get(row.path), { flag: 'wx' });
    }
    for (const file of ['index.html', 'probe.mjs', 'preview.mjs', 'builtin-runtime.mjs', 'opaque-runtime.mjs', 'marker-runtime.mjs', 'serve.mjs']) {
        await copyFile(new URL(file, here), join(output, file));
    }
    return manifest;
}
