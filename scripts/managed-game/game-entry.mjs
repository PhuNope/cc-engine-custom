// Bounded scene/camera game entry. Local phase diagnostics only;
// no authenticated runtime-ready signal or production host control.
let archivedPackage;
const bootLeases=[];
async function read(path) {
    if (archivedPackage && path !== '/config.json') return new Response(await archivedPackage.ReadRuntime(path.slice(1)));
    const response = await fetch(path);
    if (!response.ok) throw new Error('Game asset unavailable');
    return response;
}
let cc, pipeline;
const phase = name => { document.body.dataset.gamePhase = name; };
function fail() {
    document.body.dataset.gameFailed = 'true';
    for(const lease of bootLeases.splice(0))lease.Release();
    pipeline?.stopCameraPasses();
    cc?.director?.getSystem("managed-editor-audio-v1")?.dispose();
    cc?.director?.getSystem("managed-editor-systems-v1")?.dispose();
    if (cc?.game?.inited) cc.game.pause();
}
addEventListener('error', fail);
addEventListener('unhandledrejection', fail);
async function boot() {
    phase('config');
    const config = await (await read('/config.json')).json();
    const sprite = ['managed-game-webgl-camera-sprite-v1', 'managed-game-webgl-camera-sprites-v1'].includes(config.profile);
    if (config.version !== 1 || (!sprite && !['managed-game-webgl-scene-v1', 'managed-game-webgl-camera-v1'].includes(config.profile))) {
        throw new Error('Unsupported game profile');
    }
    if(config.ab4){
        if(config.fc5InstalledSha256)throw Error('AB4 signed remote update is deferred to AB6');
        const {ArchiveProvider,DEFAULT_POLICY}=await import('/ab3-provider.mjs');
        const {ContentPackages,ResourcePackage}=await import('/ab4-resource-package.mjs');
        const persistData=config.ab4.persistData??true;
        if(typeof persistData!=='boolean')throw Error('AB7 invalid Web cache policy');
        // Cache name is already a full 64-hex receipt pin (AB3 caps names at 64).
        // When disabled, do not open, read, write or clear previous IndexedDB.
        const provider=await ArchiveProvider.Open(new URL('/content/',location.href).href,config.ab4.receiptSha256,{cacheName:config.ab4.receiptSha256,policy:{...DEFAULT_POLICY,memoryBytes:256*1024*1024,persistentBytes:persistData?DEFAULT_POLICY.persistentBytes:0},...(persistData?{}:{persistent:null})});
        archivedPackage=new ResourcePackage(provider);
        const policies=archivedPackage.Describe().receipt.bundlePolicies;
        for(const row of policies.filter(p=>p.activation==='boot'))bootLeases.push(await archivedPackage.LoadBundle(row.bundleId));
        addEventListener('pagehide',()=>{for(const lease of bootLeases.splice(0))lease.Release();try{archivedPackage.Close();}catch{}},{once:true});
        const packages=new ContentPackages();packages.Register(archivedPackage);
        Object.defineProperty(globalThis,'CocosAddressableProfiler',{value:Object.freeze({Sample:async()=>{
            const current=packages.Get(config.ab4.packageId),d=current.Describe();
            return {receiptSha256:d.receiptSha256,generation:d.catalog.generation,persistData,package:current.Stats(),cache:await current.CacheStats?.()??null,jsHeapBytes:performance.memory?.usedJSHeapSize??null,gpuBytes:null};
        }}),writable:false,configurable:false});
        Object.defineProperty(globalThis,'CocosContentPackages',{value:packages,writable:false,configurable:false});
        if(config.ab6){
            const {ArchiveGenerationSession}=await import('/ab6-session.mjs');const {trustPolicy,bytes}=await import('/ab6-contract.mjs');
            let pending,trustIdentity;
            Object.defineProperty(globalThis,'CocosArchivedUpdates',{value:Object.freeze({Open:async(trust,options={})=>{
                if(!persistData)throw Error('AB7 signed update requires persistent IndexedDB for durable anti-replay; enable Web persistence and rebuild');
                const normalized=trustPolicy(trust),identity=new TextDecoder().decode(bytes(normalized));if(pending&&identity!==trustIdentity)throw Error('AB6 trust scope already selected');
                if(!pending){trustIdentity=identity;pending=ArchiveGenerationSession.Open({baseProvider:provider,basePackage:archivedPackage,witness:config.ab6,trust:normalized,registry:packages,cacheName:options.cacheName??'default',signal:options.signal}).catch(e=>{pending=null;throw e;});}
                return pending;
            }}),writable:false,configurable:false});
        }
    }
    if(config.fc5InstalledSha256){
        const {openInstalledSession,browserJournal}=await import('/fc5-resource-loader.mjs');
        const session=await openInstalledSession({base:new URL('/',location.href).href,expectedSha256:config.fc5InstalledSha256,journal:browserJournal()});
        Object.defineProperty(globalThis,'CocosFeatureContent',{value:session,writable:false,configurable:false});
    }
    phase('engine-import');
    cc = await import(config.entry);
    phase('game-init');
    if (config.profile === 'managed-game-webgl-scene-v1') {
        await cc.game.init({ overrideSettings: {
            rendering: { renderMode: 2, customPipeline: false },
            screen: { frameRate: 60, designResolution: { ...config.design, policy: 2 } },
            splashScreen: { totalTime: 0 },
        } });
    } else {
        phase('camera-builtin');
        pipeline = await import('/camera-pipeline.mjs');
        await pipeline.bootCamera(cc, config.design, archivedPackage ? (async (path,digest)=>{const bytes=await archivedPackage.ReadRuntime(path.replace(/^\.\//,''));if(digest){const {sha256}=await import('/ab3-metadata.mjs');if(await sha256(bytes)!==digest)throw Error('AB4 builtin digest');}return bytes.buffer;}) : undefined);
    }
    if (!cc.game.inited) throw new Error('Game initialization incomplete');
    const root = cc.director.root;
    if (!root?.pipeline || !root.mainWindow?.swapchain || ![cc.gfx.API.WEBGL, cc.gfx.API.WEBGL2].includes(root.device.gfxAPI)) {
        throw new Error('WebGL render infrastructure unavailable');
    }
    if(archivedPackage?.Describe().catalog.assets.some(a=>a.type.startsWith('source:native-')||a.type.startsWith('source:imported-')))archivedPackage.BindNative(cc,new URL('/content/native-import',location.href).href);
    phase('scene-deserialize');
    const table = await (await read('/scene.json')).json();
    let attach, bindMesh, animate, startSystems,startAudio;
    if(Object.hasOwn(table[0],'audioV1')){
        const {validateAudio,decodeAudioPacket,installAudio}=await import('/runtime-audio.mjs');
        const audio=validateAudio(table[0].audioV1,table);delete table[0].audioV1;
        const clips=decodeAudioPacket(new Uint8Array(await (await read('/audio.wavpack')).arrayBuffer()),audio);
        startAudio=scene=>installAudio(cc,scene,audio,clips);
    }
    if(Object.hasOwn(table[0],'systemsV1')){
        const {validateSystems,installRuntimeSystems}=await import('/runtime-systems.mjs');
        const systems=validateSystems(table[0].systemsV1);delete table[0].systemsV1;
        startSystems=scene=>installRuntimeSystems(cc,scene,systems);
    }
    if(Object.hasOwn(table[0],'animationV1')){
        const {validateAnimation,attachAnimation}=await import('/animation.mjs');
        const animation=validateAnimation(table[0].animationV1,table);
        delete table[0].animationV1;
        animate=scene=>attachAnimation(cc,scene,animation);
    }
    if (Object.hasOwn(table[0], 'meshV1') || Object.hasOwn(table[0], 'meshV2') || Object.hasOwn(table[0], 'meshV3')) {
        const { validateMesh, attachMesh } = await import('/camera-mesh.mjs');
        const mesh = validateMesh(table);
        delete table[0].meshV1;
        delete table[0].meshV2;
        delete table[0].meshV3;
        bindMesh = scene => attachMesh(cc, scene, mesh);
    }
    if (sprite) {
        phase('sprite-bind');
        const { prepareSprite } = await import('/camera-sprite.mjs');
        const { projectFeatures } = await import('/sprite-layout.mjs');
        const pass = projectFeatures(table[0]).length ? await (await read('/sprite-pass.json')).json() : null;
        attach = prepareSprite(cc, table, await (await read('/sprite.rgba')).arrayBuffer(), pass);
        phase('scene-deserialize');
    }
    const details = new cc.Details();
    const asset = cc.deserialize(table, details, {
        reportMissingClass: () => { throw new Error('Unknown serialized class'); },
    });
    if (!(asset instanceof cc.SceneAsset) || !asset.validate() || details.uuidList.length) {
        throw new Error('Unsupported game scene');
    }
    bindMesh?.(asset.scene);
    phase('game-run');
    cc.game.run(() => {
        try {
            cc.director.runSceneImmediate(asset);
            if (cc.director.getScene() !== asset.scene) throw new Error('Scene activation incomplete');
            if (attach) {
                phase('sprite-pass');
                attach(asset.scene, pipeline.setCameraPasses);
            } else if (pipeline) {
                pipeline.setCameraPasses(cc, asset.scene.getComponentInChildren(cc.Camera), []);
            }
            animate?.(asset.scene);
            startSystems?.(asset.scene);
            startAudio?.(asset.scene);
            phase('scene-active');
        } catch {
            fail();
        }
    });
}
void boot().catch(fail);
