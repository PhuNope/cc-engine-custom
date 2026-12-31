import { ccclass, serializable } from 'cc.decorator';
import { Asset } from './asset';
import { CCObject } from '../../core/data/object';
import { nativeScriptableValue, disposeNativeEvents } from '../../serialization/managed-native';
import type { ScriptableObject } from '../../../engine-features/ScriptableObject';

/** Native carrier for a managed ScriptableObject; assetManager resolves all
 * serialized UUID dependencies before the shared value is first accessed. */
@ccclass('cc.ManagedScriptableAsset')
export class ManagedScriptableAsset extends Asset {
    @serializable
    public _managedGraphDocument = '';
    @serializable
    public _managedGraphReferences: CCObject[] = [];
    public get value (): ScriptableObject { return nativeScriptableValue(this); }
    public destroy (): boolean {
        const destroyed=super.destroy();
        if(destroyed)disposeNativeEvents(this);
        return destroyed;
    }
}
