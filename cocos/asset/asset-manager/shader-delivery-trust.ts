/**
 * @engineInternal
 * Signed shader delivery admission, independent of GFX, transport and cache.
 * The platform owns crypto and durable atomic storage; no unsigned fallback.
 */
export interface DeliveryCrypto {
    sha256 (bytes: Uint8Array): Promise<string>;
    verifyEd25519 (spki: Uint8Array, payload: Uint8Array, signature: Uint8Array): Promise<boolean>;
}
export interface AcceptedDelivery {
    readonly sequence: number;
    readonly manifestSha256: string;
}
/** Trusted host-owned durable state, keyed by application/publisher/channel.
 * CAS must be atomic across processes and compare values, not references.
 * Missing state is first install; corrupted or unavailable state must throw.
 */
export interface DeliverySequenceStore {
    read (namespace: string): Promise<AcceptedDelivery | null>;
    compareAndSet (namespace: string, expected: AcceptedDelivery | null, next: AcceptedDelivery): Promise<boolean>;
}
export interface DeliveryObject {
    readonly sha256: string;
    readonly bytes: number;
}
export type DeliveryScope = { readonly kind: 'boot' } | { readonly kind: 'package'; readonly id: string };
export interface AuthenticatedDelivery {
    readonly publisher: string;
    readonly channel: string;
    readonly keyId: string;
    readonly sequence: number;
    readonly manifestSha256: string;
    readonly target: string;
    readonly toolchainSha256: string;
    readonly packages: readonly string[];
    readonly groups: readonly string[];
    readonly objects: readonly DeliveryObject[];
    readonly runtimeQualified: false;
}

type RecordValue = Record<string, unknown>;
const SHA = /^[0-9a-f]{64}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;
const PACKAGE = /^[A-Za-z0-9_.:/-]{1,128}$/;
const DOMAIN = 'cocos.shader-delivery.signature.v1';
const MAX_JSON = 16 * 1024 * 1024;
const MAX_BYTES = 528 * 1024 * 1024;
const MAX_OBJECTS = 8192 + 256 * 4 + 2 + 512;

function check (condition: unknown, message: string): asserts condition {
    if (!condition) throw new Error(message);
}
function record (value: unknown): RecordValue {
    check(value !== null && typeof value === 'object' && !Array.isArray(value), 'Invalid delivery object');
    return value as RecordValue;
}
function shape (value: unknown, keys: string[]): RecordValue {
    const o = record(value);
    const actual = Object.keys(o).sort();
    check(actual.length === keys.length && actual.every((k,i) => k === keys.slice().sort()[i]), 'Invalid delivery schema');
    return o;
}
function string (value: unknown, pattern: RegExp): string {
    check(typeof value === 'string' && pattern.test(value), 'Invalid delivery identifier');
    return value;
}
function integer (value: unknown, min: number, max: number): number {
    check(typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max, 'Invalid delivery integer');
    return value;
}
function array (value: unknown, max: number): unknown[] {
    check(Array.isArray(value) && value.length <= max, 'Invalid delivery collection');
    return value;
}
function sortedIds (value: unknown, max: number, pattern: RegExp): string[] {
    const ids = array(value,max).map((v) => string(v,pattern));
    check(ids.every((id,i) => i === 0 || ids[i-1] < id), 'Unsorted or duplicate delivery IDs');
    return ids;
}
function equal (a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((v,i) => v === b[i]);
}
function snapshot (bytes: Uint8Array, max: number): Uint8Array {
    check(bytes instanceof Uint8Array && bytes.length > 0 && bytes.length <= max, 'Invalid delivery input size');
    return new Uint8Array(bytes);
}
function parse (bytes: Uint8Array): unknown {
    return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));
}
function decodeBase64 (text: unknown, max: number): Uint8Array {
    check(typeof text === 'string' && text.length > 0 && text.length <= Math.ceil(max/3)*4 &&
        /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(text), 'Invalid base64');
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
    const out: number[] = [];
    for (let i=0;i<text.length;i+=4) {
        const a=alphabet.indexOf(text[i]); const b=alphabet.indexOf(text[i+1]);
        const c=text[i+2]==='='?0:alphabet.indexOf(text[i+2]);
        const d=text[i+3]==='='?0:alphabet.indexOf(text[i+3]);
        out.push((a<<2)|(b>>4));
        if (text[i+2]!=='=') out.push(((b&15)<<4)|(c>>2));
        else check((b&15)===0,'Noncanonical base64');
        if (text[i+3]!=='=') out.push(((c&3)<<6)|d);
        else check((c&3)===0,'Noncanonical base64');
    }
    check(out.length<=max,'Decoded value too large');
    return new Uint8Array(out);
}
function spki (pem: unknown): Uint8Array {
    check(typeof pem==='string' && pem.length<=8192, 'Invalid public key');
    const match=/^-----BEGIN PUBLIC KEY-----\r?\n([A-Za-z0-9+/=\r\n]+)-----END PUBLIC KEY-----\r?\n?$/.exec(pem);
    check(match,'Expected SPKI PEM');
    const der=decodeBase64(match[1].replace(/[\r\n]/g,''),44);
    // RFC 8410 Ed25519 SPKI: fixed algorithm OID, no parameters, 32-byte public key.
    const prefix=[0x30,0x2a,0x30,0x05,0x06,0x03,0x2b,0x65,0x70,0x03,0x21,0x00];
    check(der.length===44&&prefix.every((v,i)=>der[i]===v),'Expected canonical Ed25519 SPKI');
    return der;
}

