// Developer pages only. Observe the primary command buffer without reordering draws.
export function traceDraws(command, owners, order) {
    const original = command.draw;
    const own = Object.hasOwn(command, 'draw');
    command.draw = function (assembler, ...args) {
        const value = original.call(this, assembler, ...args);
        order.push(owners.get(assembler) ?? 'unknown');
        return value;
    };
    return () => {
        if (own) command.draw = original;
        else delete command.draw;
    };
}
