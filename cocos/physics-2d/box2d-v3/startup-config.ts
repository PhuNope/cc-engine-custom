/** Settings data only: the executable factory and platform policy are supplied
 * independently by the trusted player bootstrap. */
export const BOX2D_COMPONENT_BACKEND_ID = 'cocos.box2d-v3-components';
export interface Physics2DWasmStartupSettings {
    readonly baseUrl: string;
    readonly expectedManifestSha256: string;
    readonly capacity: number;
    readonly solverSubsteps: number;
    readonly timeoutMs?: number;
}
function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function integer (value: unknown, max: number): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= max;
}
export function parseBox2DWasmStartupSettings (value: unknown): Physics2DWasmStartupSettings {
    check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Missing physics.box2DWasm settings');
    const raw = value as Record<string, unknown>;
    const keys = ['baseUrl', 'expectedManifestSha256', 'capacity', 'solverSubsteps', 'timeoutMs'];
    check(Object.keys(raw).every(key => keys.includes(key)), 'Unknown physics.box2DWasm setting');
    const { baseUrl, expectedManifestSha256, capacity, solverSubsteps, timeoutMs } = raw;
    check(typeof baseUrl === 'string' && baseUrl.length > 0 && baseUrl.length <= 2048, 'Invalid Physics2D package URL');
    check(typeof expectedManifestSha256 === 'string' && /^[0-9a-f]{64}$/.test(expectedManifestSha256), 'Invalid Physics2D manifest digest');
    check(integer(capacity, 65536), 'Invalid Physics2D resource capacity');
    check(integer(solverSubsteps, 16), 'Invalid Physics2D solver substeps');
    check(timeoutMs === undefined || integer(timeoutMs, 120000), 'Invalid Physics2D download timeout');
    return Object.freeze({ baseUrl, expectedManifestSha256, capacity, solverSubsteps, timeoutMs: timeoutMs as number | undefined });
}
