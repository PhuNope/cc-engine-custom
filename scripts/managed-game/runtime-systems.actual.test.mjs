// Independent actual native Director persistence gate. No editor transport or synthetic scene engine.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {stageGame,CAMERA_PROFILE} from './stage.mjs';
import {qualifyBoot} from './boot-oracle.mjs';
test('actual native Director transfers the same ordered startup roots across scene changes',async()=>{
    const root=await mkdtemp(join(tmpdir(),'gd13-native-'));
    try{
        const assets=join(root,'assets'),scenePath=join(root,'scene.json');await mkdir(assets);
        const table=JSON.parse(await readFile(new URL('./fixtures/camera.scene.json',import.meta.url),'utf8'));
        table[0].systemsV1={version:1,actions:[],services:[{name:'Score',initial:7},{name:'Clock',initial:3}],navigation:null};
        const bytes=Buffer.from(JSON.stringify(table));await writeFile(scenePath,bytes);
        await stageGame({scenePath,assets,width:640,height:480,profile:CAMERA_PROFILE});
        const cleanup=await qualifyBoot(true,{assetsPath:assets,sceneSha256:createHash('sha256').update(bytes).digest('hex')},undefined,async()=>false,{systemsTransitionCI:true});
        assert.equal(cleanup?.chromiumShutdown,'graceful');assert.equal(cleanup?.cleanExit,true);
    }finally{await rm(root,{recursive:true,force:true,maxRetries:5,retryDelay:100});}
});
