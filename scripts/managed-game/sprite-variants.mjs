// Stage and host use the same deterministic, file-system-free expansion.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export function variantDefines(values = {}) {
    assert.ok(values && typeof values === 'object' && !Array.isArray(values)
        && Object.keys(values).length <= 16, 'Invalid Material defines');
    return Object.keys(values).sort().map(key => {
        const value = values[key];
        assert.ok(/^RO_[A-Z0-9_]{1,61}$/.test(key) && (typeof value === 'boolean'
            || (Number.isInteger(value) && value >= -32768 && value <= 32767)), 'Invalid Material define ' + key);
        return '#define ' + key + ' (' + Number(value) + ')\n';
    }).join('');
}

export function expandChunks(programs, selected, chunks = {}) {
    assert.ok(chunks && typeof chunks === 'object' && !Array.isArray(chunks)
        && Object.keys(chunks).length <= 32, 'Invalid shader chunk inventory');
    let total = 0;
    for (const source of Object.values(chunks)) {
        assert.ok(typeof source === 'string' && Buffer.byteLength(source) <= 32768
            && !source.includes('\0'), 'Invalid chunk source');
        total += Buffer.byteLength(source);
    }
    assert.ok(total <= 131072, 'Shader chunk budget');
    const used = new Set();
    function expand(text, active, emitted) {
        return text.split(/\r\n?|\n/).map(line => {
            if (!line.includes('#')) return line;
            const id = /^\s*#include\s*<([a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*)>\s*$/.exec(line)?.[1];
            assert.ok(id && id.length <= 128 && Object.hasOwn(chunks, id), 'Invalid or missing shader chunk: ' + line.slice(0, 160));
            assert.ok(!active.has(id) && active.size < 8, 'Shader include cycle or depth');
            if (emitted.has(id)) return '';
            active.add(id);
            const source = expand(chunks[id], active, emitted);
            active.delete(id);
            used.add(id);
            emitted.add(id);
            return source;
        }).join('\n');
    }
    let result;
    for (const program of programs) {
        const expanded = expand(program.source, new Set(), new Set());
        if (program === selected) result = expanded;
    }
    assert.equal(used.size, Object.keys(chunks).length, 'Unused shader chunk');
    return result;
}

export function variantKey(source, names, uniforms) {
    return createHash('sha256').update(JSON.stringify(['sprite-v3', source, names, uniforms])).digest('hex');
}
