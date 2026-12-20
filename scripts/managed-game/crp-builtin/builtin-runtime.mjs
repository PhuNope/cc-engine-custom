export async function read(path, digest) {
    const response = await fetch(path);
    if (!response.ok) throw Error('Unavailable: ' + path);
    const bytes = await response.arrayBuffer();
    if (digest) {
        const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
        const actual = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
        if (actual !== digest) throw Error('Mismatched Builtin artifact: ' + path);
    }
    return bytes;
}

async function register(cc, effects) {
    const builders = cc.rendering.customPipelineBuilderMap;
    const root = cc.director.root;
    if (cc.game.inited || builders.has('Builtin') || !root?.pipelineEvent || root.pipeline ||
        root.device.gfxAPI !== cc.gfx.API.WEBGL2) throw Error('Expected a fresh WebGL2 Root');
    const { registeredClasses } = await import('./builtin.mjs');
    const builder = builders.get('Builtin');
    if (!builder || typeof builder.setup !== 'function' || typeof builder.windowResize !== 'function'
        || cc.rendering.getCustomPipeline('Builtin') !== builder || builder === builders.get('Forward')) {
        throw Error('Builtin did not register a distinct real pipeline builder');
    }
    for (const { name, id } of registeredClasses) {
        const component = cc.js.getClassByName(name);
        if (!component || cc.js.getClassById(id) !== component || !(component.prototype instanceof cc.Component)) {
            throw Error('Cocos class/UUID registration mismatch: ' + name);
        }
    }
    registerEffects(cc, effects);
    return registeredClasses.map(c => c.name);
}

export function registerEffects(cc, effects) {
    for (const { name, uuid, shaders, techniques } of effects) {
        const asset = new cc.EffectAsset(name);
        Object.assign(asset, { _uuid: uuid, shaders, techniques });
        asset.onLoaded();
        if (cc.EffectAsset.get(name) !== asset) throw Error('Unregistered effect ' + name);
    }
}

export async function initBuiltin(cc, design, effects, layout) {
    const url = URL.createObjectURL(new Blob([layout]));
    let classes;
    cc.game.onPostSubsystemInitDelegate.add(async () => { classes = await register(cc, effects); });
    try {
        await cc.game.init({ overrideSettings: {
            engine: { macros: { CUSTOM_PIPELINE_NAME: 'Builtin' } },
            rendering: { renderMode: 2, customPipeline: true, effectSettingsPath: url },
            screen: { frameRate: 60, designResolution: { ...design, policy: 2 } },
            splashScreen: { totalTime: 0 },
        } });
    } finally { URL.revokeObjectURL(url); }
    const root = cc.director.root;
    if (!classes || !cc.game.inited || !root.usesCustomPipeline || root.pipeline !== root.customPipeline ||
        cc.macro.CUSTOM_PIPELINE_NAME !== 'Builtin') throw Error('Builtin CRP did not start');
    return classes;
}
