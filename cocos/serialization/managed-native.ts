// Native Cocos bridge for S6; actual references are assigned by Details and
// assetManager, never found by a name/path or reloaded during activation.
import { assertNoRetiredEventData } from './retired-event-admission';
import { legacyCC } from '../core/global-exports';
import { isValid } from '../core/data/object';
import { getClassById, getClassByName } from '../core/utils/js';
import { ScriptableObject } from '../../engine-features/ScriptableObject';
import { hydrateNativeManagedOwners, NativeManagedCarrier, NativeManagedPort, getNativeManagedScriptable, validateNativeManagedHeader, validateNativeManagedContentCarrier, captureNativeManagedClone, disposeNativeManagedEvents } from '../../engine-features/ManagedNativeRuntime';
import type { Node } from '../scene-graph/node';
import type { Component } from '../scene-graph/component';
import { disposeBuiltinEvents } from './builtin-event';
import { nativeBuiltinEventCallables } from './builtin-event-callables';

const classForId = (id: string): (new () => object) | undefined => {
    if (id === 'cc.ScriptableObject' || id === 'ScriptableObject') return ScriptableObject as unknown as new () => object;
    return (getClassById(id) || getClassByName(id)) as (new () => object) | undefined;
};
const instanceOf = (value: object, id: string): boolean => {
    const ctor = classForId(id);
    return !!ctor && value instanceof ctor;
};
const port: NativeManagedPort = {
    classForId,
    isScriptableCarrier: value => instanceOf(value,'cc.ManagedScriptableAsset'),
    isKind: (value,kind) => {
        switch (kind) {
        case 'node': return instanceOf(value,'cc.Node');
        case 'component': return instanceOf(value,'cc.Component');
        case 'scriptable': return instanceOf(value,'cc.ManagedScriptableAsset');
        case 'asset': return instanceOf(value,'cc.Asset') && !instanceOf(value,'cc.ManagedScriptableAsset');
        default: return false;
        }
    },
    assetUuid: value => (value as {_uuid?:string})._uuid,
    isDefaultAsset: value => !!(value as {isDefault?:boolean}).isDefault,
    nativeEventCallables: nativeBuiltinEventCallables,
    isEventOwnerLive: carrier => isValid(carrier,true),
    isEventTargetLive: (value,kind,carrier) => isValid(carrier,true) && (kind!=='component'||(value as Component).enabled),
};

export function disposeNativeEvents(carrier:NativeManagedCarrier):void {disposeNativeManagedEvents(carrier);disposeBuiltinEvents(carrier);}

export function hydrateNativeComponent(component: Component): void {
    if (component._managedGraphDocument) hydrateNativeManagedOwners([component],port);
}
export function hydrateNativeTree(root: unknown): void {
    if (!root || !(legacyCC.Node && root instanceof legacyCC.Node)) return;
    const stack: Node[]=[root as Node];
    const owners: Component[]=[];
    while(stack.length){
        const n=stack.pop()!;
        for (const comp of n.components) if(comp && comp._managedGraphDocument) owners.push(comp);
        for (let i=n.children.length-1;i>=0;i--)stack.push(n.children[i]);
    }
    if(owners.length)hydrateNativeManagedOwners(owners,port);
}
export function nativeScriptableValue(carrier: NativeManagedCarrier): ScriptableObject {
    return getNativeManagedScriptable(carrier,port) as ScriptableObject;
}

/** Native S6 is exported as dynamic object tables. Refuse missing classes
 * before Cocos can substitute MissingScript and silently lose the carrier. */
export function preflightNativeManagedTable(data:unknown):void {
    const records=Array.isArray(data)?data:[data];
    for(const value of records){
        if(!value||typeof value!=='object'||!Object.prototype.hasOwnProperty.call(value,'_managedGraphDocument')||value._managedGraphDocument==='')continue;
        const id=value.__type__;
        if(typeof id!=='string'||!getClassById(id))throw Error('S6 unregistered serialized host class: '+String(id));
        validateNativeManagedHeader(value as NativeManagedCarrier,id);
    }
}

/** EV6 validates the whole candidate closure against the installed actual
 * native classes/managed schemas using prototype-only reference placeholders.
 * Never deserialize a candidate before the remote content admission commits. */
