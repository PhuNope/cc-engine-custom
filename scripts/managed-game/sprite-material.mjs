// Trusted project shaders stay data until WebGL compilation. Project paths
// are resolved exclusively by the editor worker, never by shader text.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { lstat, open } from 'node:fs/promises';
import { expandChunks, variantDefines, variantKey } from './sprite-variants.mjs';
import { extractEffectSource } from '../shader-precompile/effect-source.cjs';

const LIMIT = 1024 * 1024;
const sha = source => createHash('sha256').update(source).digest('hex');
const list = value => Array.isArray(value) && value.length > 0 && value.length <= 16;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
function fields(record, keys, label) {
    assert.ok(record && typeof record === 'object' && !Array.isArray(record)
        && Object.keys(record).every(k => keys.includes(k)), 'Unsupported ' + label);
}

function samplerNames(record) {
    assert.ok(record && typeof record === 'object' && !Array.isArray(record), 'Invalid sampler map');
    const names = Object.keys(record).sort();
    assert.ok(names.length <= 4 && names.every(name => name !== 'imageTexture'
        && /^[a-z][a-zA-Z0-9]{0,40}Texture$/.test(name)), 'Invalid Sprite sampler names or count');
    return names;
}

const numericName = name => /^u[A-Z][a-zA-Z0-9]{0,46}$/.test(name) && !name.endsWith('Texture');
const finite = x => typeof x === 'number' && Number.isFinite(Math.fround(x));

function separate(record) {
    assert.ok(record && typeof record === 'object' && !Array.isArray(record), 'Invalid property map');
    const numeric = Object.keys(record).filter(numericName).sort();
    assert.ok(numeric.length <= 16, 'Too many numeric uniforms');
    const textures = Object.fromEntries(Object.entries(record).filter(([key]) => !numericName(key)));
    return { numeric, textures };
}

function reflectUniforms(names, declarations, props, code) {
    return names.map(name => {
        const spec = declarations[name];
        fields(spec, ['type', 'range'], 'numeric uniform ' + name);
        const { type, range } = spec;
        const value = props[name];
        assert.ok(new RegExp('\\b' + name + '\\b').test(code), 'Unused uniform ' + name);
        if (type === 'float') {
            assert.ok(finite(value), 'Invalid float ' + name);
            if (range !== undefined) {
                assert.ok(Array.isArray(range) && range.length === 2 && range.every(finite)
                    && range[0] < range[1] && value >= range[0] && value <= range[1], 'Invalid range ' + name);
            }
        } else {
            assert.ok(['vec2', 'vec3', 'vec4'].includes(type) && range === undefined
                && Array.isArray(value) && value.length === Number(type[3]) && value.every(finite), 'Invalid vector ' + name);
        }
        return { name, type, value };
    });
}

function readMaterial(text, id) {
    const m = JSON.parse(text);
    fields(m, ['__type__', '_name', '_objFlags', '_native', '_effectAsset', '_techIdx', '_defines', '_props'], 'Material fields');
    assert.ok(m.__type__ === 'cc.Material' && (m._native ?? '') === '' && (m._objFlags ?? 0) === 0,
        'Expected serialized cc.Material');
    fields(m._effectAsset, ['__uuid__', '__expectedType__'], 'Material Effect reference');
    assert.ok(m._effectAsset.__uuid__ === id && (m._effectAsset.__expectedType__ ?? 'cc.EffectAsset') === 'cc.EffectAsset',
        'Material Effect UUID mismatch');
    assert.ok(Number.isInteger(m._techIdx) && m._techIdx >= 0 && m._techIdx < 16, 'Invalid Material technique');
    assert.ok(list(m._props), 'Expected Material pass properties');
    if (m._defines !== undefined) {
        assert.ok(Array.isArray(m._defines) && m._defines.length === m._props.length, 'Invalid Material defines');
        for (const defines of m._defines) variantDefines(defines);
    }
    const colors = m._props.map(props => {
        const { mainColor, ...custom } = props;
        const { numeric, textures } = separate(custom);
        for (const name of numeric) {
            const v = props[name];
            assert.ok(finite(v) || (Array.isArray(v) && v.length >= 2 && v.length <= 4 && v.every(finite)),
                'Invalid numeric uniform ' + name);
        }
        for (const name of samplerNames(textures)) {
            const ref = textures[name];
            fields(ref, ['__uuid__', '__expectedType__'], 'Material texture');
            assert.ok(typeof ref.__uuid__ === 'string' && uuid.test(ref.__uuid__)
                && ref.__expectedType__ === 'cc.Texture2D', 'Invalid Material texture');
        }
        const c = mainColor;
        fields(c, ['__type__', 'r', 'g', 'b', 'a'], 'mainColor');
        const rgba = [c.r, c.g, c.b, c.a];
        assert.ok(c.__type__ === 'cc.Color' && rgba.every(v => Number.isInteger(v) && v >= 0 && v <= 255),
            'Expected RGBA8 Material mainColor');
        return rgba;
    });
    return { technique: m._techIdx, colors, defines: m._defines, props: m._props };
}

