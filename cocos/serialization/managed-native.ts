// Native Cocos bridge for S6; actual references are assigned by Details and
// assetManager, never found by a name/path or reloaded during activation.
import { legacyCC } from '../core/global-exports';
import { isValid } from '../core/data/object';
import { getClassById, getClassByName } from '../core/utils/js';
import { ScriptableObject } from '../../engine-features/ScriptableObject';
import { hydrateNativeManagedOwners, NativeManagedCarrier, NativeManagedPort, getNativeManagedScriptable, validateNativeManagedHeader, captureNativeManagedClone, disposeNativeManagedEvents } from '../../engine-features/ManagedNativeRuntime';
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
