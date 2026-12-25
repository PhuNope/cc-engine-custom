import test from 'node:test';
import assert from 'node:assert/strict';
import { verifySavedLayoutPixels } from './saved-layout-pixels.mjs';
const width = 640, height = 480;
function fixture(left = [-9.25,2], center = [1.5,-2], right = false) {
    const a = Buffer.alloc(width*height*4);
    for (let i=0;i<a.length;i+=4) a.set([14,26,46,255],i);
    function paint([x,y],rgb) {
        const cx = Math.floor(width/2 + height*x/20), cy = Math.floor(height/2 - height*y/20);
        for (let b=cy-10;b<cy+10;b++) for (let c=cx-10;c<cx+10;c++) {
            a.set([...rgb,255],(b*width+c)*4);
        }
    }
    paint(left,[54,113,182]); paint(center,[54,226,182]);
    if (right) paint([7,0],[54,113,182]);
    return a;
}
test('saved layout oracle accepts correct pixels and rejects unsaved or unculled frames',()=>{
    assert.equal(verifySavedLayoutPixels(width,height,fixture()).rightCulled,true);
    assert.throws(()=>verifySavedLayoutPixels(width,height,fixture([-7,0],[0,0],true)));
    assert.throws(()=>verifySavedLayoutPixels(width,height,fixture([-9.25,2],[1.5,-2],true)));
    assert.throws(()=>verifySavedLayoutPixels(width,height,fixture([-9.25,-2],[1.5,2])));
    const stray = fixture();
    stray.set([54,113,182,255], (10*width + width-10)*4);
    assert.throws(()=>verifySavedLayoutPixels(width,height,stray), /Unexpected Right/);
});
