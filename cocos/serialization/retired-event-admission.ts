// EV8 rejection-only compatibility boundary. No callback constructors,
// property-name invocation, deserialization adapter or legacy execution.
// Keep this exact inventory in parity with the offline migration schema.
const retiredTypes = new Set([
    'cc.ClickEvent', 'cc.EventHandler', 'Component.EventHandler', 'EventHandler',
    'cc.SerializedSignalBinding', 'cocos.SerializedSignalBinding.v1',
]);
const retiredFields: Readonly<Record<string, readonly string[]>> = Object.freeze({
    'cc.Button': ['clickEvents', 'serializedClickSignals'],
    'cc.Toggle': ['clickEvents', 'checkEvents', 'serializedClickSignals'],
    'cc.Slider': ['slideEvents'],
    'cc.ScrollView': ['scrollEvents'],
    'cc.PageView': ['scrollEvents', 'pageEvents'],
    'cc.EditBox': ['editingDidBegan', 'textChanged', 'editingDidEnded', 'editingReturn'],
    'cc.ToggleContainer': ['checkEvents'],
    'cc.VideoPlayer': ['videoPlayerEvent'],
    'cc.WebView': ['webviewEvents'],
    'cc.UICoordinateTracker': ['syncEvents'],
});
export function assertNoRetiredEventClass(classId: unknown, keys: readonly unknown[] = []): void {
    if (typeof classId !== 'string') return;
    if (retiredTypes.has(classId)) {
        throw Error('EV8 retired authored callback class ' + classId + '; run offline Event Migration (EV7) and rebuild');
    }
    if (!Object.prototype.hasOwnProperty.call(retiredFields, classId)) return;
    const forbidden = retiredFields[classId];
    for (const key of keys) {
        if (typeof key === 'string' && forbidden.includes(key)) {
            throw Error('EV8 retired authored callback field ' + classId + '.' + key + '; run offline Event Migration (EV7) and rebuild');
        }
    }
}
/** Scan a raw dynamic document before any constructor or class finder runs.
 * Compiled class layouts are checked separately, before they become ctor references.
 */
export function assertNoRetiredEventData(input: unknown): void {
    const pending: unknown[] = [input];
    const visited = new WeakSet<object>();
    let count = 0;
    while (pending.length) {
        const value = pending.pop();
        if (!value || typeof value !== 'object' || ArrayBuffer.isView(value) || visited.has(value)) continue;
        visited.add(value);
        if (++count > 2_000_000) throw Error('EV8 serialized data admission budget exceeded');
        const object = value as Record<string, unknown>;
        const keys = Object.keys(object);
        if (Object.prototype.hasOwnProperty.call(object, '__type__')) assertNoRetiredEventClass(object.__type__, keys);
        for (const key of keys) {
            const v = object[key];
            if (v && typeof v === 'object') pending.push(v);
            if (pending.length > 2_000_000) throw Error('EV8 serialized data admission budget exceeded');
        }
    }
}
