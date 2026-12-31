// EV4 audited authored UI notifications. The Node event transport is unchanged.
// Only an explicitly hydrated event replaces the legacy authored callback list.
import { EDITOR_NOT_IN_PREVIEW } from 'internal:constants';
import { isValid } from '../core/data/object';
import { SerializableEvent, SerializableEventTuple } from '../../engine-features/SerializableEvent';
import type { Component } from '../scene-graph/component';

const authoredEvents = new WeakMap<Component, { dispose(): void }[]>();
export function createBuiltinEvent<T extends SerializableEventTuple>(owner: Component): SerializableEvent<T> {
    const event = new SerializableEvent<T>(undefined, () => isValid(owner, true));
    let events = authoredEvents.get(owner);
    if (!events) { events = []; authoredEvents.set(owner, events); }
    events.push(event);
    return event;
}
export function disposeBuiltinEvents(owner: object): void {
    const events = authoredEvents.get(owner as Component);
    if (events) {
        for (const event of events) event.dispose();
        authoredEvents.delete(owner as Component);
    }
}
export function dispatchBuiltinEvent<T extends SerializableEventTuple>(
    event: SerializableEvent<T>, legacy: () => void, ...args: [...T]
): void {
    // In edit mode the typed event is never called. Existing editor behavior
    // remains unchanged for legacy documents; a typed document owns the slot.
    if (!event.persistentDocument) legacy();
    if (!EDITOR_NOT_IN_PREVIEW) event.invoke(...args);
}
