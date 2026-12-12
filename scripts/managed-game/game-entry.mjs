// Candidate game entry; actual Engine boot/render qualification is separate.
// No diagnostic physics bootstrap, fake ready event or authenticated ACK.
async function read(path) {
    const response = await fetch(path);
    if (!response.ok) throw new Error('Game asset unavailable');
    return response;
}
let cc;
async function boot() {
    const config = await (await read('/config.json')).json();
    if (config.version !== 1 || config.profile !== 'managed-game-webgl-scene-v1') {
        throw new Error('Unsupported game profile');
    }
    cc = await import(config.entry);
    await cc.game.init({ overrideSettings: {
        rendering: { renderMode: 2, customPipeline: false },
        screen: { frameRate: 60 },
    } });
    if (!cc.game.inited) throw new Error('Game initialization incomplete');
    const details = new cc.Details();
    const asset = cc.deserialize(await (await read('/scene.json')).text(), details, {
        reportMissingClass: () => { throw new Error('Unknown serialized class'); },
    });
    if (!(asset instanceof cc.SceneAsset) || !asset.validate() || details.uuidList.length) {
        throw new Error('Unsupported game scene');
    }
    cc.game.run(() => {
        try {
            cc.director.runSceneImmediate(asset);
        } catch {
            document.body.dataset.gameFailed = 'true';
            cc.game.pause();
        }
    });
}
void boot().catch(() => {
    document.body.dataset.gameFailed = 'true';
    if (cc?.game?.inited) cc.game.pause();
});
