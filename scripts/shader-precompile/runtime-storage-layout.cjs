'use strict';
const MAX_BYTES=16777216;
// Runtime-sized storage blocks carry the reflected tail offset and stride.
// minBytes is a conservative minimum binding range for one element, never
// an allocation recommendation or a proof of safe shader indexing.
function normalizeRuntimeArray(value,kind,minBytes) {
    if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
        Object.keys(value).length!==2||!Object.hasOwn(value,'offset')||!Object.hasOwn(value,'stride')||
        !['storage-buffer','read-only-storage-buffer'].includes(kind))
        throw Error('Invalid runtime storage array');
    const {offset,stride}=value;
    if(!Number.isSafeInteger(offset)||offset<0||offset%4||
        !Number.isSafeInteger(stride)||stride<4||stride%4||
        offset+stride>MAX_BYTES||minBytes!==offset+stride)
        throw Error('Invalid runtime storage array range');
    return {offset,stride};
}
function sameRuntimeArray(a,b) {
    return a===undefined&&b===undefined||!!a&&!!b&&a.offset===b.offset&&a.stride===b.stride;
}
module.exports={normalizeRuntimeArray,sameRuntimeArray};
