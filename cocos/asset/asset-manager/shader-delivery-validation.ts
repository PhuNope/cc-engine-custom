import type { AuthenticatedDelivery, DeliveryCrypto } from './shader-delivery-trust';
import type { ShaderObjectCache } from './shader-delivery-fetch';

type Json = Record<string, any>;
const SHA = /^[0-9a-f]{64}$/;

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function object (value: unknown): Json {
    check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Expected shader metadata object');
    return value as Json;
}
function exact (value: unknown, keys: string[]): Json {
    const result = object(value);
    check(Object.keys(result).length === keys.length &&
        keys.every((key) => Object.prototype.hasOwnProperty.call(result,key)), 'Unexpected shader metadata fields');
    return result;
}
function list (value: unknown, max: number): any[] {
    check(Array.isArray(value) && value.length > 0 && value.length <= max, 'Invalid shader metadata list');
    return value;
}
function sha (value: unknown): string {
    check(typeof value === 'string' && SHA.test(value), 'Invalid shader metadata digest');
    return value;
}
function id (value: unknown): string {
    check(typeof value === 'string' && value.length > 0 && value.length <= 256, 'Invalid shader metadata identity');
    return value;
}
function integer (value: unknown, min: number, max: number): number {
    check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 'Invalid shader metadata integer');
    return value;
}
function equal (a: unknown, b: unknown, depth = 0): boolean {
    if (a === b) return true;
    if (depth > 16 || a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
    if (Array.isArray(a) || Array.isArray(b)) {
        return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((v,i) => equal(v,b[i],depth+1));
    }
    const x=object(a), y=object(b), keys=Object.keys(x);
    return keys.length===Object.keys(y).length && keys.every(k=>Object.prototype.hasOwnProperty.call(y,k)&&equal(x[k],y[k],depth+1));
}
function parse (bytes: Uint8Array): Json {
    return object(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)));
}

/** @engineInternal A second, read-only gate for an authenticated scope.
 * Validates package projections, wrapper/provenance/compiled identities,
 * references and SPIR-V headers. Not a reflection, compiler or GPU verifier.
 * Caller must authenticate the root with ShaderDeliveryAdmission first.
 */
export class ShaderDeliveryValidator {
    constructor (private readonly crypto: DeliveryCrypto, private readonly cache: ShaderObjectCache) {}

