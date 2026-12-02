"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cullEngineInternal = void 0;
const typedoc_1 = require("typedoc");
const migration_0_23_to_0_22_1 = require("./migration-0.23-to-0.22");
const TAG_ENGINE_INTERNAL = 'engineInternal'.toLowerCase();
function cullEngineInternal(serializeOutput) {
    traverseObject(serializeOutput);
}
exports.cullEngineInternal = cullEngineInternal;
function hasTagEngineInternal(obj) {
    if (obj.comment?.tags) {
        for (const tagItem of obj.comment.tags) {
            if (tagItem.tag === TAG_ENGINE_INTERNAL) {
                return true;
            }
        }
        return false;
    }
    return false;
}
function traverseObject(obj, recentGroups) {
    (0, migration_0_23_to_0_22_1.migrateUrl)(obj);
    (0, migration_0_23_to_0_22_1.migrateKindString)(obj);
    for (const key in obj) {
        if (key === 'groups') {
            continue;
        }
        const item = obj[key];
        if (typeof item === 'number' || typeof item === 'string' || typeof item === 'boolean' || typeof item === 'undefined') {
            continue;
        }
        if (Array.isArray(item)) {
            traverseArray(item, obj.groups ?? recentGroups);
        }
        else {
            traverseObject(item, obj.groups ?? recentGroups);
        }
    }
}
function traverseArray(arr, recentGroups) {
    recentGroups && (0, migration_0_23_to_0_22_1.migrateGroups)(recentGroups);
    for (let i = arr.length - 1; i >= 0; --i) {
        const item = arr[i];
        if (typeof item === 'number' || typeof item === 'string' || typeof item === 'boolean') {
            continue;
        }
        if (Array.isArray(item)) {
            traverseArray(item, recentGroups);
        }
        else {
            if (handleObject(item)) {
                const index = arr.indexOf(item);
                if (index > -1) {
                    arr.splice(index, 1);
                }
                if (recentGroups) {
                    const group = recentGroups.find((group) => group.kind === item.kind);
                    if (group) {
                        const groupChildIndex = group.children.indexOf(item.id);
                        if (groupChildIndex > -1) {
                            group.children.splice(groupChildIndex, 1);
                        }
                        if (group.children.length === 0) {
                            const groupIndex = recentGroups.findIndex((group) => group.kind === item.kind);
                            if (groupIndex > -1) {
                                recentGroups.splice(groupIndex, 1);
                            }
                        }
                    }
                }
            }
            else {
                traverseObject(item, recentGroups);
            }
        }
    }
}
function isReflection(obj) {
    return typeof obj.kind !== 'undefined';
}
/**
 * @returns whether we need to remove the object from array
 */
function handleObject(obj) {
    if (!isReflection(obj)) {
        return false;
    }
    obj.comment && (0, migration_0_23_to_0_22_1.migrateComment)(obj.comment);
    switch (obj.kind) {
        case typedoc_1.ReflectionKind.Namespace:
        case typedoc_1.ReflectionKind.Enum:
        case typedoc_1.ReflectionKind.EnumMember:
        case typedoc_1.ReflectionKind.Variable:
        case typedoc_1.ReflectionKind.Class:
        case typedoc_1.ReflectionKind.Interface:
        case typedoc_1.ReflectionKind.Constructor:
        case typedoc_1.ReflectionKind.Property:
        case typedoc_1.ReflectionKind.CallSignature:
        case typedoc_1.ReflectionKind.IndexSignature:
        case typedoc_1.ReflectionKind.ConstructorSignature:
        case typedoc_1.ReflectionKind.TypeLiteral:
        case typedoc_1.ReflectionKind.TypeAlias:
        case typedoc_1.ReflectionKind.GetSignature:
        case typedoc_1.ReflectionKind.SetSignature:
            return hasTagEngineInternal(obj);
        case typedoc_1.ReflectionKind.Function:
        case typedoc_1.ReflectionKind.Method:
            return handleFunctionOrMethod(obj);
        case typedoc_1.ReflectionKind.Accessor:
            return handleAccessor(obj);
        default:
            return false;
    }
}
/**
 * @returns whether we need to remove the object from array
 */
function handleFunctionOrMethod(funcOrMethod) {
    if (Array.isArray(funcOrMethod.signatures)) {
        traverseArray(funcOrMethod.signatures);
        if (funcOrMethod.signatures.length === 0) {
            return true;
        }
    }
    return false;
}
/**
 * @returns whether we need to remove the object from array
 */
function handleAccessor(accessor) {
    let needRemove = false;
    if (accessor.getSignature) {
        accessor.getSignature.comment && (0, migration_0_23_to_0_22_1.migrateComment)(accessor.getSignature.comment);
        if (hasTagEngineInternal(accessor.getSignature)) {
            needRemove = true;
        }
    }
    if (accessor.setSignature) {
        accessor.setSignature.comment && (0, migration_0_23_to_0_22_1.migrateComment)(accessor.setSignature.comment);
        if (hasTagEngineInternal(accessor.setSignature)) {
            needRemove = true;
        }
    }
    (0, migration_0_23_to_0_22_1.migrateGetSetSignature)(accessor);
    return needRemove;
}
//# sourceMappingURL=cull-engine-internal.js.map