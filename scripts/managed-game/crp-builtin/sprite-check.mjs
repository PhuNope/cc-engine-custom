// A smaller stencil writer covers the center of a larger Sprite. The
// before-Sprite draw must disappear under the base. Two ordered masked
// overrides overlap at the center, with the project fragment drawn last.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { stageGame } from '../stage.mjs';
import { STACK_PROFILE } from '../sprite-source.mjs';

export async function spritePair() {
    const table = JSON.parse(await readFile(new URL('../fixtures/camera.scene.json', import.meta.url)));
    const uuid = '96147cf7-8132-48a0-8ee4-738e0f228439';
    const filter = 2, writer = 4;
    table[11]._visibility = filter | writer;
    const other = structuredClone(table[2]);
    other._name = 'Writer';
    other._id = 'writer';
    table[1]._children.push({ __id__: table.push(other) - 1 });
    for (const [owner, layer, width] of [[table[2], filter, 10], [other, writer, 4]]) {
        owner._layer = layer;
        owner._lpos.x = owner._lpos.y = 0;
        const node = { __id__: table.indexOf(owner) };
        owner._components = [{ __id__: table.length }, { __id__: table.length + 1 }];
        table.push({ __type__: 'cc.UITransform', _enabled: true, node,
            _contentSize: { __type__: 'cc.Size', width, height: width },
            _anchorPoint: { __type__: 'cc.Vec2', x: .5, y: .5 } },
        { __type__: 'cc.Sprite', _enabled: true, node, _type: 0, _sizeMode: 0,
            _color: { __type__: 'cc.Color', r: 255, g: 255, b: 255, a: 255 },
            _spriteFrame: { __uuid__: uuid, __expectedType__: 'cc.SpriteFrame' } });
    }
    return { table, uuid, filter, writer, other };
}

export async function stageSpriteCheck(root) {
    const { table, uuid, filter, writer } = await spritePair();
    const materialUuid = '236f04fb-091d-47d5-9de6-d7fa21d6b213';
    const effectUuid = '412d2ceb-51a5-4c2c-a828-235dc2819bd7';
    const settings = { filter, writer, stencil: 1, material: 1, color: [250, 20, 30, 255] };
    table[0].renderObjectsV2 = [
        { name: 'Red', enabled: true, event: 'afterTransparent', settings },
        { name: 'Project', enabled: true, event: 'afterTransparent',
            settings: { ...settings, material: 3, materialUuid, passIndex: 0 } },
        { name: 'Under', enabled: true, event: 'beforeTransparent', settings: { ...settings, stencil: 0 } },
    ];
    const material = JSON.stringify({ __type__: 'cc.Material', _effectAsset: { __uuid__: effectUuid },
        _techIdx: 0, _defines: [{}], _props: [{ mainColor: { __type__: 'cc.Color', r: 52, g: 98, b: 236, a: 255 } }] });
    const effect = `CCEffect %{
{"techniques":[{"passes":[{"vert":"sprite-vs:vert","frag":"blue:frag"}]}]}
}%
CCProgram blue %{
vec4 frag(vec4 src, vec4 color) { return color; }
}%
`;
    const digest = s => createHash('sha256').update(s).digest('hex');
    const assets = join(root, 'assets'), scenePath = join(root, 'scene.json');
    const spritePath = join(root, 'sprite.rgba'), materialPath = join(root, 'material.json');
    await mkdir(assets);
    await writeFile(scenePath, JSON.stringify(table));
    await writeFile(materialPath, JSON.stringify({ uuid: materialUuid, passIndex: 0, material, effectUuid, effect,
        chunks: {}, materialSha256: digest(material), effectSha256: digest(effect) }));
    await writeFile(spritePath, Buffer.concat([Buffer.from(uuid), Buffer.from([0,0,0,1,0,0,0,1,22,245,193,255])]));
    await stageGame({ assets, scenePath, spritePath, materialPath, profile: STACK_PROFILE, width: 640, height: 480 });
    return assets;
}
