import type { PackageDescription, LoadOptions, Lease, AssetRow } from '../content-addressables/ab4-resource-package.mjs';
export interface FeatureAdmissionStats {
    bindingSha256:string;
    features:Record<string,number>;
    chunks:Record<string,number>;
    pending:number;
    resident:{readyFeatures:number;readyChunks:number;verifiedFiles:number;imports:number};
    jsModulesUnloadable:false;
}
export interface InstalledRegistry {
    IsBootNamespace(cc:typeof import('cc')):boolean;
    Describe():unknown;
    ValidateBundleIntent(intent:unknown):unknown;
    AdmitBundles(intents:unknown[],options?:{signal?:AbortSignal;timeout?:number}):Promise<readonly {features:readonly string[];chunks:readonly string[]}[]>;
    Stats():{readyFeatures:number;readyChunks:number;verifiedFiles:number;imports:number};
}
export declare class AddressableFeatureAdmission {
    private constructor();
    public static Open(options:{registry:InstalledRegistry;provider:{Describe():PackageDescription};cc:typeof import('cc');bindingBytes:Uint8Array;expectedBindingSha256:string}):Promise<AddressableFeatureAdmission>;
    public Attach(description:PackageDescription,cc:typeof import('cc')):void;
    public ValidateTable(row:AssetRow,table:readonly unknown[]):void;
    public Validate(ids:readonly string[]):void;
    public Acquire(ids:readonly string[],options?:LoadOptions):Promise<Lease<Readonly<{features:readonly string[];chunks:readonly string[]}>>>;
    public Stats():FeatureAdmissionStats;
}
export declare function nativeClasses(table:readonly unknown[]):string[];
