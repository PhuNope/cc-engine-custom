// Derive the narrow Camera oracle from exact independently verified scene bytes.
// Child indices, not names or UUID guesses, identify the unique camera owner.
import { validateScene, CAMERA_PROFILE } from './stage.mjs';
function check(value, message) { if (!value) throw new Error(message); }
export function cameraExpectation(bytes, design, profile = CAMERA_PROFILE) {
    validateScene(bytes, profile);
    check(design && Object.keys(design).length === 2 &&
        ['width', 'height'].every(k => Number.isInteger(design[k]) && design[k] >= 1 && design[k] <= 4096),
        'Invalid Camera design');
    const table = JSON.parse(bytes.toString('utf8'));
    const camera = table.find(record => record.__type__ === 'cc.Camera');
    const ownerId = camera.node.__id__;
    const owner = table[ownerId];
    const reversed = [], visited = new Set();
    let id = ownerId;
    while (id !== 1) {
        check(!visited.has(id) && reversed.length < 64, 'Invalid Camera ancestry');
        visited.add(id);
        const node = table[id], parentId = node?._parent?.__id__, parent = table[parentId];
        check(node?.__type__ === 'cc.Node' && node._active === true &&
            (parent?.__type__ === 'cc.Node' || parentId === 1) && Array.isArray(parent._children),
            'Invalid or inactive Camera ancestry');
        const matches = parent._children.flatMap((ref, index) => ref?.__id__ === id ? [index] : []);
        check(matches.length === 1, 'Camera ancestry backlink mismatch');
        reversed.push(matches[0]);
        id = parentId;
    }
    check(table[1]._active === true && typeof table[1]._name === 'string' &&
        typeof owner._name === 'string', 'Invalid Camera scene identity');
    const position = ['x', 'y', 'z'].map(key => owner._lpos?.[key]);
    check(position.every(Number.isFinite), 'Invalid Camera position');
    return { scene: table[1]._name, owner: owner._name, path: reversed.reverse(), position,
        color: ['r', 'g', 'b', 'a'].map(key => camera._color[key]), projection: camera._projection };
}
