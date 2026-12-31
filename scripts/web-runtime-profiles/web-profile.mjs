// WR1a: host-only profile resolution and bounded evidence checks.
// No production build flag, profile activation, arbitrary code execution, or
// implicit solver replacement. Unknown/untested module coverage stays visible.
import { createHash } from 'node:crypto';
import featurePlan from '../feature-clipping/feature-plan.cjs';
import box2dPackage from '../physics/package-box2d-wasm.cjs';
import { loadExport } from '../managed-game/export-server.mjs';
import { validateScene, CAMERA_PROFILE } from '../managed-game/stage.mjs';
import { SPRITE_PROFILE, STACK_PROFILE } from '../managed-game/sprite-source.mjs';

const { planFeatures } = featurePlan;
const { verifyPackage } = box2dPackage;
const TARGETS = new Set(['web-webgl2', 'web-webgpu']);
const PROFILES = new Set(['javascript', 'webassembly']);
const V2_PROFILES = new Set([CAMERA_PROFILE, SPRITE_PROFILE, STACK_PROFILE]);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => sha(JSON.stringify(value));
const SHA = /^[0-9a-f]{64}$/;
const exact = (value, keys) => value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));

function requireDigest(value) {
    if (typeof value !== 'string' || !SHA.test(value)) throw Error('Trusted SHA-256 required for profile evidence');
}

// This plans only native computational implementations explicitly understood by
// the current host. Candidate upstream flag is documented, NOT applied.
export function planWebProfile(request) {
    if (!exact(request, ['version', 'profile', 'features', 'physics2dBackend']) ||
        request.version !== 1 || !PROFILES.has(request.profile) ||
        !TARGETS.has(request.features?.target) ||
        (request.physics2dBackend !== null && request.physics2dBackend !== 'box2d-v3')) {
        throw Error('Invalid or unsupported Web runtime profile request v1');
    }
    const features = planFeatures(request.features);
    const physics2d = features.included.includes('physics-2d');
    if (physics2d !== (request.physics2dBackend === 'box2d-v3')) {
        throw Error(physics2d ? 'Physics 2D requires an explicit supported backend' :
            'Physics backend supplied without Physics 2D feature');
    }
    if (features.included.includes('physics-3d')) {
        throw Error('Physics 3D Web profile implementation is not qualified');
    }
    if (physics2d && request.profile !== 'webassembly') {
        throw Error('Box2D-v3 requires WebAssembly; no qualified JavaScript implementation or solver fallback');
    }
    const implementations = [];
    const requirements = [];
    if (physics2d) {
        implementations.push({
            module: 'physics-2d', implementation: 'box2d-v3', format: 'wasm',
            abiVersion: 1, artifactTarget: 'wasm32-scalar-single-thread',
            solverVersion: '3.2.0', needsPackageEvidence: true,
        });
        requirements.push('webassembly');
    }
    const plan = {
        version: 1, status: 'planning-only', buildQualified: false,
        profile: request.profile, target: features.target, features,
        core: 'javascript-esm', implementations, requirements,
        nativeCodeBundleModeCandidate: request.profile === 'javascript' ? 0 : 1,
        limitations: [
            'The native code mode is an upstream configuration candidate, not an applied ccbuild argument.',
            'Only explicit custom Box2D-v3 is resolved here; other native module inventory and feature/compiler mapping remain unverified.',
            'No JavaScript-only dependency closure, integrated WASM runtime, browser/device support, or solver parity is qualified.',
        ],
    };
    return { ...plan, fingerprint: digest(plan) };
}

