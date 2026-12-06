import { ShaderDeliveryAdmission } from './shader-delivery-trust';
import type { AcceptedDelivery, AuthenticatedDelivery, DeliveryAdmissionInput, DeliveryCrypto, DeliverySequenceStore, DeliveryObject, DeliveryScope } from './shader-delivery-trust';
import { ShaderDeliveryStager } from './shader-delivery-fetch';
import type { ShaderObjectCache, ShaderObjectFetcher } from './shader-delivery-fetch';
import { ShaderDeliveryValidator } from './shader-delivery-validation';

export interface ActiveShaderDelivery extends AcceptedDelivery {
    readonly manifest: Uint8Array;
    readonly signature: Uint8Array;
}

/** @engineInternal Commit active root and sequence floor as a single durable
 * compare-and-set. Never advance the sequence independently after activation.
 */
export interface ShaderActivationStore extends DeliverySequenceStore {
    readActive (namespace: string): Promise<ActiveShaderDelivery | null>;
    commitActive (namespace: string, expected: AcceptedDelivery | null, next: ActiveShaderDelivery): Promise<boolean>;
}

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function copy (value: Uint8Array, max: number): Uint8Array {
    check(value instanceof Uint8Array&&value.length>0&&value.length<=max,'Invalid activation input');
    return new Uint8Array(value);
}
function checkpoint (signal?: AbortSignal): void {
    check(!signal||!signal.aborted,'Shader activation cancelled');
}

/** Opaque session handle. Only the coordinator that issued it may use it. */
export interface ShaderPackageLease extends AcceptedDelivery {
    readonly packageId: string;
    readonly packages: readonly string[];
    readonly groups: readonly string[];
}

interface LeaseEntry {
    readonly identity: AcceptedDelivery;
    readonly objects: ReadonlyMap<string, number>;
}

/** @engineInternal Boot-root activation only, not GPU activation. A trusted
 * application supplies policy bytes independently of transport. No fallback to
 * an older root on failure. Cache is reverified on restore and before use.
 */
export class ShaderActivationCoordinator {
    private readonly admission: ShaderDeliveryAdmission;
    private readonly stager: ShaderDeliveryStager;
    private readonly validator: ShaderDeliveryValidator;
    private readonly policy: Uint8Array;
    private readonly namespace: string;
    private readonly leases = new Map<ShaderPackageLease, LeaseEntry>();
    private readonly references = new Map<string, number>();

