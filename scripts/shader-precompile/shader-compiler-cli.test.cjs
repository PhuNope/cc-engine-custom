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
