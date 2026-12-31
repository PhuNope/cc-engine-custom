// EV8 single typed authored notification. The Node event transport is unchanged.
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
    event: SerializableEvent<T>, ...args: [...T]
): void {
    // Editor mode must not execute authored callbacks.
    if (!EDITOR_NOT_IN_PREVIEW) event.invoke(...args);
}
