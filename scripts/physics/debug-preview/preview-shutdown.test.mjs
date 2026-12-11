import {test} from 'node:test';
import assert from 'node:assert/strict';
import {disposePreviewResources} from './preview-shutdown.mjs';

test('preview cleanup releases in order before verifying',()=>{
    const calls=[];
    disposePreviewResources(['sampler','control','peer','scene','asset'].map(name=>()=>calls.push(name)),()=>calls.push('verify'));
    assert.deepEqual(calls,['sampler','control','peer','scene','asset','verify']);
});

test('failed cleanup still attempts remaining releases and never confirms',()=>{
    const calls=[];
    assert.throws(()=>disposePreviewResources([
        ()=>calls.push('stop'),
        ()=>{calls.push('scene');throw Error('private detail');},
        ()=>calls.push('asset'),
    ],()=>calls.push('verify')),error=>error.message==='Preview resource cleanup failed');
    assert.deepEqual(calls,['stop','scene','asset']);
});

test('verification failure rejects local cleanup confirmation',()=>{
    assert.throws(()=>disposePreviewResources([()=>{}],()=>{throw Error('remaining geometry');}),
        error=>error.message==='Preview cleanup verification failed');
});
