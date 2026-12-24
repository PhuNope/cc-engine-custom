const limit = 10000;

function decimal(text, empty) {
    const value = text.trim().replace(',', '.');
    if (!value) return empty;
    if (!/^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/.test(value)) return;
    const number = Number(value);
    if (Math.abs(number) <= limit) return number;
}

export function readGap(text) {
    const gap = decimal(text);
    if (gap >= 0) return gap;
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

export function bindNumericMove(form, readout, apply, previewGap) {
    const mode = form.elements.namedItem('coordinates');
    const submit = form.querySelector('button[type=submit]');
    const fields = { x: form.elements.namedItem('dx'), y: form.elements.namedItem('dy') };
    const gapMode = mode.querySelector('[value=gap]');
    const gapFields = form.querySelector('#gapFields');
    const gap = form.elements.namedItem('gap');
    const gapAxis = form.elements.namedItem('gapAxis');
    const anchor = form.elements.namedItem('anchor');
    const inputs = [...Object.values(fields), gap];
    const message = form.querySelector('[role=alert]');
    let position, isGroup = false;
    function label(name) {
        return (mode.value === 'world' ? '' : 'Δ') + name.toUpperCase();
    }
    function clearError() {
        message.textContent = '';
        for (const input of inputs) input.removeAttribute('aria-invalid');
    }
    function spacing() {
        const distance = readGap(gap.value);
        if (mode.value !== 'gap' || distance === undefined) return;
        return { gap: distance, anchor: anchor.value, axis: gapAxis.value };
    }
    function updatePreview() {
        previewGap(spacing());
    }
    gap.addEventListener('input', updatePreview);
    gapAxis.addEventListener('change', updatePreview);
    anchor.addEventListener('change', updatePreview);
    function clear(restoreView = false) {
        previewGap(undefined, restoreView);
        for (const input of inputs) input.value = '';
        clearError();
    }
    function syncAnchors() {
        const vertical = gapAxis.value === 'y';
        anchor.options[0].textContent = vertical ? 'Neo dưới' : 'Neo trái';
        anchor.options[2].textContent = vertical ? 'Neo trên' : 'Neo phải';
    }
    gapAxis.addEventListener('change', syncAnchors);
    function syncFields() {
        const spacing = mode.value === 'gap';
        gapFields.hidden = !spacing;
        form.toggleAttribute('data-gap', spacing);
        if (spacing) {
            submit.title = 'Đặt khoảng cách giữa các mép, giữ nguyên điểm neo (Enter)';
            return;
        }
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
        anchor.value = 'center';
        if (!gapAxis.disabled) gapAxis.value = 'x';
        syncAnchors();
        clear();
        syncFields();
    }
    function updatePosition(next, group) {
        if (position === next && group === isGroup) return;
        if (group !== isGroup) {
            isGroup = group;
            gapMode.disabled = gapMode.hidden = !group;
            if (!group && mode.value === 'gap') reset();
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
        clear(true);
        syncFields();
        const first = fields.x.disabled ? fields.y : fields.x;
        (mode.value === 'gap' ? gap : first).focus();
    });
    function setAxis(axis) {
        gapAxis.disabled = axis !== 'xy';
        if (gapAxis.disabled) gapAxis.value = axis;
        syncAnchors();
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
            clear(true);
            form.closest('main').focus({ preventScroll: true });
        }
    });
    form.addEventListener('submit', event => {
        event.preventDefault();
        clearError();
        if (mode.value === 'gap') {
            const draft = spacing();
            if (!draft) {
                previewGap();
                gap.setAttribute('aria-invalid', 'true');
                message.textContent = 'Nhập khoảng cách từ 0 đến ' + limit + '.';
                gap.focus();
                return;
            }
            if (apply(draft, 'gap')) form.closest('main').focus({ preventScroll: true });
            return;
        }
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
    return { clear, setAxis, reset, updatePosition, updatePreview };
}
