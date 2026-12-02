# Engine features (synced copy — do not edit)

This folder is copied from `cocos-editor-rust/cocos-shared/engine-features/`.
Edit it there, then sync. A change made only here is lost on the next sync.

`exports/base.ts` re-exports this folder (`export * from '../engine-features'`).
`index.ts` exports:

| file | feature |
|---|---|
| `ScriptableObject.ts` | Data assets like Unity's ScriptableObject |
| `Serialization.ts` | `ISerializable`, `ISerializationCallbackReceiver`, `deserializeValue` / `serializeValue` |
| `ComponentQuery.ts` | `getComponent` by interface |
| `SceneFormat.ts` | Shape of the editor's scene JSON |
| `InspectorAttributes.ts` | Decorator metadata the Inspector reads |
| `EditorApi.ts` | TypeScript calls into the editor |

Games import them from `'cc'` after the engine is compiled.