function fragmentProgram(text, technique, index, count, chunks, props) {
    const { metadata, programs } = extractEffectSource(Buffer.from(text));
    const meta = JSON.parse(metadata.source);
    fields(meta, ['techniques'], 'CCEffect metadata');
    assert.ok(list(meta.techniques) && technique < meta.techniques.length, 'Material technique missing in Effect');
    const selected = meta.techniques[technique];
    fields(selected, ['passes'], 'Effect technique');
    assert.ok(list(selected.passes) && selected.passes.length === count && index < count,
        'Material pass index or property count mismatch');
    const pass = selected.passes[index];
    fields(pass, ['vert', 'frag', 'properties'], 'Sprite pass state');
    assert.equal(pass.vert, 'sprite-vs:vert', 'Unsupported Sprite vertex program');
    const name = typeof pass.frag === 'string' && /^([a-zA-Z_][\w-]*):frag$/.exec(pass.frag)?.[1];
    const program = programs.find(p => p.id === name);
    assert.ok(program, 'Missing Sprite fragment CCProgram');
    const source = expandChunks(programs, program, chunks);
    assert.ok(/\bvec4\s+frag\s*\(\s*vec4\s+\w+\s*,\s*vec4\s+\w+\s*\)/.test(source),
        'Expected vec4 frag(vec4 source, vec4 mainColor)');
    const code = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
    // Existing single-detail Effects have no explicit property map.
    const declarations = pass.properties === undefined
        ? (/\bdetailTexture\b/.test(code) ? { detailTexture: { type: 'sampler2D' } } : {})
        : pass.properties;
    const { numeric, textures } = separate(declarations);
    const names = samplerNames(textures);
    assert.deepEqual(Object.keys(declarations).sort(), Object.keys(props).filter(k => k !== 'mainColor').sort(), 'Effect sampler and Material mismatch');
    for (const name of names) {
        fields(declarations[name], ['type'], 'sampler metadata');
        assert.equal(declarations[name].type, 'sampler2D', 'Unsupported sampler type');
        assert.ok(new RegExp('\\b' + name + '\\b').test(code), 'Unused Material sampler ' + name);
    }
    const uniforms = reflectUniforms(numeric, declarations, props, code);
    return { body: source, uniforms, samplers: names.map(name => ({ name, uuid: props[name].__uuid__ })) };
}

export function selectPass(bytes, feature) {
    assert.ok(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= LIMIT, 'Invalid Material packet size');
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return Buffer.from(JSON.stringify(derivePass(data, feature)));
}

function derivePass(data, feature) {
    fields(data, ['uuid', 'passIndex', 'material', 'effectUuid', 'effect', 'materialSha256', 'effectSha256', 'chunks'], 'Material packet');
    assert.ok(feature?.material === 3 && uuid.test(data.uuid) && data.uuid === feature.materialUuid
        && data.passIndex === feature.passIndex && Number.isInteger(data.passIndex) && data.passIndex >= 0
        && typeof data.effectUuid === 'string' && uuid.test(data.effectUuid), 'Material selection mismatch');
    for (const [key, max] of [['material', 65536], ['effect', 131072]]) {
        const source = data[key];
        assert.ok(typeof source === 'string' && Buffer.byteLength(source) <= max && sha(source) === data[key + 'Sha256'],
            'Invalid Material dependency ' + key);
    }
    const { technique, colors, defines, props } = readMaterial(data.material, data.effectUuid);
    const { body, samplers, uniforms } = fragmentProgram(data.effect, technique, data.passIndex, colors.length,
        data.chunks, props[data.passIndex]);
    const source = variantDefines(defines?.[data.passIndex]) + body;
    const variant = variantKey(source, samplers.map(s => s.name), uniforms.map(u => [u.name, u.type]));
    return { uuid: data.uuid, passIndex: data.passIndex, source, variant, samplers, uniforms, color: colors[data.passIndex] };
}

export function selectPasses(bytes, features) {
    if (features.length === 1) return selectPass(bytes, features[0]);
    assert.ok(features.length > 1 && features.length <= 16 && bytes.length <= LIMIT, 'Invalid Material stack');
    const records = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    assert.ok(Array.isArray(records) && records.length === features.length, 'Material stack count mismatch');
    const sources = new Map();
    const passes = records.map((record, i) => {
        const pass = derivePass(record, features[i]);
        const previous = sources.get(record.uuid);
        if (previous) {
            assert.equal(record.materialSha256, previous.materialSha256, 'Inconsistent Material source');
            assert.equal(record.effectSha256, previous.effectSha256, 'Inconsistent Effect source');
            assert.deepEqual(record.chunks, previous.chunks, 'Inconsistent Material chunks');
        }
        sources.set(record.uuid, record);
        return pass;
    });
    return Buffer.from(JSON.stringify(passes));
}

export async function readProjectMaterial(path, features) {
    if (!features.length) {
        assert.equal(path, undefined, 'Unexpected Material packet');
        return;
    }
    assert.ok(typeof path === 'string' && path.length, 'Missing Material packet');
    const info = await lstat(path);
    assert.ok(info.isFile() && info.size > 0 && info.size <= LIMIT, 'Invalid Material packet');
    const handle = await open(path, 'r');
    try {
        const buffer = Buffer.alloc(info.size + 1);
        let cursor = 0;
        while (cursor < buffer.length) {
            const { bytesRead } = await handle.read(buffer, cursor, buffer.length - cursor, null);
            if (!bytesRead) break;
            cursor += bytesRead;
        }
        assert.equal(cursor, info.size, 'Material packet size changed');
        const packet = buffer.subarray(0, cursor);
        return { packet, pass: selectPasses(packet, features) };
    } finally { await handle.close(); }
}

export function verifyMaterial(assets, features) {
    const packet = assets.get('/sprite-material.json'), pass = assets.get('/sprite-pass.json');
    if (!features.length) {
        assert.ok(!packet && !pass, 'Unexpected Material assets');
        return;
    }
    assert.ok(packet && pass && selectPasses(packet, features).equals(pass), 'Detached Sprite Material pass mismatch');
}
