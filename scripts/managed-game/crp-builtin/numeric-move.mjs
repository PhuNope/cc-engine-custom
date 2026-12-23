const limit = 10000;

function decimal(text, empty) {
    const value = text.trim().replace(',', '.');
    if (!value) return empty;
    if (!/^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(value)) return;
    const number = Number(value);
    if (Math.abs(number) <= limit) return number;
}

export function readCoordinates(horizontal, vertical, mode = 'offset') {
    const empty = mode === 'world' ? null : 0;
    const x = decimal(horizontal, empty), y = decimal(vertical, empty);
    if (x === undefined) return { invalid: 'x' };
    if (y === undefined) return { invalid: 'y' };
    return { x, y };
}

const format = new Intl.NumberFormat('vi-VN', { useGrouping: false, maximumFractionDigits: 4 });
const display = value => format.format(value).replace(/^-0$/, '0');

export function bindNumericMove(form, readout, apply) {
    const mode = form.elements.namedItem('coordinates');
    const submit = form.querySelector('button[type=submit]');
    const fields = { x: form.elements.namedItem('dx'), y: form.elements.namedItem('dy') };
    const message = form.querySelector('[role=alert]');
    let position, isGroup = false;
    function label(name) {
        return (mode.value === 'world' ? '' : 'Δ') + name.toUpperCase();
    }
    function clearError() {
        message.textContent = '';
        for (const input of Object.values(fields)) input.removeAttribute('aria-invalid');
    }
    function clear() {
        for (const input of Object.values(fields)) input.value = '';
        clearError();
    }
    function syncFields() {
        const world = mode.value === 'world';
        for (const [name, field] of Object.entries(fields)) {
            field.labels[0].querySelector('span').textContent = label(name);
            field.placeholder = world && position ? display(position[name]) : '0';
        }
        const destination = isGroup ? 'tâm nhóm' : 'vị trí thế giới';
        submit.title = world ? 'Đặt ' + destination + '. Ô trống giữ nguyên trục đó (Enter)'
            : 'Dịch đúng số đã nhập, không làm tròn theo lưới (Enter)';
    }
    function reset() {
        mode.value = 'offset';
        clear();
        syncFields();
    }
    function updatePosition(next, group) {
        if (position === next && group === isGroup) return;
        if (group !== isGroup) {
            isGroup = group;
            mode.querySelector('[value=world]').textContent = group ? 'Tâm' : 'Vị trí';
            readout.setAttribute('aria-label', group ? 'Tâm khung bao của nhóm' : 'Vị trí thế giới');
        }
        position = next;
        mode.hidden = readout.hidden = !position;
        if (!position) {
            readout.textContent = '';
            if (mode.value === 'world') reset();
            return;
        }
        const { x, y, z } = position;
        const title = group ? 'Tâm nhóm' : 'Thế giới';
        readout.textContent = title + ' · X ' + display(x) + ' · Y ' + display(y) + ' · Z ' + display(z);
        syncFields();
    }
    mode.addEventListener('change', () => {
        clear();
        syncFields();
        (fields.x.disabled ? fields.y : fields.x).focus();
    });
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
        const values = readCoordinates(fields.x.disabled ? '' : fields.x.value,
            fields.y.disabled ? '' : fields.y.value, mode.value);
        if (values.invalid) {
            const field = fields[values.invalid];
            field.setAttribute('aria-invalid', 'true');
            message.textContent = label(values.invalid) + ' cần là số từ −' + limit + ' đến ' + limit + '.';
            field.focus();
            return;
        }
        if (apply(values, mode.value)) {
            clear();
            form.closest('main').focus({ preventScroll: true });
        }
    });
    return { clear, setAxis, reset, updatePosition };
}
