// Layouts are immutable. Retain their identities so returning to the original
// snapshot also restores the viewer's unedited render path.
export function createMoveHistory(home, limit = 100) {
    const layouts = [home];
    let cursor = 0, heldKey;
    function endGroup() {
        heldKey = undefined;
    }
    function seek(index) {
        endGroup();
        if (index < 0 || index >= layouts.length) return;
        cursor = index;
        return layouts[cursor];
    }
    return {
        get committed() { return layouts[cursor]; },
        get canUndo() { return cursor > 0; },
        get canRedo() { return cursor < layouts.length - 1; },
        endGroup,
        record(layout, { key, repeat } = {}) {
            if (layout === layouts[cursor]) return;
            if (key && repeat && heldKey === key) {
                layouts[cursor] = layout;
                return;
            }
            heldKey = key;
            layouts.length = cursor + 1;
            layouts.push(layout);
            if (layouts.length > limit + 1) layouts.shift();
            cursor = layouts.length - 1;
        },
        undo: () => seek(cursor - 1),
        redo: () => seek(cursor + 1),
        reset() {
            layouts.length = 1;
            layouts[0] = home;
            seek(0);
        },
    };
}
