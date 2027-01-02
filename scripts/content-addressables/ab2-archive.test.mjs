import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm,mkdir,readdir,symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {hash,canonical,layout,writeArchive,verifyArchive} from './ab2-archive.mjs';
import {admitExport,stagePackage,verifyPackage} from './ab2-package.mjs';
const golden=JSON.parse(await readFile(new URL('./fixtures/ab2-golden.json',import.meta.url)));
const c=JSON.parse(golden.catalog),route=c.archives[0];
async function temp(t){const d=await mkdtemp(join(tmpdir(),'ab2-'));t.after(()=>rm(d,{recursive:true,force:true}));return d;}
for(const g of golden.cases)test('AB2 cross-language '+g.name,async t=>{
    const d=await temp(t),file=join(d,'game.data');await writeFile(file,Buffer.from(g.hex,'hex'));
    if(g.accept)assert.equal((await verifyArchive(file,route,g.pin,c)).index.objects.length,3);
    else await assert.rejects(verifyArchive(file,route,g.pin,c));
});
test('AB2 Node writer matches independently generated golden byte for byte',async t=>{
    const d=await temp(t),p=join(d,'game.data');
    const os=[Buffer.from('data bundle payload\x00\xff','latin1'),Buffer.alloc(0),Buffer.from('abc')].map(bytes=>({id:hash(bytes),bytes,kind:'raw',owners:['main']}));
    const a=await writeArchive(p,route,os,c);assert.deepEqual(a,golden.cases[0].pin);assert.equal((await readFile(p)).toString('hex'),golden.cases[0].hex);
    const {object}=await verifyArchive(p,route,a,c,{objectId:hash(Buffer.alloc(0))});assert.equal(object.length,0);
    await assert.rejects(verifyArchive(p,route,a,c,{objectId:'a'.repeat(64)}),/object missing/);
});
test('AB2 maximum entry and overflow; chunked exact readback',async t=>{
    const d=await temp(t),p=join(d,'game.data'),bytes=Buffer.alloc(32*1024*1024,33),id=hash(bytes);
    const pin=await writeArchive(p,route,[{id,bytes,kind:'raw',owners:['main']}],c);
    assert.deepEqual((await verifyArchive(p,route,pin,c,{objectId:id})).object,bytes);
    const tooBig=Buffer.alloc(bytes.length+1);
    assert.throws(()=>layout(route,[{id:hash(tooBig),bytes:tooBig,kind:'raw',owners:['main']}],c),/object bytes/);
    assert.throws(()=>layout(route,[],c),/object count/);
    assert.throws(()=>layout(route,[{id,bytes,kind:'invalid',owners:['main']}],c),/object ABI/);
});
const base=JSON.parse(await readFile(new URL('./fixtures/ab1-golden.json',import.meta.url))).cases[0].request;
function fixture(mode,{conflict=false}={}){
    const r=structuredClone(base);r.profileId=mode;r.config.selected=mode;
    const files=new Map(),rows=[];
    r.inventory.assets.forEach((a,i)=>{
        const bytes=Buffer.from(i<2||conflict&&i===5?'shared bytes':'fixture asset '+i);
        a.sourceSha256=hash(bytes);a.bytes=bytes.length;
        const artifact='resources/shared/'+a.sourceSha256+'.bin';files.set(artifact,bytes);
        rows.push({uuid:a.uuid,path:a.url.slice(5),bundle:a.bundle,bytes:a.bytes,sha256:a.sourceSha256,artifact,decision:'keep',dependencies:r.inventory.edges.filter(e=>e.from===a.uuid).map(e=>e.to)});
    });
    r.sourceFingerprint=hash(canonical(r.inventory));
    files.set('fc4-plan.json',canonical({rows}));files.set('fc3-receipt.json',Buffer.from('{}'));
    files.set('fc5-installed.json',canonical({toolchain:{mode:'release'},capabilities:{logical:[]},engine:{sha256:'a'.repeat(64)},loaders:[]}));
    files.set('scene.json',Buffer.from('baked scene'));
    files.set('sprite.rgba',Buffer.from([12,43,82,255]));
    return {r,sealed:{files,receipt:{preset:{mode:'Release'}},receiptSha256:'c'.repeat(64)}};
}
test('AB2 all 3 real physical layouts, same typed source catalog, shared ownership and exact bytes',async t=>{
    const d=await temp(t),results=[];
    for(const [mode,count] of [['per-bundle',5],['pack-all',1],['custom',4]]){
        const {r,sealed}=fixture(mode),a=admitExport(sealed,r),p=join(d,mode);
        const result=await stagePackage(p,a);
        assert.equal(result.summary.archives,count);assert.equal(result.summary.objects,7);assert.equal(result.summary.loosePayloadFiles,0);
        assert.equal((await readdir(p)).filter(x=>x.endsWith('.data')).length,count);
        assert.equal(result.catalog.assets[0].objectId,result.catalog.assets[1].objectId);
        const alias=result.receipt.assets.find(x=>x.id===result.catalog.assets[1].id);
        const route=result.catalog.archives.find(x=>x.id===alias.archiveId),pin=result.pins.archives.find(x=>x.id===route.id);
        assert.equal((await verifyArchive(join(p,route.alias),route,pin,result.catalog,{objectId:alias.objectId})).object.toString(),'shared bytes');
        const second=await stagePackage(p,a);assert.deepEqual(second,result);results.push(result);
    }
    assert.deepEqual(results[0].catalog.assets,results[1].catalog.assets);assert.deepEqual(results[1].catalog.assets,results[2].catalog.assets);
});
test('AB2 rejects incompatible equal bytes, stale source, absent retention, invalid deps and unknown payload',()=>{
    assert.throws(()=>{const f=fixture('pack-all',{conflict:true});admitExport(f.sealed,f.r)},/incompatible/);
    for(const kind of ['source','retention','dependency','unclassified','mode','remote-main']){
        const f=fixture('pack-all'),p=JSON.parse(f.sealed.files.get('fc4-plan.json'));
        if(kind==='source')p.rows[0].sha256='a'.repeat(64);
        if(kind==='retention')p.rows.pop();
        if(kind==='dependency')p.rows[0].dependencies=['00000000-0000-4000-8000-000000000006'];
        if(kind==='unclassified')f.sealed.files.set('unreviewed.dat',Buffer.from('bad'));
        if(kind==='mode')f.sealed.receipt.preset.mode='Debug';
        if(kind==='remote-main')f.r.config.profiles.find(x=>x.id===f.r.profileId).policies=[{bundleId:'main',scope:'remote',channel:'dlc',activation:'on-demand'}];
        f.sealed.files.set('fc4-plan.json',canonical(p));assert.throws(()=>admitExport(f.sealed,f.r),kind);
    }
});
test('AB2 failed staging, stale callback, cancel and corrupt old output preserve prior bytes',async t=>{
    const d=await temp(t),p=join(d,'game'),f=fixture('pack-all'),a=admitExport(f.sealed,f.r);
    const old=await stagePackage(p,a);const file=join(p,'game.data'),bytes=await readFile(file);
    await assert.rejects(stagePackage(p,a,{beforePublish:()=>{throw Error('source drift')}}),/source drift/);
    const ctl=new AbortController();await assert.rejects(stagePackage(p,a,{signal:ctl.signal,beforePublish:()=>ctl.abort()}),/cancelled/);
    await assert.rejects(stagePackage(p,a,{afterPromote:async out=>{const file=join(out,'game.data'),b=await readFile(file);b[b.length-1]^=1;await writeFile(file,b);}}),/hash/);
    assert.deepEqual(await readFile(file),bytes);assert.deepEqual(await verifyPackage(p,old.receiptSha256),old);
    await writeFile(join(p,'unexpected.bin'),Buffer.from('loose'));await assert.rejects(stagePackage(p,a),/unexpected loose/);
    await assert.rejects(verifyPackage(p,old.receiptSha256),/unexpected loose/);assert.deepEqual(await readFile(file),bytes);
    const other=join(d,'other');await mkdir(other);await writeFile(join(other,'user.txt'),'preserve');
    await assert.rejects(stagePackage(other,a));assert.equal(await readFile(join(other,'user.txt'),'utf8'),'preserve');
    assert.deepEqual((await readdir(d)).sort(),['game','other']);
});
test('AB2 repinned route mutation fails even if archive pins are valid',async t=>{
    const d=await temp(t),p=join(d,'out'),f=fixture('per-bundle'),result=await stagePackage(p,admitExport(f.sealed,f.r));
    const r=structuredClone(result.receipt);r.assets[0].archiveId='main';const raw=canonical(r);await writeFile(join(p,'ab2-receipt.json'),raw);
    await assert.rejects(verifyPackage(p,hash(raw)),/asset route/);
    await assert.rejects(verifyPackage(p,result.receiptSha256),/receipt pin/);
});