    constructor (private readonly crypto: DeliveryCrypto, private readonly store: ShaderActivationStore,
        private readonly cache: ShaderObjectCache, fetcher: ShaderObjectFetcher,
        applicationId: string, toolchain: string, trustedPolicy: Uint8Array) {
        this.policy=copy(trustedPolicy,128*1024);
        const policy=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(this.policy));
        const id=/^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
        check(typeof policy.publisher==='string'&&id.test(policy.publisher)&&typeof policy.channel==='string'&&id.test(policy.channel),'Invalid activation policy');
        this.namespace=JSON.stringify([applicationId,policy.publisher,policy.channel]);
        this.admission=new ShaderDeliveryAdmission(crypto,store,applicationId,toolchain);
        this.stager=new ShaderDeliveryStager(this.admission,crypto,cache,fetcher);
        this.validator=new ShaderDeliveryValidator(crypto,cache);
    }

    private input (manifest: Uint8Array, signature: Uint8Array, scope: DeliveryScope = {kind:'boot'}): DeliveryAdmissionInput {
        return {manifest:copy(manifest,16*1024*1024),signature:copy(signature,4096),
            trustedPolicy:new Uint8Array(this.policy),scope};
    }

    private async requireCurrent (identity: AcceptedDelivery): Promise<void> {
        const current=await this.store.read(this.namespace);
        check(current&&current.sequence===identity.sequence&&current.manifestSha256===identity.manifestSha256,
            'Shader package lease belongs to a stale active root');
    }

    /** Stage and validate exactly one package and its dependencies from the
     * persisted active root. Never accept another manifest or advance floor.
     * Concurrent calls may repeat IO; reference counts are per session.
     */
    async loadPackage (packageId: string, signal?: AbortSignal): Promise<ShaderPackageLease> {
        checkpoint(signal);
        check(typeof packageId==='string'&&/^[A-Za-z0-9_.:/-]{1,128}$/.test(packageId),'Invalid shader package ID');
        check(this.leases.size<1024,'Shader package lease limit exceeded');
        const active=await this.store.readActive(this.namespace);
        check(active,'No active shader root');
        const input=this.input(active.manifest,active.signature,{kind:'package',id:packageId});
        const admitted=await this.admission.inspect(input);
        check(admitted.sequence===active.sequence&&admitted.manifestSha256===active.manifestSha256,'Active shader root identity mismatch');
        await this.requireCurrent(admitted);
        await this.stager.stage(input,signal);
        await this.validator.validate(input.manifest,admitted,signal);
        await this.requireCurrent(admitted);
        checkpoint(signal);
        check(this.leases.size<1024,'Shader package lease limit exceeded');
        const lease:ShaderPackageLease=Object.freeze({packageId,sequence:admitted.sequence,manifestSha256:admitted.manifestSha256,
            packages:Object.freeze(admitted.packages.slice()),groups:Object.freeze(admitted.groups.slice())});
        const objects=new Map(admitted.objects.map((o:DeliveryObject)=>[o.sha256,o.bytes]));
        this.leases.set(lease,{identity:{sequence:admitted.sequence,manifestSha256:admitted.manifestSha256},objects});
        for(const hash of objects.keys())this.references.set(hash,(this.references.get(hash)||0)+1);
        return lease;
    }

    /** Advisory counts include stale but unreleased leases. Never evict using
     * these alone (other coordinators, tabs and Boot may still need objects).
     */
    referenceCount (sha256:string):number { return this.references.get(sha256)||0; }

    releasePackage (lease:ShaderPackageLease):boolean {
        const entry=this.leases.get(lease);
        if(!entry)return false;
        this.leases.delete(lease);
        for(const hash of entry.objects.keys()){
            const count=this.references.get(hash)!;
            if(count===1)this.references.delete(hash);else this.references.set(hash,count-1);
        }
        return true;
    }

    /** Return a detached verified byte snapshot, not a GPU resource or path.
     * Check the active floor and live handle both before and after async IO.
     */
    async readPackageObject (lease:ShaderPackageLease, sha256:string, signal?:AbortSignal):Promise<Uint8Array>{
        checkpoint(signal);
        const entry=this.leases.get(lease);
        check(entry,'Unknown or released shader package lease');
        const size=entry.objects.get(sha256);
        check(size!==undefined,'Shader object outside package lease');
        await this.requireCurrent(entry.identity);
        const raw=await this.cache.read(sha256);
        check(raw instanceof Uint8Array&&raw.length===size,'Missing or invalid leased shader object');
        const bytes=new Uint8Array(raw);
        check(await this.crypto.sha256(bytes)===sha256,'Leased shader object hash mismatch');
        await this.requireCurrent(entry.identity);
        checkpoint(signal);
        check(this.leases.get(lease)===entry,'Shader package lease released during read');
        return bytes;
    }
    async activate (manifest: Uint8Array, signature: Uint8Array, signal?: AbortSignal): Promise<AuthenticatedDelivery> {
        checkpoint(signal);
        const input=this.input(manifest,signature);
        await this.stager.stage(input,signal);
        const admitted=await this.admission.inspect(input);
        await this.validator.validate(input.manifest,admitted,signal);
        const prior=await this.store.read(this.namespace);
        check(!prior||admitted.sequence>prior.sequence||(admitted.sequence===prior.sequence&&
            admitted.manifestSha256===prior.manifestSha256),'Activation rollback or conflict');
        checkpoint(signal);
        // Cancellation is honored before commit. Once committed, report success
        // even if cancellation races with the transaction's completion.
        check(await this.store.commitActive(this.namespace,prior,{sequence:admitted.sequence,
            manifestSha256:admitted.manifestSha256,manifest:input.manifest,signature:input.signature}),'Concurrent shader activation; retry');
        return admitted;
    }
    async restore (signal?: AbortSignal): Promise<AuthenticatedDelivery|null> {
        checkpoint(signal);
        const active=await this.store.readActive(this.namespace);
        if(!active)return null;
        const input=this.input(active.manifest,active.signature);
        const admitted=await this.admission.inspect(input);
        check(admitted.sequence===active.sequence&&admitted.manifestSha256===active.manifestSha256,'Active shader root identity mismatch');
        await this.validator.validate(input.manifest,admitted,signal);
        const current=await this.store.read(this.namespace);
        check(current&&current.sequence===active.sequence&&current.manifestSha256===active.manifestSha256,'Active shader root changed during restore');
        checkpoint(signal);return admitted;
    }
}