interface PackageRecord { id:string; phase:string; dependencies:string[]; direct:string[]; required:string[] }
interface Inventory { target:string; toolchainSha256:string; packages:string[]; groups:string[]; objects:DeliveryObject[] }

/** Validate the authenticated root's bounded transport graph; does not validate
 * SPIR-V, package projection bytes, compiled semantics or device compatibility.
 */
function inventory (value: unknown, scope: DeliveryScope, expectedToolchain: string): Inventory {
    const m=shape(value,['version','status','target','toolchainSha256','sourceIndexSha256','discoverySha256',
        'buildQualified','runtimeQualified','plan','groups','packageManifests','objects','uniqueBytes']);
    check(m.version===2&&m.status==='shader-delivery-published'&&m.target==='linux-vulkan'&&
        m.toolchainSha256===expectedToolchain&&m.buildQualified===false&&m.runtimeQualified===false,'Incompatible shader delivery');
    const sizes=new Map<string,number>();
    let total=0;
    const objectMap=record(m.objects);
    const hashes=Object.keys(objectMap);
    check(hashes.length<=MAX_OBJECTS,'Object count exceeded');
    for(const hash of hashes){
        string(hash,SHA); const size=integer(objectMap[hash],1,MAX_JSON);
        total+=size; check(total<=MAX_BYTES,'Object byte budget exceeded'); sizes.set(hash,size);
    }
    check(total===m.uniqueBytes,'Delivery byte accounting mismatch');
    const used=new Set<string>();
    function use (hash:unknown):string {
        const id=string(hash,SHA); check(sizes.has(id),'Missing delivery object'); used.add(id); return id;
    }
    use(m.sourceIndexSha256); use(m.discoverySha256);
    const groupMap=new Map<string,string[]>();
    let previous='';
    for(const raw of array(m.groups,256)){
        const g=shape(raw,['groupKey','files']);
        const key=string(g.groupKey,SHA);
        check(previous<key,'Invalid group order'); previous=key;
        const files=record(g.files); const names=Object.keys(files);
        check(names.length>=5&&names.length<=2052,'Invalid group file count');
        const metadata=['request.json','preparation.json','prepared-bundle.json','compiled/shader-artifacts.json'];
        for(const name of metadata) check(Object.prototype.hasOwnProperty.call(files,name),'Missing group metadata');
        const refs:string[]=[];
        for(const name of names){
            const hash=use(files[name]);
            check(metadata.indexOf(name)>=0||name==='compiled/'+hash+'.spv','Invalid group file mapping');
            refs.push(hash);
        }
        groupMap.set(key,refs);
    }
    check(groupMap.size>0,'Empty delivery group inventory');
    const plan=shape(m.plan,['packages','bootGroups']);
    const packages=new Map<string,PackageRecord>();
    previous='';
    for(const raw of array(plan.packages,512)){
        const p=shape(raw,['id','phase','dependencies','directGroups','requiredGroups']);
        const id=string(p.id,PACKAGE);
        check(previous<id&&(p.phase==='boot'||p.phase==='on-demand'),'Invalid package identity or phase'); previous=id;
        packages.set(id,{id,phase:p.phase,dependencies:sortedIds(p.dependencies,128,PACKAGE),
            direct:sortedIds(p.directGroups,256,SHA),required:sortedIds(p.requiredGroups,256,SHA)});
    }
    check(packages.size>0,'Empty package inventory');
    const packageRefs=record(m.packageManifests);
    check(Object.keys(packageRefs).length===packages.size,'Package manifest count mismatch');
    const active=new Set<string>(); const done=new Map<string,Set<string>>();
    function visit(id:string):Set<string>{
        const cached=done.get(id); if(cached) return cached;
        const p=packages.get(id); check(p&&!active.has(id),'Unknown package dependency or cycle');
        active.add(id);
        const all=new Set(p.direct);
        for(const dep of p.dependencies){
            const d=packages.get(dep);
            check(d&&(p.phase!=='boot'||d.phase==='boot'),'Invalid boot dependency');
            for(const key of visit(dep)) all.add(key);
        }
        active.delete(id);
        check(equal(Array.from(all).sort(),p.required),'Invalid required group closure');
        for(const key of all) check(groupMap.has(key),'Unknown required group');
        done.set(id,all); return all;
    }
    const demanded=new Set<string>(); const boot=new Set<string>();
    for(const p of packages.values()){
        check(Object.prototype.hasOwnProperty.call(packageRefs,p.id),'Missing package manifest reference');
        use(packageRefs[p.id]);
        const all=visit(p.id); for(const key of p.direct) demanded.add(key);
        if(p.phase==='boot') for(const key of all) boot.add(key);
    }
    check(equal(Array.from(demanded).sort(),Array.from(groupMap.keys()).sort()),'Group demand mismatch');
    check(equal(Array.from(boot).sort(),sortedIds(plan.bootGroups,256,SHA)),'Boot group mismatch');
    check(used.size===sizes.size,'Unreferenced delivery objects');
    const selected=new Set<string>();
    const pending=scope.kind==='boot'?Array.from(packages.values()).filter((p)=>p.phase==='boot').map((p)=>p.id)
        :[string(scope.id,PACKAGE)];
    while(pending.length){
        const id=pending.pop()!; if(selected.has(id)) continue;
        const p=packages.get(id); check(p,'Unknown selected package');
        selected.add(id); pending.push(...p.dependencies);
    }
    const groupKeys=new Set<string>(); const objectKeys=new Set<string>();
    for(const id of selected){
        objectKeys.add(string(packageRefs[id],SHA));
        for(const key of packages.get(id)!.required) groupKeys.add(key);
    }
    for(const key of groupKeys) for(const hash of groupMap.get(key)!) objectKeys.add(hash);
    return {target:'linux-vulkan',toolchainSha256:expectedToolchain,packages:Array.from(selected).sort(),
        groups:Array.from(groupKeys).sort(),objects:Array.from(objectKeys).sort().map((sha256)=>({sha256,bytes:sizes.get(sha256)!}))};
}

