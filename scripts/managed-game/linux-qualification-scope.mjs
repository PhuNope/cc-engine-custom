// Linux qualification-only cgroup v2 ownership. No production Play routing.
// A dedicated delegated parent is mandatory; never kill a caller-supplied group.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, realpath, rmdir, statfs, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const MOUNT = '/sys/fs/cgroup';
const CGROUP2_MAGIC = 0x63677270;
const JOIN_AND_EXEC = 'printf "%s\\n" "$$" > "$1/cgroup.procs" || exit 125; shift; exec "$@"';

export function parsePopulated(events) {
    const matches = events.split('\n').filter(line => /^populated(?:\s|$)/.test(line));
    if (matches.length !== 1 || !/^populated [01]$/.test(matches[0])) {
        throw new Error('Invalid cgroup populated evidence');
    }
    return matches[0] === 'populated 1';
}

async function currentGroup() {
    if (process.platform !== 'linux') throw new Error('Linux cgroup v2 required');
    const rows = (await readFile('/proc/self/cgroup', 'utf8')).split('\n');
    const unified = rows.filter(row => row.startsWith('0::/'));
    if (unified.length !== 1) throw new Error('Unified cgroup v2 required');
    const path = await realpath(resolve(MOUNT, '.' + unified[0].slice(3)));
    if (path === MOUNT || !path.startsWith(MOUNT + '/') || (await statfs(path)).type !== CGROUP2_MAGIC) {
        throw new Error('Dedicated delegated cgroup required');
    }
    if ((await readFile(join(path, 'cgroup.type'), 'utf8')).trim() !== 'domain') {
        throw new Error('Domain cgroup required');
    }
    return path;
}

async function bounded(promise, ms, message) {
    let timer;
    try {
        return await Promise.race([promise, new Promise((_, reject) => {
            timer = setTimeout(() => reject(new Error(message)), ms);
        })]);
    } finally { clearTimeout(timer); }
}

export class LinuxQualificationScope {
    #path;
    #child;
    #exit;
    #launched = false;
    #closed = false;
    #closing = false;

    constructor(token, path) {
        if (token !== createToken) throw new Error('Use LinuxQualificationScope.create');
        this.#path = path;
    }

    static async create() {
        const parent = await currentGroup();
        const path = await mkdtemp(join(parent, 'cocos-qualification-'));
        try {
            if ((await readFile(join(path, 'cgroup.type'), 'utf8')).trim() !== 'domain'
                || parsePopulated(await readFile(join(path, 'cgroup.events'), 'utf8'))) {
                throw new Error('Fresh empty domain cgroup required');
            }
            // Capability check: cgroup.kill exists and is writable for this
            // dedicated scope. No task is launched before this succeeds.
            await writeFile(join(path, 'cgroup.kill'), '1');
            return new LinuxQualificationScope(createToken, path);
        } catch (error) {
            await rmdir(path);
            throw error;
        }
    }

    async populated() {
        if (this.#closed) throw new Error('Scope already closed');
        return parsePopulated(await readFile(join(this.#path, 'cgroup.events'), 'utf8'));
    }

    // Qualification observation only; never expose or signal member PIDs.
    // The direct child and at least one other process must occupy this
    // dedicated scope at the observation point.
    async hasAdditionalMembers() {
        if (this.#closed || this.#closing || !this.#child?.pid) {
            throw new Error('Live scope observation unavailable');
        }
        const members = (await readFile(join(this.#path, 'cgroup.procs'), 'utf8'))
            .trim().split(/\s+/).filter(Boolean);
        if (!members.every(pid => /^[1-9][0-9]*$/.test(pid))) {
            throw new Error('Invalid scope membership evidence');
        }
        const direct = String(this.#child.pid);
        return members.includes(direct) && members.some(pid => pid !== direct);
    }

    launch(executable, args = [], options = {}) {
        if (this.#launched || this.#closed || this.#closing) throw new Error('Scope launch unavailable');
        if (typeof executable !== 'string' || !executable.startsWith('/')) throw new Error('Absolute executable required');
        this.#launched = true;
        // The fixed wrapper moves itself before exec. Arguments are passed
        // positionally; no interpolation, external PID or shell override.
        const child = spawn('/bin/sh', ['-c', JOIN_AND_EXEC, 'cocos-scope', this.#path, executable, ...args],
            { ...options, shell: false, detached: false });
        this.#child = child;
        this.#exit = new Promise(resolve => {
            child.once('exit', (code, signal) => resolve({ code, signal }));
            child.on('error', () => { if (child.pid === undefined) resolve({ spawnFailed: true }); });
        });
        return { child, exit: this.#exit };
    }

    async close(timeoutMs = 5000) {
        if (this.#closed || this.#closing) throw new Error('Scope cleanup unavailable');
        if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 30000) throw new Error('Invalid cleanup deadline');
        this.#closing = true;
        try {
            // Reap the launcher first, including the pre-admission race.
            // It cannot migrate into the group after this boundary.
            if (this.#child) {
                if (this.#child.exitCode === null && this.#child.signalCode === null && this.#child.pid !== undefined) {
                    this.#child.kill('SIGKILL');
                }
                await bounded(this.#exit, timeoutMs, 'Scope direct child exit unconfirmed');
            }
            // Atomic kernel subtree kill, including concurrent forks.
            // Never signal a numeric process group or an external PID.
            await writeFile(join(this.#path, 'cgroup.kill'), '1');
            const deadline = performance.now() + timeoutMs;
            while (await this.populated()) {
                if (performance.now() >= deadline) throw new Error('Scope still populated');
                await delay(20);
            }
            await rmdir(this.#path);
            this.#closed = true;
            return { directChildExited: true, subtreeEmpty: true, scopeRemoved: true };
        } finally { this.#closing = false; }
    }
}

const createToken = Symbol('owned Linux qualification scope');
