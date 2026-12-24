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

export function bindLayoutExport(button, status, readJson) {
    let timeout;
    button.addEventListener('click', () => {
        clearTimeout(timeout);
        try {
            download(readJson());
            status.textContent = 'Đã tạo JSON từ các vị trí đã áp dụng';
        } catch (error) {
            console.error(error);
            status.textContent = 'Không thể xuất bố cục. Hãy thử lại.';
        }
        timeout = setTimeout(() => { status.textContent = ''; }, 3000);
    });
    button.disabled = false;
}