export function validateNativeEventContentTables(entries: readonly (readonly [string, readonly any[]])[]):void {
    const tables=new Map<string,readonly any[]>();
    for(const [id,table] of entries){
        if(tables.has(id)||!Array.isArray(table)||!table.length||table.length>100000)throw Error('EV6 malformed/duplicate native table');
        assertNoRetiredEventData(table);
        tables.set(id,table);
    }
    const placeholder=(id:string):object=>{
        const ctor=classForId(id);if(!ctor)throw Error('EV6 unregistered native class '+id);
        return Object.create(ctor.prototype) as object;
    };
    const assets=new Map<string,object>();
    const assetObject=(uuid:string,kind:string):object=>{
        const table=tables.get(uuid);if(!table)throw Error('EV6 missing native dependency '+uuid);
        const root=table[0],type=root.__type__;
        let runtime=type;
        if(kind==='scriptable'){
            if(type!=='cc.ManagedScriptableAsset'||typeof root._managedGraphDocument!=='string')throw Error('EV6 expected ScriptableObject carrier');
            const env=JSON.parse(root._managedGraphDocument);runtime=env.runtimeClass;
        }else if(type==='cc.ManagedScriptableAsset')throw Error('EV6 ScriptableObject requires explicit kind');
        const key=kind+'|'+uuid;let value=assets.get(key);
        if(!value){value=placeholder(runtime);assets.set(key,value);}
        return value;
    };
    for(const [uuid,table] of tables){
        const local=new Map<number,object>();
        const at=(i:number):object=>{
            if(!Number.isSafeInteger(i)||i<0||i>=table.length||typeof table[i]?.__type__!=='string')throw Error('EV6 invalid native object reference '+uuid);
            let value=local.get(i);if(!value){value=placeholder(table[i].__type__);local.set(i,value);}return value;
        };
        for(let i=0;i<table.length;i++){
            const record=table[i];
            if(!record||typeof record!=='object'||typeof record.__type__!=='string'||!classForId(record.__type__))throw Error('EV6 unregistered native table record '+uuid+':'+i);
            if(typeof record._managedGraphDocument!=='string'||!record._managedGraphDocument)continue;
            const env=JSON.parse(record._managedGraphDocument);
            const owner=env.scope==='asset'?assetObject(uuid,'scriptable'):at(i);
            validateNativeManagedContentCarrier(record,record.__type__,owner,(row,j)=>{
                const ref=record._managedGraphReferences[j];
                if(!ref||typeof ref!=='object')throw Error('EV6 invalid native reference');
                if(row.kind==='node'||row.kind==='component'){
                    const value=at(ref.__id__);
                    if(!port.isKind(value,row.kind))throw Error('EV6 wrong native reference kind');
                    return value;
                }
                if(typeof ref.__uuid__!=='string'||row.runtimeUuid!==ref.__uuid__)throw Error('EV6 wrong native UUID identity');
                return assetObject(ref.__uuid__,row.kind);
            },port);
        }
    }
}

export function hydrateNativeClone(original:unknown,clone:unknown):void {
    if(legacyCC.Node&&original instanceof legacyCC.Node&&clone instanceof legacyCC.Node){
        const stack:[Node,Node][]=[[original as Node,clone as Node]];
        while(stack.length){
            const [source,target]=stack.pop()!;
            // Only ordinary Node clones use current values; Prefab assets use
            // their authoring template. Native clone already remapped refs.
            if(source.components.some(c=>c&&c._managedGraphDocument)){
                if(source.components.length!==target.components.length)throw Error('S6 managed clone component topology mismatch');
                for(let i=0;i<source.components.length;i++){
                    const a=source.components[i],b=target.components[i];
                    if(a&&a._managedGraphDocument){if(!b||a.constructor!==b.constructor)throw Error('S6 managed clone owner identity mismatch');captureNativeManagedClone(a,b);}
                }
            }
            if(source.children.length!==target.children.length){
                // If native hierarchy changed, cannot infer correspondence.
                if(source.children.some(c=>c.components.some(comp=>comp._managedGraphDocument)))throw Error('S6 managed clone hierarchy mismatch');
                continue;
            }
            for(let i=0;i<source.children.length;i++)stack.push([source.children[i],target.children[i]]);
        }
    }
    hydrateNativeTree(clone);
}
