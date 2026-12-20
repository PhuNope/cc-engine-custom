import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { stageBuiltinProbe } from './package.mjs';

assert.equal(process.argv.length, 3, 'Usage: node scripts/managed-game/crp-builtin/stage.mjs <empty-output-dir>');
const out = resolve(process.argv[2]);
await mkdir(out, { recursive: true });
const m = await stageBuiltinProbe(out);
console.log(JSON.stringify({ scripts: m.scripts.length, builtinEffects: m.effects.length,
    surfaceEffect: m.surfaceEffect, markerEffect: m.markerEffect, chunks: m.chunks.length,
    edges: m.edges.length, readiness: m.readiness }));
