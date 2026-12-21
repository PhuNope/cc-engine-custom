import type { RenderQueue } from './render-graph';

// The render graph recycles queue objects. Clear unconsumed callbacks at
// beginSetup before pool reuse, including after a failed graph build.
export const webGL2QueueCommands = new Map<RenderQueue, () => void>();
