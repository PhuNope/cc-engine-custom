// Dedicated trusted Rust native export input. No arbitrary file scan or
// execution of exported bootstrap/game scripts.
import {lstat,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

async function bounded(path,limit){
    const info=await lstat(path);
    assert.ok(info.isFile()&&info.size>0&&info.size<=limit,'Invalid authored preview input');
    const raw=await readFile(path);
    assert.equal(raw.length,info.size,'Authored input changed');
    return raw;
}
export async function readAuthoredInput(root,digest){
    const scene=await bounded(resolve(root,'scenes/current.cocos.scene'),1024*1024);
    const table=JSON.parse(scene.toString('utf8'));
    assert.ok(Array.isArray(table)&&table[0]?.__type__==='cc.SceneAsset','Expected native SceneAsset');
    const raw=await bounded(resolve(root,'physics-settings.json'),65536);
    const settings=JSON.parse(raw.toString('utf8'));
    const physics=settings.physics,solver=physics?.box2DWasm,matrix=physics?.collisionMatrix;
    assert.ok(physics?.backend2D==='cocos.box2d-v3-components'&&solver?.baseUrl==='./physics/'
        &&solver.expectedManifestSha256===digest,'Authored solver settings mismatch');
    assert.ok(Number.isInteger(solver.capacity)&&solver.capacity>=1&&solver.capacity<=48
        &&Number.isInteger(solver.solverSubsteps)&&solver.solverSubsteps>=1&&solver.solverSubsteps<=16
        &&Number.isInteger(solver.timeoutMs)&&solver.timeoutMs>=1&&solver.timeoutMs<=30000,'Authored solver limits');
    assert.ok(matrix&&Object.keys(matrix).length===32&&Array.from({length:32},(_,i)=>matrix[i])
        .every(mask=>Number.isInteger(mask)&&mask>=0&&mask<=0xffffffff),'Authored collision matrix');
    return {scene,physics:{backend2D:physics.backend2D,collisionMatrix:matrix,box2DWasm:{
        expectedManifestSha256:digest,capacity:solver.capacity,solverSubsteps:solver.solverSubsteps,timeoutMs:solver.timeoutMs
    }}};
}
