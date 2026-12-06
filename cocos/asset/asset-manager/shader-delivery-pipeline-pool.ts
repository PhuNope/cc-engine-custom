import type { ShaderActivationCoordinator, ShaderBinaryPipeline, ShaderPackageLease } from './shader-delivery-activation';

/** @engineInternal One pool is bound to a single device and compatible render
 * context. Factory must reject unsupported descriptor/binary/target, own
 * partial-create cleanup, and defer retirement until GPU work is complete.
 * No source compilation fallback is permitted. Device loss requires closing
 * this pool and creating a new factory/pool, not reusing old handles.
 */
export interface BinaryPipelineFactory<Resource extends object> {
    create (input: ShaderBinaryPipeline): Resource;
    retire (resource: Resource): void;
}

export interface ShaderPipelineLease {
    readonly manifestSha256: string;
    readonly sequence: number;
    readonly pipelineKey: string;
}

interface Shared<Resource> {
    readonly resource: Resource;
    refs: number;
}
interface Entry {
    readonly key: string;
    readonly packageLease: ShaderPackageLease;
}
function check (condition: unknown,message: string): asserts condition {
    if(!condition)throw new Error(message);
}
function checkpoint(signal?:AbortSignal):void {
    check(!signal||!signal.aborted,'Shader pipeline operation cancelled');
}

/** @engineInternal Device-local pipeline ownership; no GPU qualification.
 * Serialized operations avoid duplicate creation and release/use races inside
 * this pool. The factory and submit callback are trusted renderer code.
 */
export class ShaderPipelinePool<Resource extends object> {
    private readonly shared = new Map<string,Shared<Resource>>();
    private readonly leases = new Map<ShaderPipelineLease,Entry>();
    private tail:Promise<void> = Promise.resolve();
    private closed=false;
    private failed=false;

    constructor(private readonly coordinator:ShaderActivationCoordinator,
        private readonly factory:BinaryPipelineFactory<Resource>) {}

    private enqueue<T>(operation:()=>Promise<T>|T):Promise<T>{
        const next=this.tail.then(operation);
        this.tail=next.then(()=>{},()=>{});
        return next;
    }

    private available():void {
        check(!this.closed&&!this.failed,'Shader pipeline pool closed or retirement failed');
    }

    private retire(resource:Resource):void {
        try{this.factory.retire(resource);}
        catch(error){this.failed=true;throw error;}
    }

    acquire(packageId:string,groupKey:string,pipelineKey:string,signal?:AbortSignal):Promise<ShaderPipelineLease>{
        return this.enqueue(async()=>{
            this.available();checkpoint(signal);
            check(this.leases.size<1024,'Shader pipeline lease limit exceeded');
            const pkg=await this.coordinator.loadPackage(packageId,signal);
            let created:Resource|undefined;
            try{
                const input=await this.coordinator.readBinaryPipeline(pkg,groupKey,pipelineKey,signal);
                // Same exact compiled manifest+pipeline under the same signed
                // release. No speculative sharing by artifact hash alone.
                const key=JSON.stringify([input.sequence,input.manifestSha256,input.compiledSha256,input.pipelineKey]);
                let shared=this.shared.get(key);
                if(!shared){
                    created=this.factory.create(input);
                    check(created!==null&&typeof created==='object','Invalid binary pipeline resource');
                    shared={resource:created,refs:0};
                }
                await this.coordinator.assertPackageCurrent(pkg,signal);
                this.available();checkpoint(signal);
                const lease:ShaderPipelineLease=Object.freeze({manifestSha256:input.manifestSha256,
                    sequence:input.sequence,pipelineKey:input.pipelineKey});
                if(created!==undefined){this.shared.set(key,shared);created=undefined;}
                shared.refs++;
                this.leases.set(lease,{key,packageLease:pkg});
                return lease;
            }catch(error){
                try{if(created!==undefined&&created!==null&&typeof created==='object')this.retire(created);}
                finally{this.coordinator.releasePackage(pkg);}
                throw error;
            }
        });
    }

    /** Synchronous renderer submission only. Do not retain the resource or
     * schedule future submissions from this callback. A root may change
     * in another process immediately after the floor check; global atomic GPU
     * activation is a separate renderer responsibility.
     */
    submit(lease:ShaderPipelineLease,record:(resource:Resource)=>void,signal?:AbortSignal):Promise<void>{
        return this.enqueue(async()=>{
            this.available();checkpoint(signal);
            const entry=this.leases.get(lease);
            check(entry,'Unknown or released shader pipeline lease');
            await this.coordinator.assertPackageCurrent(entry.packageLease,signal);
            checkpoint(signal);
            // Factory owns actual queue/fence tracking and deferred destruction.
            const result:unknown=record(this.shared.get(entry.key)!.resource);
            check(result===undefined,'Pipeline submission callback must be synchronous and return void');
        });
    }

    referenceCount(lease:ShaderPipelineLease):number{
        const entry=this.leases.get(lease);
        return entry?this.shared.get(entry.key)!.refs:0;
    }

    private releaseNow(lease:ShaderPipelineLease):boolean{
        const entry=this.leases.get(lease);
        if(!entry)return false;
        this.leases.delete(lease);
        const shared=this.shared.get(entry.key)!;
        shared.refs--;
        try{
            if(shared.refs===0){
                this.shared.delete(entry.key);
                this.retire(shared.resource);
            }
        }finally{this.coordinator.releasePackage(entry.packageLease);}
        return true;
    }
    release(lease:ShaderPipelineLease):Promise<boolean>{
        return this.enqueue(()=>this.releaseNow(lease));
    }

    /** Retire all owned resources even if one retirement fails. Once closed,
     * no acquire/submit is permitted. Repeated close is harmless. */
    close():Promise<void>{
        return this.enqueue(()=>{
            if(this.closed)return;
            this.closed=true;
            let failure:unknown;let hasFailure=false;
            for(const lease of Array.from(this.leases.keys())){
                try{this.releaseNow(lease);}
                catch(error){if(!hasFailure){failure=error;hasFailure=true;}}
            }
            if(hasFailure)throw failure;
        });
    }
}
