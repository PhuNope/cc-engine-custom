// Trusted Camera-stage module. Sample WebGL in the render task, before
// presentation can invalidate the default framebuffer. Never attach a
// second visible canvas or run a free-standing frame producer.
let surface;
// Qualification-only samples from the actual render Camera. WorldToScreen
// supplies an independent basis, not a fit to the measured object pixels.
export function cameraProjection(cc, source = document.getElementById('GameCanvas'), r = source.getBoundingClientRect()) {
    const camera = cc.director.getScene().getComponentInChildren(cc.Camera)?.camera;
    if (!camera || !(camera.width > 0 && camera.height > 0)) throw Error('Missing render Camera projection');
    const point = (x,y) => {
        const p = camera.worldToScreen(new cc.Vec3(), new cc.Vec3(x,y,0));
        return [p.x,p.y];
    };
    const x=Math.max(0,r.left), y=Math.max(0,r.top);
    const gl=cc.director.root.device.gl;
    return {
        rect:[r.left,r.top,r.width,r.height],
        clip:[x,y,Math.min(innerWidth,r.right)-x,Math.min(innerHeight,r.bottom)-y],
        inner:[innerWidth,innerHeight],
        client:[document.documentElement.clientWidth,document.documentElement.clientHeight],
        buffer:[source.width,source.height], drawing:[gl.drawingBufferWidth,gl.drawingBufferHeight],
        camera:[camera.width,camera.height],
        viewport:[camera.viewport.x,camera.viewport.y,camera.viewport.width,camera.viewport.height],
        dpr:devicePixelRatio, director:cc.director.getTotalFrames(),
        points:[point(0,0),point(1,0),point(0,1)],
    };
}
export function readCamera(cc, width, height, measure = false, fullScene = false) {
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
                if (fullScene) {
                    const camera = cc.director.getScene().getComponentInChildren(cc.Camera)?.camera;
                    const viewport = camera?.viewport;
                    if (source.width !== width || source.height !== height || camera?.width !== width ||
                        camera?.height !== height || !viewport || viewport.x !== 0 || viewport.y !== 0 ||
                        viewport.width !== 1 || viewport.height !== 1) throw Error('Scene surface/projection changed');
                }
                const ctx = surface.getContext('2d', { willReadFrequently: true });
                ctx.globalCompositeOperation = 'copy';
                const sx = source.width / r.width, sy = source.height / r.height;
                if (fullScene) ctx.drawImage(source, 0, 0, width, height);
                else ctx.drawImage(source, (left - r.left) * sx, (top - r.top) * sy, w * sx, h * sy,
                    0, 0, width, height);
                const png = surface.toDataURL('image/png');
                const prefix = 'data:image/png;base64,';
                if (!png.startsWith(prefix) || png.length > prefix.length + 699052) {
                    throw new Error('Camera PNG exceeds transport budget');
                }
                const data=png.slice(prefix.length);
                resolve(measure ? {png:data,projection:cameraProjection(cc,source,r)} : data);
            } catch (error) { reject(error); }
        });
    });
}
