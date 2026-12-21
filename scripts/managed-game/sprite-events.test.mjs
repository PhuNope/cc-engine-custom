import assert from 'node:assert/strict';
import test from 'node:test';
import { assertSpriteEvent, spriteEventCatalog } from './sprite-events.mjs';
import { spriteGroups } from './sprite-layout.mjs';

test('opaque and managed Sprite boundaries are admitted; future CRP events are diagnostic', () => {
    const catalog = spriteEventCatalog();
    assert.deepEqual(catalog.map(({ id, event, supported }) => [id, event, supported]), [
        [0, 'afterTransparent', true], [1, 'beforeTransparent', true],
        [2, 'beforeOpaque', true], [3, 'afterOpaque', true],
        [4, 'beforeSkybox', false], [5, 'afterSkybox', false],
        [6, 'beforePostProcess', false], [7, 'afterPostProcess', false],
    ]);
    for (const { event, supported } of catalog) {
        if (supported) assert.doesNotThrow(() => assertSpriteEvent(event));
        else assert.throws(() => assertSpriteEvent(event), err =>
            err.message.includes(event) && err.message.includes('is unavailable in the managed Cocos Render Pipeline'));
    }
    for (const unknown of [undefined, 'afterWorldSprites', 'post', 1]) {
        assert.throws(() => assertSpriteEvent(unknown), /Unknown Render Objects injection point/);
    }
});

test('the runtime planner must reject unsupported events instead of silently dropping them', () => {
    const t = { renderObjectsV2: [{ name: 'Do not silently skip', enabled: true, event: 'beforeSkybox',
        settings: { filter: 1, writer: 0, material: 0, stencil: 0, color: [1, 2, 3, 255] } }] };
    const draws = [{ owner: { _layer: 1 } }];
    for (const enabled of [true, false]) {
        t.renderObjectsV2[0].enabled = enabled;
        assert.throws(() => spriteGroups(draws, t), /beforeSkybox.*is unavailable in the managed Cocos Render Pipeline/);
    }
});

test('opaque boundaries precede world Sprites and preserve authored ties', () => {
    const events = ['afterTransparent', 'afterOpaque', 'beforeTransparent', 'beforeOpaque', 'afterOpaque'];
    const renderObjectsV2 = events.map((event, index) => ({
        event, enabled: true, settings: { index, filter: 1, stencil: 0 },
    }));
    const groups = spriteGroups([{ owner: { _layer: 1 } }], { renderObjectsV2 });
    assert.deepEqual(groups.map(g => g.feature?.index), [3, 1, 4, 2, undefined, 0]);
});
