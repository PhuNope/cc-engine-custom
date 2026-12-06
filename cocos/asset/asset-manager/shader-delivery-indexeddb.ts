import type { AcceptedDelivery } from './shader-delivery-trust';
import type { ShaderObjectCache } from './shader-delivery-fetch';
import type { ActiveShaderDelivery, ShaderActivationStore } from './shader-delivery-activation';

const SHA = /^[0-9a-f]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const MAX_OBJECT = 16 * 1024 * 1024;
const SEQUENCES = 'sequences';
const OBJECTS = 'objects';

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function namespaceKey (namespace: string): void {
    check(typeof namespace === 'string' && namespace.length <= 400, 'Invalid delivery namespace');
    const parts = JSON.parse(namespace);
    check(Array.isArray(parts) && parts.length === 3 &&
        parts.every((p) => typeof p === 'string' && ID.test(p)) &&
        JSON.stringify(parts) === namespace, 'Invalid delivery namespace');
}
function sequenceValue (value: unknown): AcceptedDelivery {
    check(value !== null && typeof value === 'object', 'Corrupt delivery sequence');
    const state = value as AcceptedDelivery;
    check(Number.isSafeInteger(state.sequence) && state.sequence >= 1 &&
        typeof state.manifestSha256 === 'string' && SHA.test(state.manifestSha256), 'Corrupt delivery sequence');
    return {sequence:state.sequence,manifestSha256:state.manifestSha256};
}
function same (a: AcceptedDelivery | null, b: AcceptedDelivery | null): boolean {
    return a === null || b === null ? a === b : a.sequence === b.sequence && a.manifestSha256 === b.manifestSha256;
}
function storedSequence (value: unknown, namespace: string): AcceptedDelivery | null {
    if (value === undefined) return null;
    check(value !== null && typeof value === 'object' && (value as {namespace:string}).namespace === namespace &&
        (Object.keys(value).length === 3 || Object.keys(value).length === 5), 'Corrupt delivery sequence record');
    if (Object.keys(value).length === 5) activeValue(value);
    return sequenceValue(value);
}

function activeValue (value: unknown): ActiveShaderDelivery {
    const state=sequenceValue(value);
    const row=value as ActiveShaderDelivery;
    check(row.manifest instanceof Uint8Array&&row.manifest.length>0&&row.manifest.length<=MAX_OBJECT&&
        row.signature instanceof Uint8Array&&row.signature.length>0&&row.signature.length<=4096,'Corrupt active shader root');
    return {...state,manifest:new Uint8Array(row.manifest),signature:new Uint8Array(row.signature)};
}

/** @engineInternal Browser-only persistent adapter. Both CAS and object
 * replacement complete only after the IndexedDB transaction commits.
 * Origin data clearing/eviction or hostile same-origin code can erase trust;
 * this is not hardware-backed rollback-resistant storage.
 */
export class IndexedDbShaderDeliveryStore implements ShaderActivationStore {
    private constructor (private readonly db: IDBDatabase) {
        db.onversionchange = (): void => db.close();
    }

    static open (factory: IDBFactory, databaseName: string): Promise<IndexedDbShaderDeliveryStore> {
        check(typeof databaseName === 'string' && ID.test(databaseName), 'Invalid shader delivery database name');
        return new Promise((resolve,reject) => {
            const request = factory.open('cocos-shader-delivery-' + databaseName,1);
            let blocked = false;
            request.onupgradeneeded = (): void => {
                if (blocked) { request.transaction!.abort(); return; }
                request.result.createObjectStore(SEQUENCES,{keyPath:'namespace'});
                request.result.createObjectStore(OBJECTS,{keyPath:'sha256'});
            };
            request.onblocked = (): void => { blocked = true; reject(new Error('Shader delivery database blocked')); };
            request.onerror = (): void => reject(request.error || new Error('Cannot open shader delivery database'));
            request.onsuccess = (): void => {
                if (blocked) { request.result.close(); return; }
                if (!request.result.objectStoreNames.contains(SEQUENCES) || !request.result.objectStoreNames.contains(OBJECTS)) {
                    request.result.close(); reject(new Error('Invalid shader delivery database schema')); return;
                }
                resolve(new IndexedDbShaderDeliveryStore(request.result));
            };
        });
    }

    close (): void { this.db.close(); }

    private transaction<T> (name: string, mode: IDBTransactionMode,
        run: (store: IDBObjectStore, done: (value:T)=>void, fail:(error:unknown)=>void)=>void): Promise<T> {
        return new Promise<T>((resolve,reject) => {
            const tx = this.db.transaction(name,mode);
            let result: T;
            let ready = false;
            let failure: unknown;
            const fail = (error: unknown): void => {
                failure = error;
                try { tx.abort(); } catch (_) { reject(error); }
            };
            tx.onabort = (): void => reject(failure || tx.error || new Error('Shader delivery transaction aborted'));
            tx.onerror = (): void => { /* Default event handling aborts transaction. */ };
            tx.oncomplete = (): void => {
                if (ready) resolve(result);
                else reject(new Error('Shader delivery transaction missing result'));
            };
            try {
                run(tx.objectStore(name),(value) => { result = value; ready = true; },fail);
            } catch (error) { fail(error); }
        });
    }

