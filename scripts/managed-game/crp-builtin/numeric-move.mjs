const limit = 10000;

function decimal(text) {
    const value = text.trim().replace(',', '.');
    if (!value) return 0;
    if (!/^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(value)) return;
    const number = Number(value);
    if (Math.abs(number) <= limit) return number;
}

export function readOffsets(horizontal, vertical) {
    const x = decimal(horizontal), y = decimal(vertical);
    if (x === undefined) return { invalid: 'x' };
    if (y === undefined) return { invalid: 'y' };
    return { x, y };
}

export function bindNumericMove(form, apply) {
    const fields = { x: form.elements.namedItem('dx'), y: form.elements.namedItem('dy') };
    const message = form.querySelector('[role=alert]');
    function clearError() {
        message.textContent = '';
        for (const input of Object.values(fields)) input.removeAttribute('aria-invalid');
    }
    function clear() {
        form.reset();
        clearError();
    }
    function setAxis(axis) {
        clearError();
        for (const [name, input] of Object.entries(fields)) {
            input.disabled = axis !== 'xy' && axis !== name;
            if (input.disabled) input.value = '';
        }
    }
    form.addEventListener('input', clearError);
    form.addEventListener('keydown', event => {
        if (event.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            clear();
            form.closest('main').focus({ preventScroll: true });
        }
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        clearError();
        const delta = readOffsets(fields.x.disabled ? '' : fields.x.value, fields.y.disabled ? '' : fields.y.value);
        if (delta.invalid) {
            const field = fields[delta.invalid];
            field.setAttribute('aria-invalid', 'true');
            message.textContent = 'Δ' + delta.invalid.toUpperCase() + ' cần là số từ −' + limit + ' đến ' + limit + '.';
            field.focus();
            return;
        }
        if (apply(delta)) {
            clear();
            form.closest('main').focus({ preventScroll: true });
        }
    });
    return { setAxis, clear };
}