test('AB2 equal source bytes in isolated delivery scopes have separate frames, not cross-scope alias',async t=>{
    const d=await temp(t),f=fixture('per-bundle',{conflict:true});
    // Remove UI -> main dependency on the remote source witness, keep actual
    // text aliases in distinct scopes. The texture gets a separate digest to
    // avoid incompatible same-archive content in UI.
    const a=f.r.inventory.assets[5],b=Buffer.from('texture unique');
    a.bytes=b.length;a.sourceSha256=hash(b);
    f.r.inventory.edges=f.r.inventory.edges.filter(e=>e.from!==f.r.inventory.assets[1].uuid);
    f.r.inventory.bundles.find(x=>x.id==='ui').dependencies=['main'];
    f.r.sourceFingerprint=hash(canonical(f.r.inventory));
    f.r.config.profiles.find(x=>x.id===f.r.profileId).policies=[{bundleId:'ui',scope:'remote',channel:'dlc',activation:'on-demand'}];
    const rows=JSON.parse(f.sealed.files.get('fc4-plan.json'));rows.rows[1].dependencies=[];
    Object.assign(rows.rows[5],{bytes:b.length,sha256:a.sourceSha256,artifact:'resources/shared/'+a.sourceSha256+'.bin'});
    f.sealed.files.set(rows.rows[5].artifact,b);f.sealed.files.set('fc4-plan.json',canonical(rows));
    const out=await stagePackage(join(d,'scoped'),admitExport(f.sealed,f.r));
    const [x,y]=out.receipt.assets;
    assert.equal(x.objectId,y.objectId);assert.notEqual(x.archiveId,y.archiveId);
    assert.equal(out.receipt.bundlePolicies.find(x=>x.bundleId==='ui').scope,'remote');
});

test('AB2 canonical parent aliases use the same physical staging directory; final link refused',async t=>{
    const d=await temp(t),real=join(d,'real'),alias=join(d,'alias'),nested=join(real,'nested');await mkdir(nested,{recursive:true});
    await symlink(real,alias,process.platform==='win32'?'junction':'dir');
    const f=fixture('pack-all'),a=admitExport(f.sealed,f.r);
    await assert.rejects(stagePackage(join(alias,'out'),a),/output parent/);
    const staged=await stagePackage(join(alias,'nested','out'),a);
    const exact=await verifyPackage(join(nested,'out'),staged.receiptSha256);assert.deepEqual(exact,staged);
    assert.deepEqual((await readdir(nested)).sort(),['out']);
});