    /** Separate typed object port, sharing the database lifetime. */
    readonly cache: ShaderObjectCache = {
        read: (sha256) => this.readObject(sha256),
        put: (sha256,bytes) => this.putObject(sha256,bytes),
    };

    read (key: string): Promise<AcceptedDelivery | null> {
        namespaceKey(key);
        return this.transaction<AcceptedDelivery|null>(SEQUENCES,'readonly',(store,done,fail) => {
            const request = store.get(key);
            request.onsuccess = (): void => {
                try { done(storedSequence(request.result,key)); } catch (error) { fail(error); }
            };
        });
    }

    compareAndSet (namespace: string, expected: AcceptedDelivery | null, next: AcceptedDelivery): Promise<boolean> {
        namespaceKey(namespace);
        const before = expected === null ? null : sequenceValue(expected);
        const after = sequenceValue(next);
        check(before === null || after.sequence > before.sequence || same(before,after), 'Nonmonotonic delivery acceptance');
        return this.transaction<boolean>(SEQUENCES,'readwrite',(store,done,fail) => {
            const request = store.get(namespace);
            request.onsuccess = (): void => {
                try {
                    const stored=storedSequence(request.result,namespace);
                    if (!same(stored,before)) { done(false); return; }
                    if (request.result && Object.keys(request.result).length===5) {
                        // A legacy sequence-only caller cannot discard the active root.
                        check(same(stored,after),'Active shader root requires atomic activation');
                        done(true);return;
                    }
                    const write = store.put({namespace,...after});
                    write.onsuccess = (): void => done(true);
                } catch (error) { fail(error); }
            };
        });
    }

    readActive (namespace: string): Promise<ActiveShaderDelivery|null> {
        namespaceKey(namespace);
        return this.transaction<ActiveShaderDelivery|null>(SEQUENCES,'readonly',(store,done,fail)=>{
            const request=store.get(namespace);
            request.onsuccess=():void=>{
                try {
                    const floor=storedSequence(request.result,namespace);
                    if(!floor){done(null);return;}
                    // Legacy sequence-only row is not a restorable active release.
                    check(Object.keys(request.result).length===5,'No active root for accepted shader sequence');
                    done(activeValue(request.result));
                }catch(error){fail(error);}
            };
        });
    }

    commitActive (namespace: string, expected: AcceptedDelivery|null, next: ActiveShaderDelivery): Promise<boolean> {
        namespaceKey(namespace);
        const before=expected===null?null:sequenceValue(expected), after=activeValue(next);
        check(before===null||after.sequence>before.sequence||same(before,after),'Nonmonotonic shader activation');
        return this.transaction<boolean>(SEQUENCES,'readwrite',(store,done,fail)=>{
            const request=store.get(namespace);
            request.onsuccess=():void=>{
                try {
                    if(!same(storedSequence(request.result,namespace),before)){done(false);return;}
                    const write=store.put({namespace,...after});
                    write.onsuccess=():void=>done(true);
                }catch(error){fail(error);}
            };
        });
    }

    private readObject (sha256: string): Promise<Uint8Array|null> {
        check(typeof sha256 === 'string' && SHA.test(sha256),'Invalid shader cache digest');
        return this.transaction<Uint8Array|null>(OBJECTS,'readonly',(store,done,fail) => {
            const request = store.get(sha256);
            request.onsuccess = (): void => {
                try {
                    const record = request.result;
                    if (record === undefined) { done(null); return; }
                    // Invalid cache records are not trusted. Empty byte array
                    // explicitly distinguishes a bad record from a cache miss.
                    if (!record || record.sha256 !== sha256 || !(record.bytes instanceof Uint8Array) ||
                        record.bytes.length === 0 || record.bytes.length > MAX_OBJECT) { done(new Uint8Array(0)); return; }
                    done(new Uint8Array(record.bytes));
                } catch (error) { fail(error); }
            };
        });
    }

    private putObject (sha256: string, bytes: Uint8Array): Promise<void> {
        check(typeof sha256 === 'string' && SHA.test(sha256) && bytes instanceof Uint8Array &&
            bytes.length > 0 && bytes.length <= MAX_OBJECT,'Invalid shader cache object');
        const copy = new Uint8Array(bytes);
        return this.transaction<void>(OBJECTS,'readwrite',(store,done) => {
            const request = store.put({sha256,bytes:copy});
            request.onsuccess = (): void => done(undefined);
        });
    }
}
