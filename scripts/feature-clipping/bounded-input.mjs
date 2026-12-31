// Trusted local manifest directory; no hostile concurrent filesystem sandbox.
// Node 22.16/libuv Windows path-stat uses GetFileInformationByName while
// handle-stat uses NtQueryVolumeInformationFile (different volume-serial
// representation). Compare identities in the same acquisition domain and
// corroborate path-to-handle inode/metadata; never drop handle volume checks.
// https://github.com/nodejs/node/blob/v22.16.0/deps/uv/src/win/fs.c#L1573-L1689
import { constants } from 'node:fs';
import { open, lstat, realpath } from 'node:fs/promises';
import { basename } from 'node:path';

const metadata = (a,b) => a.isFile() && b.isFile() &&
    a.ino !== 0n && a.ino === b.ino && a.size === b.size &&
    a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;
export const sameSnapshot = (a,b) => metadata(a,b) && a.dev === b.dev;
export const samePathToHandle = (a,b,platform) =>
    metadata(a,b) && (platform === 'win32' || a.dev === b.dev);

export async function readBounded(path, max, canonical) {
    const opts = { bigint: true };
    const before = await lstat(path, opts);
    if (!before.isFile() || before.size < 1n || before.size > BigInt(max)) throw Error('Invalid file type or byte budget: ' + basename(path));
    if (await realpath(path) !== canonical) throw Error('Input path changed before reading: ' + basename(path));
    const flags = constants.O_RDONLY | (process.platform !== 'win32' ? (constants.O_NOFOLLOW ?? 0) : 0);
    const handle = await open(path, flags);
    try {
        const opened = await handle.stat(opts);
        if (!samePathToHandle(before, opened, process.platform)) {
            throw Error('Input identity or metadata changed before reading: ' + basename(path));
        }
        const buffer = Buffer.alloc(Number(opened.size) + 1);
        let offset = 0;
        while (offset < buffer.length) {
            const { bytesRead } = await handle.read(buffer, offset, buffer.length - offset, null);
            if (!bytesRead) break;
            offset += bytesRead;
        }
        // Same-domain volume/inode/stat checks on both sides. Reopen the
        // original path and verify it still denotes the exact opened file,
        // even when Windows path stat and handle stat use different dev IDs.
        const after = await handle.stat(opts);
        const pathAfter = await lstat(path, opts);
        if (BigInt(offset) !== opened.size || !sameSnapshot(opened, after) ||
            !sameSnapshot(before, pathAfter) || await realpath(path) !== canonical) {
            throw Error('Input changed during read: ' + basename(path));
        }
        const witness = await open(path, flags);
        try {
            if (!sameSnapshot(opened, await witness.stat(opts)) ||
                !sameSnapshot(opened, await handle.stat(opts)) ||
                !sameSnapshot(before, await lstat(path, opts)) ||
                await realpath(path) !== canonical) {
                throw Error('Input identity changed during read: ' + basename(path));
            }
        } finally {
            await witness.close();
        }
        return buffer.subarray(0, offset);
    } finally {
        await handle.close();
    }
}
