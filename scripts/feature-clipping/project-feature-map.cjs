'use strict';
// Engine-owned conservative semantic demand map, not a ccbuild export map.
// Unknown symbols are always reported, never silently considered unused.
const groups = {
    core: ['Component','Node','Scene','Director','director','Game','game','EventTarget','Event','EventListener','Vec2','Vec3','Vec4','Quat','Mat3','Mat4','Rect','Size','Color','CCInteger','CCFloat','CCString','CCBoolean','Enum','math','isValid','instantiate','_decorator','js','CCClass','Layers','NodePool','sys','log','warn','error','assert','v2','v3','v4','quat','mat4','macro','view','screen','Scheduler','TransformBit'],
    serialization: ['ScriptableObject','ISerializable','SerializeReference','SerializeRecord','SerializeMap','SerializableMap','serialize','deserialize','CCObject','Asset','SerializationMetadata','ExternalReference','ManagedGraphCodec'],
    content: ['AssetManager','assetManager','resources','Bundle','Prefab','SceneAsset','Texture2D','TextureBase','ImageAsset','SpriteFrame','BufferAsset','JsonAsset','TextAsset','VideoClip','Font','native','TextureCube'],
    'serialized-events': ['SerializableEvent','SerializeEvent','CallableRegistry','EventListener','EventConverter','startEventProfile','stopEventProfile','eventProfileSnapshot','NativeEventScope','installNativeEventRuntime'],
    'render-core':['Camera','RenderTexture','CameraComponent','RenderRoot2D','gfx','renderer','RenderingSubMesh','RenderPipeline'],
    'renderer-2d':['Sprite','SpriteRenderer','Sorting2D','Graphics','Mask','UIStaticBatch','SpriteAtlas','TiledLayer','SpriteComponent','Line'],
    'renderer-3d':['Mesh','MeshRenderer','SkinnedMeshRenderer','Model','ModelComponent','Terrain','TerrainAsset','DirectionalLight','PointLight','SpotLight','SphereLight','ReflectionProbe','LODGroup','SkeletalAnimation','SkinnedMeshBatchRenderer'],
    'shader-custom':['Material','EffectAsset','MaterialInstance','Pass','RenderObjects','RendererFeature'],
    'light-2d':['Light2D','PointLight2D','DirectionalLight2D','SpotLight2D'],
    'light-2d-normals':['NormalMap2D'],
    'light-2d-shadows':['ShadowCaster2D','Shadow2D'],
    tilemap:['TiledMap','TiledObjectGroup','TiledTile','TileMap'],
    ui:['UITransform','Canvas','Widget','Layout','UIOpacity','UIRenderer','UICoordinateTracker'],
    'text-ui':['Label','RichText','TextMeshPro','LabelOutline','LabelShadow'],
    'text-world':['WorldText','TextRenderer'],
    input:['input','Input','InputAction','InputActionMap','EventKeyboard','EventMouse','EventTouch','KeyCode','Gamepad','InputEventType'],
    'input-ui':['Button','Toggle','ToggleContainer','Slider','ScrollView','PageView','PageViewIndicator','BlockInputEvents','VideoPlayer','WebView'],
    'text-input':['EditBox','TextInput'],
    'physics-2d':['PhysicsSystem2D','RigidBody2D','Collider2D','BoxCollider2D','CircleCollider2D','PolygonCollider2D','DistanceJoint2D','FixedJoint2D','HingeJoint2D','SliderJoint2D','WheelJoint2D','RelativeJoint2D','MouseJoint2D','SpringJoint2D','Joint2D','Contact2DType','ERigidBody2DType'],
    'physics-3d':['PhysicsSystem','RigidBody','Collider','BoxCollider','SphereCollider','CapsuleCollider','MeshCollider','CylinderCollider','ConeCollider','PlaneCollider','TerrainCollider','ConstantForce','HingeConstraint','PointToPointConstraint','FixedConstraint','CharacterController','BoxCharacterController','CapsuleCharacterController','ERigidBodyType'],
    'particle-cpu':['ParticleSystem2D','ParticleSystem','ParticleEmitter'],
    'particle-gpu':['GPUParticleSystem'],
    'particle-ui':['UIParticleSystem'],
    'vfx-graph':['VFXGraph'],
    audio:['AudioSource','AudioClip','AudioSourceComponent','AudioMixer','AudioBus'],
    animation:['Animation','AnimationClip','AnimationState','AnimationController','AnimationGraph','SkeletalAnimation','Tween','tween','easing'],
    'remote-content':['loadSignedEventContent'],
    'runtime-debug':['profiler','debug'],
};
const symbols = Object.create(null);
for(const [feature,names] of Object.entries(groups))for(const name of names)(symbols[name]??=[]).push(feature);
for(const name of ['Sprite','Graphics','Mask','UIStaticBatch','Sorting2D','TiledMap','TiledLayer','TiledObjectGroup','TiledTile','ParticleSystem2D'])(symbols[name]??=[]).push('ui');
for(const name of ['Button','Toggle','ToggleContainer','Slider','ScrollView','PageView','EditBox','VideoPlayer','WebView','UICoordinateTracker'])(symbols[name]??=[]).push('serialized-events');
symbols.SkinnedMeshRenderer.push('animation');
const classes = Object.fromEntries(Object.entries(symbols).filter(([name])=>/^[A-Z]/.test(name)).map(([name,features])=>['cc.'+name,features]));
classes['v2.RenderObjects']=['shader-custom'];
module.exports = {symbols,classes};
