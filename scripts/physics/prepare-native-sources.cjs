'use strict';
// Offline extraction from explicitly acquired Git objects. Never build from
// the working tree or download a dependency from this command.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {spawnSync}=require('node:child_process');
const assert=require('node:assert/strict');
const lock=require('../../native-extension/physics/upstream-lock.json');
const LIMIT=64*1024*1024;
function command(exe,args,options={}){
    const run=spawnSync(exe,args,{maxBuffer:LIMIT,timeout:60000,...options});
    if(run.error||run.status!==0)throw Error(exe+' failed: '+(run.error||String(run.stderr||'')));
    return run.stdout;
}
function git(dir,...args){return command('git',['--no-replace-objects','-C',dir,...args]);}
function sha256(bytes){return crypto.createHash('sha256').update(bytes).digest('hex');}
function blobId(bytes){return crypto.createHash('sha1').update('blob '+bytes.length+'\0').update(bytes).digest('hex');}
function prepare(entry,checkout,destination){
    const dir=path.resolve(checkout);
    assert.equal(git(dir,'rev-parse','HEAD').toString().trim(),entry.commit,'Wrong upstream revision');
    assert.equal(git(dir,'rev-parse',entry.commit+'^{tree}').toString().trim(),entry.tree,'Wrong upstream tree');
    for(const notice of entry.licenses){
        const bytes=git(dir,'cat-file','blob',entry.commit+':'+notice.path);
        assert.equal(blobId(bytes),notice.blob,'Changed license source '+notice.path);
    }
    const listing=git(dir,'ls-tree','-r','-z',entry.commit,'--',...entry.paths).toString('utf8');
    const files=new Map();
    for(const item of listing.split('\0').filter(Boolean)){
        const match=/^(100644|100755) blob ([a-f0-9]{40})\t([A-Za-z0-9_./-]+)$/.exec(item);
        assert.ok(match,'Unexpected upstream path or Git object mode');
        const name=match[3];
        assert.ok(!name.split('/').some(p=>p==='.'||p==='..'||!p)&&!files.has(name),'Unsafe source path');
        files.set(name,match[2]);
    }
    assert.ok(files.size>0&&files.size<2000,'Unexpected core source inventory');
    // Materialize directly from pinned blobs rather than git archive's
    // working-tree conversions. A bounded batch avoids per-file processes.
    const hashes=[...new Set(files.values())];
    const batch=gitBatch(dir,hashes);
    fs.mkdirSync(destination);
    const inventory=[];
    for(const [name,id] of files){
        const bytes=batch.get(id);
        const file=path.join(destination,...name.split('/'));
        fs.mkdirSync(path.dirname(file),{recursive:true});
        fs.writeFileSync(file,bytes,{flag:'wx'});
        inventory.push({path:name,bytes:bytes.length,sha256:sha256(bytes)});
    }
    inventory.sort((a,b)=>a.path<b.path?-1:a.path>b.path?1:0);
    return {id:entry.id,commit:entry.commit,tree:entry.tree,files:inventory,sourceInventorySha256:sha256(Buffer.from(JSON.stringify(inventory)))};
}
function gitBatch(dir,hashes){
    const data=command('git',['--no-replace-objects','-C',dir,'cat-file','--batch'],{input:hashes.join('\n')+'\n'});
    const result=new Map();let cursor=0;
    for(const hash of hashes){
        const end=data.indexOf(10,cursor);
        assert.ok(end>=cursor,'Truncated blob header');
        const header=data.subarray(cursor,end).toString('ascii');
        const match=/^([a-f0-9]{40}) blob ([0-9]+)$/.exec(header);
        assert.ok(match&&match[1]===hash,'Unexpected blob header');
        const size=Number(match[2]),start=end+1;
        assert.ok(Number.isSafeInteger(size)&&size>=0&&size<=LIMIT&&start+size<data.length&&data[start+size]===10,'Invalid blob length');
        const bytes=data.subarray(start,start+size);
        assert.equal(blobId(bytes),hash,'Upstream blob integrity mismatch');
        result.set(hash,bytes);cursor=start+size+1;
    }
    assert.equal(cursor,data.length,'Trailing Git batch content');
    return result;
}
function main(){
    const args=process.argv.slice(2);
    assert.equal(args.length,3,'Usage: prepare-native-sources <box2d-checkout> <box3d-checkout> <new-output-dir>');
    const output=path.resolve(args[2]);
    assert.ok(!fs.existsSync(output),'Output must not exist');
    fs.mkdirSync(output);
    try{
        const reports=lock.solvers.map((entry,index)=>prepare(entry,args[index],path.join(output,entry.id)));
        const report={version:1,status:'physics-core-source-prepared',solvers:reports};
        fs.writeFileSync(path.join(output,'source-receipt.json'),JSON.stringify(report,null,2)+'\n',{flag:'wx'});
        require('./verify-native-sources.cjs').verifyPreparedSources(output);
        console.log(JSON.stringify({status:report.status,solvers:reports.map(({id,commit,sourceInventorySha256,files})=>({id,commit,sourceInventorySha256,fileCount:files.length}))}));
    }catch(error){fs.rmSync(output,{recursive:true,force:true});throw error;}
}
if(require.main===module){try{main();}catch(error){console.error(error.message);process.exitCode=1;}}
module.exports={prepare,gitBatch};
