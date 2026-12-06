'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const cli=path.join(__dirname,'shader-compiler-cli.cjs');
function run(args) {
    const r=spawnSync(process.execPath,[cli,...args],{encoding:'utf8',timeout:10000,maxBuffer:128*1024});
    assert.ifError(r.error);assert.equal(r.signal,null);assert.equal(r.stderr,'');
    const lines=r.stdout.trim().split('\n');assert.equal(lines.length,1);
    return {status:r.status,response:JSON.parse(lines[0])};
}
function root(t) {
    const dir=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-cli-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;
}
function error(result,code,status=1) {
    assert.equal(result.status,status);assert.equal(result.response.version,1);
    assert.equal(result.response.ok,false);assert.equal(result.response.diagnostics[0].code,code);
}
test('CLI always emits a single versioned JSON diagnostic on invalid invocation',()=>{
    error(run([]),'USAGE',2);error(run(['unknown']),'USAGE',2);
    error(run(['identify','relative.json']),'INVALID_PATH');
    error(run(['verify','relative','../escape']),'INVALID_HASH');
});
test('CLI rejects malformed or oversized JSON and unknown host option fields',t=>{
    const dir=root(t),file=path.join(dir,'options.json');
    fs.writeFileSync(file,'{');error(run(['identify',file]),'INVALID_JSON');
    fs.truncateSync(file,9*1024*1024);error(run(['identify',file]),'INVALID_FILE_SIZE');
    fs.writeFileSync(file,JSON.stringify({version:1,glslangValidator:'bad',spirvCross:'bad',args:['--anything']}));
    error(run(['identify',file]),'INVALID_REQUEST');
    fs.writeFileSync(file,JSON.stringify({version:1,glslangValidator:'bad',spirvCross:'bad'}));
    error(run(['identify',file]),'INVALID_PATH');
});
test('CLI verifies only a caller-provided manifest digest and rejects output symlinks or missing manifests',t=>{
    const dir=root(t);
    error(run(['verify',dir,'0'.repeat(64)]),'VERIFY_FAILED');
    fs.writeFileSync(path.join(dir,'shader-artifacts.json'),'{}');
    error(run(['verify',dir,'0'.repeat(64)]),'VERIFY_FAILED');
    error(run(['verify',path.join(dir,'shader-artifacts.json'),'0'.repeat(64)]),'INVALID_PATH');
});