// A standalone package is independently inspectable using the pinned producer's
// real verification routine. It does not establish that any player imported it.
export function verifyProfilePhysicsPackage(request, packageDirectory, expectedManifestSha256) {
    const plan = planWebProfile(request);
    if (!plan.implementations.some(row => row.implementation === 'box2d-v3')) {
        throw Error('No native Box2D package selected by this profile');
    }
    requireDigest(expectedManifestSha256);
    const verified = verifyPackage(packageDirectory, expectedManifestSha256);
    const { manifest } = verified;
    const result = {
        version: 1, status: 'standalone-package-bytes-verified', buildQualified: false,
        planFingerprint: plan.fingerprint, manifestSha256: expectedManifestSha256,
        backend: manifest.backend, abiVersion: manifest.abiVersion, target: manifest.target,
        sourceCommit: manifest.sourceCommit, sourceInventorySha256: manifest.sourceInventorySha256,
        toolchain: manifest.toolchain, files: manifest.files.map(file => ({ ...file })),
        totalBytes: manifest.files.reduce((sum, file) => sum + file.bytes, 0),
        integrated: false,
        limitations: ['Trusted manifest and actual package bytes checked; no player integration, ABI invocation or solve tested by this inspection.'],
    };
    return { ...result, fingerprint: digest(result) };
}

function wasmMagic(bytes) {
    return bytes.length >= 4 && bytes[0] === 0 && bytes[1] === 97 && bytes[2] === 115 && bytes[3] === 109;
}

// Existing export receipts are actual exact-file inventories, NOT proofs of a
// required dependency graph. A magic binary or loader hint is a blocker for
// native-free candidate inspection, even if stored under a misleading suffix.
// Missing hints are not evidence that all dynamic loads are absent.
export async function inspectManagedWebExport(request, root, expectedReceiptSha256) {
    const plan = planWebProfile(request);
    requireDigest(expectedReceiptSha256);
    if (plan.target !== 'web-webgl2' || plan.implementations.length) {
        throw Error('Current GD15 managed export cannot evidence this native module selection or target');
    }
    const sealed = await loadExport(root, expectedReceiptSha256);
    const config = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(sealed.files.get('config.json')));
    if (config?.version !== 1 || !V2_PROFILES.has(config.profile)) {
        throw Error('Expected current managed Camera/Sprite V2 export');
    }
    validateScene(sealed.files.get('scene.json'), config.profile);
    const entry = config.entry;
    if (typeof entry !== 'string' || !entry.startsWith('/engine/') || !sealed.files.has(entry.slice(1))) {
        throw Error('Missing managed Engine entry artifact');
    }

    const sizes = { javascript: 0, wasm: 0, other: 0 };
    const blockers = [];
    for (const [path, bytes] of sealed.files) {
        if (wasmMagic(bytes) || path.endsWith('.wasm')) {
            sizes.wasm += bytes.length;
            const valid = wasmMagic(bytes) && WebAssembly.validate(bytes);
            blockers.push({ path, kind: valid ? 'unbound-wasm-binary' : 'invalid-wasm-artifact' });
            continue;
        }
        const script = /\.(?:js|mjs|cjs)$/.test(path);
        sizes[script ? 'javascript' : 'other'] += bytes.length;
        // Lexical positive hints only, including inline HTML. Host loopback
        // launcher is not player JS, but still included in exact byte totals.
        if (path !== 'export-server.mjs' && (script || /\.html?$/.test(path))) {
            const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
            if (/\bWebAssembly\b|\bwasmBinary\b|\.wasm\b/.test(source)) {
                blockers.push({ path, kind: 'wasm-loader-indicator' });
            }
        }
        if (plan.profile === 'webassembly' && /(?:^|[._-])asm\.js$/.test(path)) {
            blockers.push({ path, kind: 'unbound-asmjs-fallback' });
        }
    }

    const result = {
        version: 1,
        status: blockers.length ? 'candidate-artifact-conflict' : 'no-wasm-artifact-indicator-observed',
        buildQualified: false, planFingerprint: plan.fingerprint,
        receiptSha256: sealed.receiptSha256, sourceProfile: config.profile,
        profile: plan.profile, exactInventory: true,
        featureClosureMatched: false, nativeModuleIntegrated: false,
        sizes, files: sealed.files.size, blockers,
        limitations: [
            'Exact GD15 receipt inventory was rehashed; raw byte counts, not compressed transport or memory sizes.',
            'Only WASM magic/suffix, direct lexical indicators and named asm.js fallbacks were inspected; dynamic imports, transformed/embedded/compressed binaries and loader requirements need compiler graph evidence.',
            'Receipt has no WR feature/ABI binding; profile completeness and real startup/runtime parity remain unqualified.',
        ],
    };
    return { ...result, fingerprint: digest(result) };
}