export interface DeliveryAdmissionInput {
    readonly manifest: Uint8Array;
    readonly signature: Uint8Array;
    /** Provisioned from trusted application configuration, never the CDN. */
    readonly trustedPolicy: Uint8Array;
    readonly scope: DeliveryScope;
}

/** No state writes during inspect. Explicit recordAcceptance is for a trusted
 * future activation coordinator, not a substitute for verified object staging.
 */
export class ShaderDeliveryAdmission {
    constructor (private readonly crypto: DeliveryCrypto, private readonly store: DeliverySequenceStore,
        private readonly applicationId: string, private readonly expectedToolchain: string) {
        string(applicationId,ID); string(expectedToolchain,SHA);
    }

    private async authenticate (input: DeliveryAdmissionInput): Promise<AuthenticatedDelivery> {
        // Capture all mutable inputs before the first await.
        const bytes=snapshot(input.manifest,MAX_JSON);
        const e=shape(parse(snapshot(input.signature,4096)),['version','algorithm','publisher','channel','sequence','keyId','manifestSha256','manifestBytes','signature']);
        const p=shape(parse(snapshot(input.trustedPolicy,128*1024)),['version','publisher','channel','minimumSequence','keys']);
        const scope:DeliveryScope=input.scope.kind==='boot'?{kind:'boot'}:{kind:'package',id:string(input.scope.id,PACKAGE)};
        check(input.scope.kind==='boot'||input.scope.kind==='package','Unknown transfer scope');
        check(e.version===1&&e.algorithm==='Ed25519'&&p.version===1,'Unsupported signature or trust policy');
        const publisher=string(e.publisher,ID); const channel=string(e.channel,ID);
        const sequence=integer(e.sequence,1,Number.MAX_SAFE_INTEGER);
        check(publisher===string(p.publisher,ID)&&channel===string(p.channel,ID)&&
            sequence>=integer(p.minimumSequence,1,Number.MAX_SAFE_INTEGER),'Publisher, channel or sequence rejected');
        const keyId=string(e.keyId,SHA); const manifestSha256=string(e.manifestSha256,SHA);
        check(integer(e.manifestBytes,1,MAX_JSON)===bytes.length,'Signed manifest length mismatch');
        const keys=new Map<string,Uint8Array>();
        for(const raw of array(p.keys,32)){
            const k=shape(raw,['keyId','publicKeyPem']); const id=string(k.keyId,SHA); const der=spki(k.publicKeyPem);
            check(!keys.has(id)&&await this.crypto.sha256(der)===id,'Invalid or duplicate trusted key pin');
            keys.set(id,der);
        }
        const key=keys.get(keyId); check(key,'Publisher key is not trusted');
        check(await this.crypto.sha256(bytes)===manifestSha256,'Signed manifest SHA-256 mismatch');
        const sig=decodeBase64(e.signature,64); check(sig.length===64,'Invalid Ed25519 signature');
        const payload=new TextEncoder().encode(JSON.stringify([DOMAIN,1,'Ed25519',publisher,channel,sequence,keyId,manifestSha256,bytes.length]));
        check(await this.crypto.verifyEd25519(key,payload,sig),'Signature verification failed');
        const selected=inventory(parse(bytes),scope,this.expectedToolchain);
        return {publisher,channel,keyId,sequence,manifestSha256,...selected,runtimeQualified:false};
    }

