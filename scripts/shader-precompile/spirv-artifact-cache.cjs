'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {createHash,randomBytes}=require('node:crypto');
const MAX_SPIRV=8*1024*1024,MAX_HEADER=4096;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function sha(value) {
    if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw Error('Invalid compiled artifact SHA-256');
    return value;
}
function validateSpirv(bytes) {
    if(!Buffer.isBuffer(bytes)||bytes.length<20||bytes.length>MAX_SPIRV||bytes.length%4||
        bytes.readUInt32LE(0)!==0x07230203)throw Error('Invalid compiled SPIR-V bytes');
}
function readExact(fd,length) {
    const buffer=Buffer.alloc(length);
    let offset=0;
    while(offset<length) {
        const n=fs.readSync(fd,buffer,offset,length-offset,null);
        if(!n)throw Error('Truncated compiled artifact');
        offset+=n;
    }
    return buffer;
}
// One immutable, bounded envelope per stage input key. Store must be in a
// trusted host-owned directory. Hashes detect corruption, not authenticity.
function createSpirvArtifactCache(directory) {
    if(typeof directory!=='string'||!path.isAbsolute(directory))throw Error('Expected absolute shader cache directory');
    fs.mkdirSync(directory,{recursive:true,mode:0o700});
    const root=fs.realpathSync(directory);
    if(!fs.statSync(root).isDirectory())throw Error('Invalid shader cache directory');
    const filename=id=>path.join(root,sha(id)+'.spv-cache');
    function read(inputKey,expectedIdentity) {
        sha(inputKey);
        if(expectedIdentity!==undefined)sha(expectedIdentity);
        let fd;
        try {
            // Do not follow a cache-entry symlink. O_NOFOLLOW is not
            // available on every host; the directory itself is trusted.
            const file=filename(inputKey);
            const stat=fs.lstatSync(file);
            if(!stat.isFile()||stat.isSymbolicLink())throw Error('Invalid compiled artifact file');
            fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW??0));
        } catch(error) {
            if(error.code==='ENOENT')return null;
            throw error;
        }
        try {
            const stat=fs.fstatSync(fd);
            if(!stat.isFile()||stat.size<25||stat.size>4+MAX_HEADER+MAX_SPIRV)
                throw Error('Invalid compiled artifact file size');
            const headerLength=readExact(fd,4).readUInt32LE();
            if(!headerLength||headerLength>MAX_HEADER||headerLength>stat.size-24)
                throw Error('Invalid compiled artifact header size');
            let raw;
            try {raw=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(readExact(fd,headerLength)));}
            catch {throw Error('Invalid compiled artifact header');}
            if(!raw||typeof raw!=='object'||Array.isArray(raw)||
                Object.keys(raw).sort().join(',')!=='artifactSha256,bytes,compileIdentity,inputKey,version'||
                raw.version!==1||raw.inputKey!==inputKey)throw Error('Invalid compiled artifact record');
            const compileIdentity=sha(raw.compileIdentity),artifactSha256=sha(raw.artifactSha256);
            if(expectedIdentity!==undefined&&compileIdentity!==expectedIdentity)
                throw Error('Compiled artifact identity mismatch');
            if(!Number.isSafeInteger(raw.bytes)||raw.bytes<20||raw.bytes>MAX_SPIRV||raw.bytes%4||
                stat.size!==4+headerLength+raw.bytes)throw Error('Invalid compiled artifact byte count');
            const bytes=readExact(fd,raw.bytes);
            if(fs.readSync(fd,Buffer.alloc(1),0,1,null)!==0)throw Error('Compiled artifact has trailing bytes');
            validateSpirv(bytes);
            if(hash(bytes)!==artifactSha256)throw Error('Compiled artifact SHA-256 mismatch');
            return {record:{version:1,inputKey,compileIdentity,artifactSha256,bytes:raw.bytes},bytes};
        } finally {fs.closeSync(fd);}
    }
    function publish(inputKey,compileIdentity,bytes) {
        sha(inputKey);sha(compileIdentity);validateSpirv(bytes);
        const snapshot=Buffer.from(bytes);
        const record={version:1,inputKey,compileIdentity,artifactSha256:hash(snapshot),bytes:snapshot.length};
        const header=Buffer.from(JSON.stringify(record),'utf8'),length=Buffer.alloc(4);
        length.writeUInt32LE(header.length);
        const final=filename(inputKey);
        const temp=path.join(root,'.'+inputKey+'.'+randomBytes(12).toString('hex')+'.tmp');
        let created=false;
        try {
            const fd=fs.openSync(temp,'wx',0o600);created=true;
            try {
                fs.writeFileSync(fd,Buffer.concat([length,header,snapshot]));
                fs.fsyncSync(fd);
            } finally {fs.closeSync(fd);}
            // Same-directory hard link is atomic and never replaces another
            // writer's committed artifact. No non-atomic fallback.
            try {fs.linkSync(temp,final);}
            catch(error){if(error.code!=='EEXIST')throw error;}
            const existing=read(inputKey,compileIdentity);
            if(!existing||existing.record.artifactSha256!==record.artifactSha256||
                !existing.bytes.equals(snapshot))throw Error('Conflicting compiled artifact for input key');
            return existing.record;
        } finally {if(created)fs.unlinkSync(temp);}
    }
    return Object.freeze({read,publish});
}
module.exports={createSpirvArtifactCache,validateSpirv};
