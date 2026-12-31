// EV4 curated, compiled adapters. Authored data never becomes a property name.
import { legacyCC } from '../core/global-exports';
import type { Label } from '../2d/components/label';
import type { Sprite } from '../2d/components/sprite';
import type { Button } from '../ui/button';
import type { EventCallableDefinition } from '../../engine-features/CallableRegistry';
import type { SerializableEventScalar, SerializableEventScalarType } from '../../engine-features/SerializableEvent';

export function nativeBuiltinEventCallables(): readonly EventCallableDefinition[] {
    const make = (classId: string, name: string, scalarType: SerializableEventScalarType,
        type: unknown, invoke: (target: object, value: SerializableEventScalar) => void): EventCallableDefinition => ({
        method: { id: 'ev4:' + classId + '.' + name, declaringTypeId: classId,
            signatureId: 'ev4:' + classId + '.' + name + ':' + scalarType, parameters: [{ id: 'value', type: scalarType }] },
        kind: 'component', aliases: [],
        matches: target => typeof type === 'function' && target instanceof type,
        invoke: (target, args) => { if (!target) throw Error('EV4 missing native target'); invoke(target, args[0]); },
    });
    return [
        make('cc.Label', 'SetText', 'string', legacyCC.Label, (target, value) => { (target as Label).string = value as string; }),
        make('cc.Label', 'SetFontSize', 'number', legacyCC.Label, (target, value) => {
            const size = value as number;
            if (size < 1 || size > 512) throw Error('EV4 font size must be 1..512');
            (target as Label).fontSize = size;
        }),
        make('cc.Sprite', 'SetGrayscale', 'boolean', legacyCC.Sprite, (target, value) => { (target as Sprite).grayscale = value as boolean; }),
        make('cc.Sprite', 'SetEnabled', 'boolean', legacyCC.Sprite, (target, value) => { (target as Sprite).enabled = value as boolean; }),
        make('cc.Button', 'SetInteractable', 'boolean', legacyCC.Button, (target, value) => { (target as Button).interactable = value as boolean; }),
    ];
}