    private namespace (value: AuthenticatedDelivery): string {
        return JSON.stringify([this.applicationId,value.publisher,value.channel]);
    }
    private async checkedPrevious (value: AuthenticatedDelivery): Promise<AcceptedDelivery|null> {
        const previous=await this.store.read(this.namespace(value));
        if(previous!==null){
            integer(previous.sequence,1,Number.MAX_SAFE_INTEGER); string(previous.manifestSha256,SHA);
            check(value.sequence>previous.sequence||(value.sequence===previous.sequence&&
                value.manifestSha256===previous.manifestSha256),'Delivery rollback or same-sequence conflict');
        }
        return previous;
    }
    async inspect (input: DeliveryAdmissionInput): Promise<AuthenticatedDelivery> {
        const value=await this.authenticate(input); await this.checkedPrevious(value); return value;
    }
    async recordAcceptance (input: DeliveryAdmissionInput): Promise<AuthenticatedDelivery> {
        // Re-authenticate rather than trusting a caller-fabricated inspect result.
        const value=await this.authenticate(input);
        const previous=await this.checkedPrevious(value);
        if(previous&&previous.sequence===value.sequence) return value;
        check(await this.store.compareAndSet(this.namespace(value),previous,
            {sequence:value.sequence,manifestSha256:value.manifestSha256}),'Concurrent delivery acceptance; retry');
        return value;
    }
}

/** WebCrypto adapter. Unsupported Ed25519 providers fail closed; native
 * platforms need their own trusted crypto port. No Node dependency in Engine.
 */
export class WebCryptoDeliveryCrypto implements DeliveryCrypto {
    constructor (private readonly subtle: SubtleCrypto) {}
    async sha256 (bytes: Uint8Array): Promise<string> {
        const hash=new Uint8Array(await this.subtle.digest('SHA-256',new Uint8Array(bytes)));
        return Array.from(hash,(b)=>b.toString(16).padStart(2,'0')).join('');
    }
    async verifyEd25519 (spkiBytes: Uint8Array, payload: Uint8Array, signature: Uint8Array): Promise<boolean> {
        const key=await this.subtle.importKey('spki',new Uint8Array(spkiBytes),{name:'Ed25519'},false,['verify']);
        return this.subtle.verify({name:'Ed25519'},key,new Uint8Array(signature),new Uint8Array(payload));
    }
}
