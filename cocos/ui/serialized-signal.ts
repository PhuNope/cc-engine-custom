// Native serialization and explicit Component adapters for GD3d Button Click.
import { ccclass, serializable, type } from 'cc.decorator';
import { Component } from '../scene-graph';
import { Label } from '../2d/components/label';
import { Sprite } from '../2d/components/sprite';
import { warn, isValid } from '../core';
import { dispatchSerializedSignals } from '../../engine-features/SerializedSignals';
import type { SerializedSignalRecord } from '../../engine-features/SerializedSignals';

@ccclass('cc.SerializedSignalBinding')
export class SerializedSignalBinding implements SerializedSignalRecord<Component> {
    @serializable
    public id = '';
    @serializable
    public enabled = true;
    @serializable
    public action = '';
    @type(Component)
    @serializable
    public target: Component | null = null;
    @serializable
    public textValue = '';
    @serializable
    public numberValue = 24;
    @serializable
    public boolValue = false;
}

type ButtonTarget = Component & { interactable: boolean };
export function emitSerializedButtonSignals (
    records: readonly SerializedSignalBinding[],
    buttonType: new () => ButtonTarget,
): void {
    dispatchSerializedSignals<Component>(records, (action, target, argument) => {
        if (!(target instanceof Component) || !isValid(target, true)) return false;
        switch (action) {
        case 'cc.Label.SetText.v1':
            if (!(target instanceof Label) || typeof argument !== 'string') return false;
            target.string = argument; return true;
        case 'cc.Label.SetFontSize.v1':
            if (!(target instanceof Label) || typeof argument !== 'number') return false;
            target.fontSize = argument; return true;
        case 'cc.Sprite.SetGrayscale.v1':
            if (!(target instanceof Sprite) || typeof argument !== 'boolean') return false;
            target.grayscale = argument; return true;
        case 'cc.Sprite.SetEnabled.v1':
            if (!(target instanceof Sprite) || typeof argument !== 'boolean') return false;
            target.enabled = argument; return true;
        case 'cc.Button.SetInteractable.v1':
            if (!(target instanceof buttonType) || typeof argument !== 'boolean') return false;
            target.interactable = argument; return true;
        default: return false;
        }
    }, (message) => warn('[Serialized Signals] ' + message));
}
