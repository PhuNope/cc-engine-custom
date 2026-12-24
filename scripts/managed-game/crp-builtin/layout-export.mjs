function identity({ uuid, name }) {
    if (typeof uuid !== 'string' || !uuid.trim() || typeof name !== 'string' || !name.trim()) {
        throw Error('Missing layout identity');
    }
    return { uuid, name };
}

// The shared-mesh fixture places all owners directly under an identity scene root.
export function serializeLayout(scene, owners, positions) {
    if (!owners.length || owners.length !== positions.length) throw Error('Incomplete layout');
    const ids = new Set();
    const nodes = Array.from(owners, (owner, index) => {
        const { uuid, name } = identity(owner);
        if (ids.has(uuid)) throw Error('Duplicate layout owner');
        ids.add(uuid);
        const { x, y, z } = positions[index];
        if (![x, y, z].every(Number.isFinite)) throw Error('Invalid layout position');
        return { uuid, name, position: { x, y, z } };
    });
    return JSON.stringify({
        format: 'cocos-rust-layout', version: 1, space: 'world', scene: identity(scene), nodes,
    }, null, 2) + '\n';
}

function download(json) {
    const link = document.createElement('a');
    link.download = 'runtime-shared-mesh.layout.json';
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
    try {
        link.href = url;
        document.body.append(link);
        link.click();
    } finally {
        link.remove();
        // Give the browser time to start the download before releasing its URL.
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
}

const statusTimers = new WeakMap();
function showLayoutStatus(status, message) {
    clearTimeout(statusTimers.get(status));
    status.textContent = message;
    const timer = setTimeout(() => {
        status.textContent = '';
        statusTimers.delete(status);
    }, 3000);
    timer.unref?.(); // Node test timers need not keep the process alive.
    statusTimers.set(status, timer);
}

export function bindLayoutExport(button, status, readJson) {
    button.addEventListener('click', () => {
        try {
            download(readJson());
            showLayoutStatus(status, 'Đã tạo JSON từ các vị trí đã áp dụng');
        } catch (error) {
            console.error(error);
            showLayoutStatus(status, 'Không thể xuất bố cục. Hãy thử lại.');
        }
    });
    button.disabled = false;
}

// Import only the committed world-space positions that this XY viewer can apply.
// Validate the entire document before returning a new immutable history snapshot.
const maxLayoutBytes = 1024 * 1024;
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const sameIdentity = (a, b) => isObject(a) && a.uuid === b.uuid && a.name === b.name;
const samePositions = (a, b) => a.every((p, i) => p.x === b[i].x && p.y === b[i].y && p.z === b[i].z);

export function parseLayout(json, scene, owners, home, current) {
    if (typeof json !== 'string' || json.length > maxLayoutBytes) throw Error('JSON quá lớn');
    let value;
    try { value = JSON.parse(json); }
    catch { throw Error('JSON không hợp lệ'); }
    if (!isObject(value) || value.format !== 'cocos-rust-layout' || value.version !== 1 || value.space !== 'world') {
        throw Error('Định dạng hoặc phiên bản không hỗ trợ');
    }
    if (!sameIdentity(value.scene, identity(scene))) throw Error('JSON không thuộc scene này');
    if (!owners.length || owners.length !== home.length || owners.length !== current.length ||
        !Array.isArray(value.nodes) || value.nodes.length !== owners.length) throw Error('Thiếu hoặc thừa vật thể');
    const expected = new Map(owners.map((owner, i) => [identity(owner).uuid, i]));
    if (expected.size !== owners.length) throw Error('UUID scene bị trùng');
    const next = new Array(owners.length);
    for (const node of value.nodes) {
        const i = isObject(node) ? expected.get(node.uuid) : undefined;
        if (i === undefined || next[i] || !sameIdentity(node, owners[i])) throw Error('UUID hoặc tên vật thể không khớp');
        const p = node.position;
        if (!isObject(p) || ![p.x, p.y, p.z].every(n => Number.isFinite(n) && Number.isFinite(Math.fround(n)))) {
            throw Error('Tọa độ không hợp lệ');
        }
        if (p.z !== home[i].z) throw Error('Viewer chỉ hỗ trợ di chuyển XY; không thể đổi Z');
        next[i] = { x: p.x, y: p.y, z: p.z };
    }
    if (samePositions(next, current)) return current;
    return samePositions(next, home) ? home : next;
}

export function bindLayoutImport(button, input, status, readState, applyJson) {
    let busy = false;
    button.addEventListener('click', () => {
        if (!busy && readState()) input.click();
        else if (!busy) showLayoutStatus(status, 'Hãy kết thúc thao tác hiện tại trước khi nhập');
    });
    input.addEventListener('change', async () => {
        const file = input.files?.[0];
        input.value = ''; // allow reselecting the same file after a failure or undo
        const before = readState();
        if (!file || busy) return;
        if (!before) {
            showLayoutStatus(status, 'Hãy kết thúc thao tác hiện tại trước khi nhập');
            return;
        }
        busy = button.disabled = true;
        try {
            if (file.size > maxLayoutBytes) throw Error('JSON quá lớn (tối đa 1 MiB)');
            const text = await file.text();
            if (readState() !== before) throw Error('Bố cục đã thay đổi. Hãy nhập lại');
            showLayoutStatus(status, applyJson(text, before)
                ? 'Đã nhập bố cục · có thể Hoàn tác'
                : 'Bố cục đã giống hiện tại');
        } catch (error) {
            showLayoutStatus(status, 'Không thể nhập: ' + (error instanceof Error ? error.message : 'Lỗi đọc tệp'));
        } finally {
            busy = button.disabled = false;
        }
    });
    button.disabled = false;
}
