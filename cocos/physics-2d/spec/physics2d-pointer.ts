import type { Physics2DVec2 } from './physics2d-host';

/** Pointer samples already projected into physics world game units.
 * The source owns its listeners; unsubscribe must stop future delivery. */
export type Physics2DPointerEvent =
    | { readonly kind: 'start' | 'move'; readonly id: string; readonly point: Physics2DVec2 }
    | { readonly kind: 'end' | 'cancel'; readonly id: string };

export type Physics2DPointerSource = (listener: (event: Physics2DPointerEvent) => void) => () => void;
