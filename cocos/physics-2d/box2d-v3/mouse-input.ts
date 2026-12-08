import { input } from '../../input/input';
import { InputEventType } from '../../input/types/event-enum';
import type { EventTouch } from '../../input/types';
import type { Physics2DPointerSource } from '../spec/physics2d-pointer';

/** Legacy UI-plane projection. Do not assume UI coordinates represent a
 * custom world camera. Projects with custom cameras can inject their own
 * world-space pointer source when constructing the component plugin. */
export const subscribeMouseInput: Physics2DPointerSource = (listener) => {
    const id = (event: EventTouch): string | null => {
        const touch = event.getID();
        return touch === null ? null : event.windowId + ':' + (event.simulate ? 'mouse:' : 'touch:') + touch;
    };
    const start = (event: EventTouch): void => {
        const key = id(event);
        if (key !== null) listener({ kind: 'start', id: key, point: event.getUILocation() });
    };
    const move = (event: EventTouch): void => {
        const key = id(event);
        if (key !== null) listener({ kind: 'move', id: key, point: event.getUILocation() });
    };
    const end = (event: EventTouch): void => {
        const key = id(event);
        if (key !== null) listener({ kind: 'end', id: key });
    };
    const cancel = (event: EventTouch): void => {
        const key = id(event);
        if (key !== null) listener({ kind: 'cancel', id: key });
    };
    input.on(InputEventType.TOUCH_START, start);
    input.on(InputEventType.TOUCH_MOVE, move);
    input.on(InputEventType.TOUCH_END, end);
    input.on(InputEventType.TOUCH_CANCEL, cancel);
    return () => {
        input.off(InputEventType.TOUCH_START, start);
        input.off(InputEventType.TOUCH_MOVE, move);
        input.off(InputEventType.TOUCH_END, end);
        input.off(InputEventType.TOUCH_CANCEL, cancel);
    };
};