    async validate (manifest: Uint8Array, admitted: AuthenticatedDelivery, signal?: AbortSignal): Promise<void> {
        const checkpoint=():void=>check(!signal||!signal.aborted,'Shader validation cancelled');
        checkpoint();
        const snapshot=new Uint8Array(manifest);
        check(await this.crypto.sha256(snapshot)===admitted.manifestSha256,'Validation manifest identity mismatch');
        const root=parse(snapshot);
        const sizes=new Map(admitted.objects.map(o=>[o.sha256,o.bytes]));
        const read=async(hash:unknown):Promise<Uint8Array>=>{
            checkpoint();
            const key=sha(hash), size=sizes.get(key);
            check(size!==undefined,'Object outside authenticated scope');
            const value=await this.cache.read(key);
            check(value instanceof Uint8Array&&value.length===size,'Missing or invalid staged object');
            const bytes=new Uint8Array(value);
            check(await this.crypto.sha256(bytes)===key,'Staged object hash mismatch');
            checkpoint();return bytes;
        };
        const json=async(hash:unknown):Promise<Json>=>parse(await read(hash));
        const groups=new Map<string,Json>(root.groups.map((g:Json)=>[g.groupKey,g]));
        const packages=new Map<string,Json>(root.plan.packages.map((p:Json)=>[p.id,p]));
        const direct=new Map<string,Set<string>>();
        for(const p of packages.values()) for(const key of p.directGroups){
            if(!direct.has(key))direct.set(key,new Set());
            direct.get(key)!.add(p.id);
        }
        for(const packageId of admitted.packages){
            const p=packages.get(packageId)!;
            const required:Json[]=p.requiredGroups.map((key:string)=>groups.get(key)!);
            const objects:Json=Object.create(null);
            for(const group of required) for(const hash of Object.values(group.files)){
                const key=sha(hash);check(sizes.has(key),'Package payload outside scope');objects[key]=sizes.get(key);
            }
            const uniqueBytes=Object.values(objects).reduce((a,b)=>a+b,0);
            const expected={version:1,status:'shader-package-published',target:admitted.target,
                toolchainSha256:admitted.toolchainSha256,package:p,groups:required,objects,uniqueBytes,runtimeQualified:false};
            check(equal(await json(root.packageManifests[packageId]),expected),'Package manifest projection mismatch: '+packageId);
        }
        for(const key of admitted.groups){
            const files=groups.get(key)!.files;
            const wrapper=exact(await json(files['prepared-bundle.json']),['version','status','target','buildQualified','runtimeQualified','requestSha256','preparationSha256','manifestSha256']);
            check(wrapper.version===1&&wrapper.status==='prepared-shaders-published'&&wrapper.target===admitted.target&&
                wrapper.buildQualified===false&&wrapper.runtimeQualified===false&&wrapper.requestSha256===files['request.json']&&
                wrapper.preparationSha256===files['preparation.json']&&wrapper.manifestSha256===files['compiled/shader-artifacts.json'],'Prepared wrapper identity mismatch');
            const request=exact(await json(wrapper.requestSha256),['version','request','effectDescriptor','artifactManifest','sourceManifest','pipelineManifest']);
            const provenance=exact(await json(wrapper.preparationSha256),['version','requestSha256','catalogSha256','discoveryFingerprint','groupKey','sourceFingerprint','mode','variants']);
            check(request.version===1&&request.request.features.target===admitted.target&&
                request.request.toolchainSha256===admitted.toolchainSha256&&provenance.version===1&&
                provenance.groupKey===key&&provenance.requestSha256===wrapper.requestSha256,'Preparation identity mismatch');
            for(const field of ['catalogSha256','discoveryFingerprint','sourceFingerprint'])sha(provenance[field]);
            check(['reflected','material','ui-mask','dynamic-material','dynamic-ui-mask'].indexOf(provenance.mode)>=0,'Invalid preparation mode');
            const compiled=exact(await json(wrapper.manifestSha256),['version','status','target','binaryFormat','buildQualified','runtimeQualified','toolchainSha256','effect','pipelineFingerprint','stages','artifacts','pipelines']);
            check(compiled.version===1&&compiled.status==='compiled-stages-exported'&&compiled.target===admitted.target&&
                compiled.binaryFormat==='spirv-vulkan1.1'&&compiled.toolchainSha256===admitted.toolchainSha256&&
                compiled.buildQualified===false&&compiled.runtimeQualified===false,'Compiled manifest identity mismatch');
            const effect=exact(compiled.effect,['package','id','sha256']);
            check(effect.package===request.effectDescriptor.package&&effect.id===request.effectDescriptor.id&&
                sha(effect.sha256)===request.effectDescriptor.sha256,'Compiled effect identity mismatch');
            sha(compiled.pipelineFingerprint);
            const artifacts=new Map<string,number>();
            for(const raw of list(compiled.artifacts,2048)){
                const a=exact(raw,['sha256','bytes']), hash=sha(a.sha256);
                const bytes=integer(a.bytes,20,16*1024*1024);
                check(bytes%4===0&&!artifacts.has(hash)&&files['compiled/'+hash+'.spv']===hash&&sizes.get(hash)===bytes,'Compiled artifact reference mismatch');
                const binary=await read(hash);
                check(new DataView(binary.buffer,binary.byteOffset,binary.byteLength).getUint32(0,true)===0x07230203,'Invalid SPIR-V magic');
                artifacts.set(hash,bytes);
            }
            check(Object.keys(files).length===artifacts.size+4,'Unexpected compiled binary closure');
            const stages=new Map<string,Json>(), usedArtifacts=new Set<string>();
            for(const raw of list(compiled.stages,2048)){
                const s=exact(raw,['inputKey','compileIdentity','role','sourceEntryPoint','binaryEntryPoint','sourceKey','artifactSha256','bytes']);
                const input=sha(s.inputKey), artifact=sha(s.artifactSha256);
                sha(s.compileIdentity);sha(s.sourceKey);
                check(!stages.has(input)&&['vertex','fragment','compute'].indexOf(s.role)>=0&&s.binaryEntryPoint==='main'&&
                    typeof s.sourceEntryPoint==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(s.sourceEntryPoint)&&
                    artifacts.has(artifact)&&artifacts.get(artifact)===s.bytes,'Compiled stage reference mismatch');
                stages.set(input,s);usedArtifacts.add(artifact);
            }
            check(usedArtifacts.size===artifacts.size,'Unreferenced compiled artifact');
            const prepared=new Map<string,Json>();
            check(request.pipelineManifest.version===1,'Invalid prepared pipeline manifest');
            for(const raw of list(request.pipelineManifest.pipelines,1024)){
                const entry=exact(raw,['technique','pass','pipeline']), p=object(entry.pipeline), pipelineId=id(p.id);
                integer(entry.technique,0,255);integer(entry.pass,0,1023);
                check(!prepared.has(pipelineId)&&p.package===effect.package&&['graphics','compute'].indexOf(p.kind)>=0,'Invalid prepared pipeline');
                prepared.set(pipelineId,entry);
            }
            const uses=new Set<string>(), variants=new Set<string>(), consumerPackages=new Set<string>();
            const mask=provenance.mode==='ui-mask'||provenance.mode==='dynamic-ui-mask';
            const dynamic=provenance.mode==='dynamic-material'||provenance.mode==='dynamic-ui-mask';
            for(const raw of list(provenance.variants,1024)){
                const v=exact(raw,['pipelineId','consumers']);
                check(prepared.has(v.pipelineId)&&!variants.has(v.pipelineId),'Invalid preparation variant');
                variants.add(v.pipelineId);
                for(const rawConsumer of list(v.consumers,16384)){
                    const c=exact(rawConsumer,['kind','package','id',...(mask?['mask']:[]),...(dynamic?['drawState']:[])]);
                    check(c.kind==='material'||c.kind==='retained','Invalid provenance consumer kind');
                    id(c.package);id(c.id);consumerPackages.add(c.package);
                    const m=mask?exact(c.mask,['stage','depth']):null;
                    if(m){
                        check(['disabled','clear','clear-inverted','enter','enter-inverted','enabled'].indexOf(m.stage)>=0,'Invalid mask stage');
                        integer(m.depth,m.stage==='disabled'?0:1,m.stage==='disabled'?0:8);
                    }
                    if(dynamic)object(c.drawState); // Full draw-state projection remains the host verifier's responsibility.
                    const use=JSON.stringify([c.kind,c.package,c.id,m?m.stage:null,m?m.depth:null]);
                    check(!uses.has(use)&&uses.size<16384,'Duplicate or excessive provenance consumer');
                    uses.add(use);
                }
            }
            check(variants.size===prepared.size&&equal(Array.from(consumerPackages).sort(),Array.from(direct.get(key)||[]).sort()),'Preparation consumer closure mismatch');
            const mapped=new Set<string>(), usedStages=new Set<string>(), pipelineKeys=new Set<string>();
            for(const raw of list(compiled.pipelines,1024)){
                const p=exact(raw,['key','pipelineKey','reflectionKey','phase','descriptor','gfx','stageRefs','consumers']);
                sha(p.pipelineKey);sha(p.reflectionKey);const pipelineKey=sha(p.key);
                check(!pipelineKeys.has(pipelineKey)&&['boot','on-demand'].indexOf(p.phase)>=0,'Invalid compiled pipeline identity');pipelineKeys.add(pipelineKey);
                const descriptor=object(p.descriptor), roles=descriptor.kind==='graphics'?['vertex','fragment']:descriptor.kind==='compute'?['compute']:null;
                check(roles&&Array.isArray(object(p.gfx).bindings),'Invalid compiled pipeline descriptor');
                exact(descriptor.stages,roles);
                const seen=new Set<string>();
                for(const rawRef of list(p.stageRefs,2)){
                    const ref=exact(rawRef,['role','inputKey','sourceEntryPoint','sourceKey']), stage=stages.get(sha(ref.inputKey));
                    check(stage&&roles.indexOf(ref.role)>=0&&!seen.has(ref.role)&&stage.role===ref.role&&
                        stage.sourceKey===ref.sourceKey&&stage.sourceEntryPoint===ref.sourceEntryPoint&&
                        descriptor.stages[ref.role].sourceKey===ref.sourceKey&&descriptor.stages[ref.role].entryPoint===ref.sourceEntryPoint,'Pipeline stage identity mismatch');
                    seen.add(ref.role);usedStages.add(ref.inputKey);
                }
                check(seen.size===roles.length,'Incomplete pipeline stage closure');
                for(const rawConsumer of list(p.consumers,1024)){
                    const c=exact(rawConsumer,['package','id','technique','pass']), entry=prepared.get(c.id);
                    check(entry&&!mapped.has(c.id)&&c.package===entry.pipeline.package&&c.technique===entry.technique&&
                        c.pass===entry.pass&&descriptor.kind===entry.pipeline.kind&&
                        (descriptor.dynamicStates||0)===(entry.pipeline.dynamicStates||0),'Compiled preparation mapping mismatch');
                    mapped.add(c.id);
                }
            }
            check(mapped.size===prepared.size&&usedStages.size===stages.size,'Incomplete compiled mapping');
        }
        checkpoint();
    }
}
