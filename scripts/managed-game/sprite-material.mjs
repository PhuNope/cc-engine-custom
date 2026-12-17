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
        fields(props, ['mainColor', 'detailTexture'], 'Material property');
        if (Object.hasOwn(props, 'detailTexture')) {
            const ref = props.detailTexture;
            fields(ref, ['__uuid__', '__expectedType__'], 'Detail texture');
            assert.ok(typeof ref.__uuid__ === 'string' && uuid.test(ref.__uuid__)
                && ref.__expectedType__ === 'cc.Texture2D', 'Invalid detail texture');
        }
        const c = props.mainColor;
        fields(c, ['__type__', 'r', 'g', 'b', 'a'], 'mainColor');
        const rgba = [c.r, c.g, c.b, c.a];
        assert.ok(c.__type__ === 'cc.Color' && rgba.every(v => Number.isInteger(v) && v >= 0 && v <= 255),
            'Expected RGBA8 Material mainColor');
        return rgba;
    });
    return { technique: m._techIdx, colors, defines: m._defines, props: m._props };
}

function fragmentProgram(text, technique, index, count, chunks) {
    const { metadata, programs } = extractEffectSource(Buffer.from(text));
    const meta = JSON.parse(metadata.source);
    fields(meta, ['techniques'], 'CCEffect metadata');
    assert.ok(list(meta.techniques) && technique < meta.techniques.length, 'Material technique missing in Effect');
    const selected = meta.techniques[technique];
    fields(selected, ['passes'], 'Effect technique');
    assert.ok(list(selected.passes) && selected.passes.length === count && index < count,
        'Material pass index or property count mismatch');
    const pass = selected.passes[index];
    fields(pass, ['vert', 'frag'], 'Sprite pass state');
    assert.equal(pass.vert, 'sprite-vs:vert', 'Unsupported Sprite vertex program');
    const name = typeof pass.frag === 'string' && /^([a-zA-Z_][\w-]*):frag$/.exec(pass.frag)?.[1];
    const program = programs.find(p => p.id === name);
    assert.ok(program, 'Missing Sprite fragment CCProgram');
    const source = expandChunks(programs, program, chunks);
    assert.ok(/\bvec4\s+frag\s*\(\s*vec4\s+\w+\s*,\s*vec4\s+\w+\s*\)/.test(source),
        'Expected vec4 frag(vec4 source, vec4 mainColor)');
    return source;
}

export function selectPass(bytes, feature) {
    assert.ok(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length <= LIMIT, 'Invalid Material packet size');
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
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
    const body = fragmentProgram(data.effect, technique, data.passIndex, colors.length, data.chunks);
    const source = variantDefines(defines?.[data.passIndex]) + body;
    const detailUuid = props[data.passIndex].detailTexture?.__uuid__;
    assert.equal(/\bdetailTexture\b/.test(body), Boolean(detailUuid), 'Detail sampler and Material mismatch');
    const variant = variantKey(source, detailUuid);
    return Buffer.from(JSON.stringify({ uuid: data.uuid, passIndex: data.passIndex, source, variant, detailUuid, color: colors[data.passIndex] }));
}

export async function readProjectMaterial(path, feature) {
    if (feature?.material !== 3) {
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
        return { packet, pass: selectPass(packet, feature) };
    } finally { await handle.close(); }
}

export function verifyMaterial(assets, feature) {
    const packet = assets.get('/sprite-material.json'), pass = assets.get('/sprite-pass.json');
    if (feature?.material !== 3) {
        assert.ok(!packet && !pass, 'Unexpected Material assets');
        return;
    }
    assert.ok(packet && pass && selectPass(packet, feature).equals(pass), 'Detached Sprite Material pass mismatch');
}
