import type { Asset, SceneAsset, Prefab, JsonAsset, ManagedScriptableAsset, Material, Texture2D, TextAsset, Node, Scene } from 'cc';
export type Selector = { address: string; uuid?: never; id?: never } | { uuid: string; address?: never; id?: never } | { id: string; address?: never; uuid?: never };
export interface Lease<T> { readonly Value: T; readonly IsReleased: boolean; Release(): void }
export interface LoadOptions { signal?: AbortSignal; offline?: boolean; preloadFeatures?: boolean; featureTimeoutMs?: number; onProgress?: (event: Readonly<{phase: string; received?: number; total?: number}>) => void }
export interface NativeAssets {
    'cc.SceneAsset': SceneAsset;
    'cc.Prefab': Prefab;
    'cc.JsonAsset': JsonAsset;
    'cc.ManagedScriptableAsset': ManagedScriptableAsset;
    'cc.Material': Material;
    'cc.Texture2D': Texture2D;
    'cc.TextAsset': TextAsset;
}
export interface AssetRow { id: string; uuid: string; subasset: string|null; type: string; address: string|null; labels: string[]; bundleId: string; objectId: string; dependencies: string[] }
export interface PackageDescription { catalog: { packageId: string; generation: number; packingMode: 'per-bundle'|'pack-all'|'custom'; assets: AssetRow[] }; receipt: unknown; receiptSha256: string }
export interface PackageStats { closed: boolean; pending: number; bundles: Record<string,number>; assets: Record<string,number>; nativeAssets: number; transport: unknown; featureAdmission?: {features:Record<string,number>;chunks:Record<string,number>;pending:number;jsModulesUnloadable:false} }
export declare class ResourcePackage {
    public constructor(provider: object);
    public Describe(): PackageDescription;
    public CacheStats(): Promise<{entries:number;bytes:number;quota:number}|null>;
    public Stats(): PackageStats;
    public FindLabel(label: string, type?: string): AssetRow[];
    public LoadBundle(id: string, options?: LoadOptions): Promise<Lease<Readonly<{id: string; bundles: string[]}>>>;
    public PreloadFeatures(id: string,options?: LoadOptions): Promise<Lease<Readonly<{features:readonly string[];chunks:readonly string[]}>>>;
    public Preload(selector: Selector,type: string,options?: LoadOptions): Promise<void>;
    public LoadSource(selector: Selector,type: string,options?: LoadOptions): Promise<Lease<Uint8Array>>;
    public ReadRuntime(path: string,options?: LoadOptions): Promise<Uint8Array>;
    public ReadNativeImport(uuid: string,classId: keyof NativeAssets,options?: LoadOptions): Promise<Uint8Array>;
    public BindNative(cc: typeof import('cc'),base: string, options?: {featureAdmission: unknown}): void;
    public LoadAsset<K extends keyof NativeAssets>(selector: Selector,type: K,options?: LoadOptions): Promise<Lease<NativeAssets[K] & Asset>>;
    public Instantiate(selector: Selector,options?: LoadOptions): Promise<Lease<Node>>;
    public LoadScene(selector: Selector,options?: LoadOptions): Promise<Lease<SceneAsset>>;
    public ActivateScene(lease: Lease<SceneAsset>): Scene;
    public Close(): void;
}
export declare class ContentPackages {
    public Register(pkg: ResourcePackage): ResourcePackage;
    public Get(id: string): ResourcePackage;
    public Unload(id: string): void;
}
declare global { var CocosContentPackages: ContentPackages; }
export interface ArchiveTrustPolicy { version: 1; publisher: string; channel: string; minimumSequence: number; keys: {keyId:string;spki:string}[] }
export interface ArchiveUpdateSession {
    Current(): ResourcePackage;
    Describe(): {basePin:string;activePin:string;generation:number;sequence:number;retired:number;busy:boolean};
    Install(endpoint: string,options?: {signal?: AbortSignal;onProgress?:(event:Readonly<{phase:string;id:string;reuse:boolean;completed:number;total:number;bytes:number}>)=>void}): Promise<{generation:number;sequence:number;pin:string;reused:number;changed:number;downloadBytes:number;transport:unknown}>;
    Collect(): number;
}
declare global { var CocosArchivedUpdates: {Open(trust:ArchiveTrustPolicy,options?:{cacheName?:string;signal?:AbortSignal}):Promise<ArchiveUpdateSession>}; }

export interface AddressableProfilerSample {receiptSha256:string;generation:number;persistData:boolean;package:unknown;cache:{entries:number;bytes:number;quota:number}|null;jsHeapBytes:number|null;gpuBytes:null}
declare global {var CocosAddressableProfiler: {Sample():Promise<AddressableProfilerSample>};}
