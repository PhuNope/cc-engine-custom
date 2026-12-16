// Trusted Camera-stage module. Sample WebGL in the render task, before
// presentation can invalidate the default framebuffer. Never attach a
// second visible canvas or run a free-standing frame producer.
let surface;
export function readCamera(cc, width, height) {
    if (![width, height].every(n => Number.isInteger(n) && n > 0 && n <= 1024)) {
        throw new Error('Invalid readback dimensions');
    }
    return new Promise((resolve, reject) => {
        cc.director.once(cc.Director.EVENT_AFTER_RENDER, () => {
            try {
                const source = document.getElementById('GameCanvas');
                const r = source.getBoundingClientRect();
                const left = Math.max(0, r.left), top = Math.max(0, r.top);
                const w = Math.min(innerWidth, r.right) - left;
                const h = Math.min(innerHeight, r.bottom) - top;
                if (!(w > 0 && h > 0 && source.width && source.height)) throw new Error('Empty canvas');
                surface ??= document.createElement('canvas');
                if (surface.width !== width || surface.height !== height) {
                    surface.width = width;
                    surface.height = height;
                }
                const ctx = surface.getContext('2d', { willReadFrequently: true });
                ctx.globalCompositeOperation = 'copy';
                const sx = source.width / r.width, sy = source.height / r.height;
                ctx.drawImage(source, (left - r.left) * sx, (top - r.top) * sy, w * sx, h * sy,
                    0, 0, width, height);
                const png = surface.toDataURL('image/png');
                const prefix = 'data:image/png;base64,';
                if (!png.startsWith(prefix) || png.length > prefix.length + 699052) {
                    throw new Error('Camera PNG exceeds transport budget');
                }
                resolve(png.slice(prefix.length));
            } catch (error) { reject(error); }
        });
    });
}
