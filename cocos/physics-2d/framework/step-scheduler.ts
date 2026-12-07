/** Internal synchronous step scope. Attempt cleanup even after a solver or
 * gameplay failure. A failed task is never replayed automatically. */
export class Physics2DStepFailure extends Error {
    readonly errors: readonly unknown[];
    constructor (errors: readonly unknown[]) {
        super('PhysicsSystem2D step/cleanup failed (' + errors.length + ' errors)');
        this.name = 'Physics2DStepFailure';
        this.errors = Object.freeze([...errors]);
    }
}

/** Snapshot the queue. Tasks scheduled during this drain remain queued for a
 * subsequent scope instead of being discarded or recursively drained. */
export function drainPhysics2DTasks<T> (queue: T[], invoke: (task: T) => void): void {
    const tasks = queue.splice(0, queue.length);
    const errors: unknown[] = [];
    for (const task of tasks) {
        try { invoke(task); } catch (error) { errors.push(error); }
    }
    throwFailures(errors);
}

function throwFailures (errors: unknown[]): void {
    if (errors.length === 1) throw errors[0];
    if (errors.length > 1) throw new Physics2DStepFailure(errors);
}

export function runPhysics2DStepScope (simulate: () => void, drain: () => void, sync?: () => void): void {
    const errors: unknown[] = [];
    const attempt = (fn: () => void): void => {
        try { fn(); } catch (error) { errors.push(error); }
    };
    attempt(simulate);
    attempt(drain);
    if (sync) attempt(sync);
    throwFailures(errors);
}
