// Development controls only. Never mutate the verified Rust output.
export function mixedVariant(bytes, mode) {
    const table = JSON.parse(bytes);
    const [lower, upper] = table[0].renderObjectsV2;
    if (lower.event !== 'afterOpaque' || upper.event !== 'beforeOpaque'
        || !table[0].meshV1 || lower.settings.stencil !== 1 || upper.settings.stencil !== 1) {
        throw Error('Expected the mixed opaque sample');
    }
    switch (mode) {
    case 'original': return bytes;
    case 'reverse':
        [lower.event, upper.event] = [upper.event, lower.event];
        break;
    case 'unmasked':
        lower.settings.stencil = upper.settings.stencil = 0;
        break;
    case 'base':
        lower.enabled = upper.enabled = false;
        break;
    default: throw Error('Unknown mixed scene variant');
    }
    return Buffer.from(JSON.stringify(table));
}