function discoveryFixture(t) {
    const dir=root(t),source=path.join(dir,'sources'),catalog=path.join(dir,'catalog.json'),selection=path.join(dir,'selection.json');
    const {createHash}=require('node:crypto'),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
    fs.mkdirSync(source);
    const effect=Buffer.from('CCEffect %{\n  techniques:\n  - passes:\n    - compute: kernel\n}%\nCCProgram kernel %{\n#version 450\nvoid main() {}\n}%\n');
    const id=hash(effect),uuid='60f7195c-ec2a-45eb-ba94-8955f60e81d0';fs.writeFileSync(path.join(source,id),effect);
    const input={version:1,request:{version:1,features:{version:1,target:'linux-vulkan',enable:['ui']},
        toolchainSha256:'a'.repeat(64),boot:[],onDemand:['dlc'],packages:[{id:'dlc',dependencies:[],variants:[]}]},
        catalog:{version:1,effects:[{uuid,descriptor:{package:'dlc',id:'fx',sha256:id,externals:[]},requires:['ui'],defaults:{}}],
            materials:[],retained:[{package:'dlc',id:'runtime',effectUuid:uuid,technique:0,defines:[{}]}]},
        chunkCatalog:{version:1,chunks:[]}};
    fs.writeFileSync(catalog,JSON.stringify(input));
    return {dir,source,catalog,selection,input,id,hash};
}
test('discover needs no host executable, emits bounded summary and exact report digest',t=>{
    const f=discoveryFixture(t),out=path.join(f.dir,'discovery');
    const args=['discover',f.catalog,f.source,out],result=run(args);
    assert.equal(result.status,0);assert.equal(result.response.command,'discover');
    const s=result.response.result,bytes=fs.readFileSync(path.join(out,'discovery.json')),report=JSON.parse(bytes);
    assert.equal(s.discoverySha256,f.hash(bytes));assert.equal(s.catalogSha256,f.hash(fs.readFileSync(f.catalog)));
    assert.equal(report.catalogSha256,s.catalogSha256);assert.equal(report.discovery.fingerprint,s.discoveryFingerprint);
    assert.equal(report.discovery.groups.length,1);assert.equal(s.counts.uniquePassVariants,1);
    assert.equal(s.buildQualified,false);assert.equal(s.groups,undefined);
    error(run(args),'OUTPUT_EXISTS');
    error(run(['discover',f.catalog,f.source,path.join(f.source,'inside')]),'INVALID_PATH');
    const again=path.join(f.dir,'again');assert.deepEqual(run(['discover',f.catalog,f.source,again]).response.result,s);
    fs.writeFileSync(path.join(f.source,f.id),'tampered');
    const bad=path.join(f.dir,'bad');error(run(['discover',f.catalog,f.source,bad]),'SOURCE_HASH_MISMATCH');
    assert.equal(fs.existsSync(bad),false);
});
test('prepare rejects stale catalog, stale fingerprint, unknown group and unsupported mode before host access',t=>{
    const f=discoveryFixture(t),out=path.join(f.dir,'discovery');
    const d=run(['discover',f.catalog,f.source,out]).response.result;
    const groupKey=JSON.parse(fs.readFileSync(path.join(out,'discovery.json'),'utf8')).discovery.groups[0].key;
    const s={version:1,catalogSha256:d.catalogSha256,discoveryFingerprint:d.discoveryFingerprint,groupKey,mode:'reflected',policy:{id:'compute'}};
    const prepare=selection=>{
        fs.writeFileSync(f.selection,JSON.stringify(selection));
        const destination=path.join(f.dir,'prepared');
        const result=run(['prepare',f.catalog,f.source,destination,path.join(f.dir,'missing-host.json'),f.selection]);
        assert.equal(fs.existsSync(destination),false);return result;
    };
    error(prepare({...s,catalogSha256:'b'.repeat(64)}),'STALE_DISCOVERY');
    error(prepare({...s,discoveryFingerprint:'b'.repeat(64)}),'STALE_DISCOVERY');
    error(prepare({...s,groupKey:'b'.repeat(64)}),'UNKNOWN_GROUP');
    error(prepare({...s,mode:'dynamic'}),'INVALID_REQUEST');
    error(prepare({...s,policy:{id:'compute',dynamicStates:2}}),'INVALID_REQUEST');
    error(prepare({...s,context:{}}),'INVALID_REQUEST');
    fs.appendFileSync(f.catalog,'\n');error(prepare(s),'STALE_DISCOVERY');
});

test('prepared commands reject missing digest and dynamic legacy compile request',t=>{
    const f=discoveryFixture(t);
    error(run(['compile-prepared',f.dir]),'USAGE',2);
    error(run(['verify-prepared',f.dir,'bad']),'INVALID_HASH');
    error(run(['verify-prepared',f.dir,'0'.repeat(64)]),'VERIFY_PREPARED_FAILED');
    const host=path.join(f.dir,'host.json'),request=path.join(f.dir,'request.json');
    fs.writeFileSync(host,JSON.stringify({version:1,glslangValidator:path.join(f.dir,'none'),spirvCross:path.join(f.dir,'none2')}));
    fs.writeFileSync(request,JSON.stringify({version:1,request:{},effectDescriptor:{},artifactManifest:{},sourceManifest:{},
        pipelineManifest:{version:1,pipelines:[{pipeline:{dynamicStates:2}}]}}));
    error(run(['compile',request,f.source,path.join(f.dir,'output'),host]),'INVALID_REQUEST');
});
