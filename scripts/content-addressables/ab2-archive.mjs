// CCDATA v1 physical writer/readback. Host-only; no browser/provider admission.
import {createHash} from 'node:crypto';
import {open,lstat,unlink} from 'node:fs/promises';
import {LIMITS,parseHeader,validateIndex,validateCatalog} from './ab0-contract.mjs';
export const hash=b=>createHash('sha256').update(b).digest('hex');
export const canonical=o=>Buffer.from(JSON.stringify(o,(_k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v));
export const check=(v,m)=>{if(!v)throw Error('AB2 '+m)};
export const cancel=signal=>{check(!signal?.aborted,'cancelled')};
const align=n=>Math.ceil(n/16)*16;
const CHUNK=64*1024;
const sort=(a,b)=>a.id<b.id?-1:a.id>b.id?1:0;
const sorted=xs=>[...new Set(xs)].sort();
const zero=Buffer.alloc(16);
const same=(a,b)=>canonical(a).equals(canonical(b));

export function layout(route,objects,catalog=null){
    check(objects.length>0&&objects.length<=LIMITS.objects,'object count');
    const rows=objects.map(o=>{
        check(Buffer.isBuffer(o.bytes)&&o.bytes.length<=LIMITS.entry&&o.id===hash(o.bytes),'object bytes/digest');
        return {id:o.id,kind:o.kind,codec:'none',offset:0,encodedLength:o.bytes.length,decodedLength:o.bytes.length,encodedSha256:o.id,decodedSha256:o.id,owners:sorted(o.owners)};
    }).sort(sort);
    const ix={version:1,archiveId:route.id,bundleIds:route.bundleIds,objects:rows,catalog};
    // Index length depends on decimal offsets; monotonic fixed point from zero.
    let raw=canonical(ix),end=0;
    for(let i=0;i<32;i++){
        check(raw.length<=LIMITS.index,'index budget');
        let next=align(64+raw.length);
        for(const r of rows){r.offset=align(next);next=r.offset+r.encodedLength;}
        end=next;
        const nextRaw=canonical(ix);
        if(nextRaw.equals(raw)){
            check(end<=LIMITS.file,'archive budget');
            const header=Buffer.alloc(64);header.write('CCDATA01');header.writeUInt16LE(1,8);header.writeUInt32LE(rows.length,12);
            for(const [at,n] of [[16,64],[24,raw.length],[32,align(64+raw.length)],[40,end]])header.writeBigUInt64LE(BigInt(n),at);
            validateIndex(raw,parseHeader(header,end));
            return {header,raw,index:ix,bytes:end};
        }
        raw=nextRaw;
    }
    throw Error('AB2 index layout did not converge');
}

async function writeExact(fd,b,pos,signal,hasher){
    for(let start=0;start<b.length;){
        cancel(signal);const {bytesWritten:n}=await fd.write(b,start,Math.min(CHUNK,b.length-start),pos+start);
        check(n>0,'short write');hasher.update(b.subarray(start,start+n));start+=n;
    }
}
async function readExact(fd,n,pos){
    const b=Buffer.alloc(n);let off=0;
    while(off<n){const r=await fd.read(b,off,n-off,pos+off);check(r.bytesRead>0,'truncated archive');off+=r.bytesRead;}
    return b;
}
export async function writeArchive(path,route,objects,catalog=null,{signal}={}){
    cancel(signal);
    const l=layout(route,objects,catalog),byId=new Map(objects.map(o=>[o.id,o]));
    const fd=await open(path,'wx');let successful=false;
    try{
        const all=createHash('sha256');let at=0;
        const emit=async b=>{await writeExact(fd,b,at,signal,all);at+=b.length};
        await emit(l.header);await emit(l.raw);
        for(const o of l.index.objects){
            check(o.offset-at>=0&&o.offset-at<16,'padding length');await emit(zero.subarray(0,o.offset-at));await emit(byId.get(o.id).bytes);
        }
        cancel(signal);check(at===l.bytes,'written size');await fd.sync();
        const pin={id:route.id,bytes:at,sha256:all.digest('hex'),indexSha256:hash(l.raw)};
        successful=true;return pin;
    }finally{await fd.close();if(!successful)await unlink(path).catch(()=>{});}
}

// Verify every byte using bounded reads. A caller may request exactly one
// object, which is returned only after full-file and object verification.
export async function verifyArchive(path,route,pin,catalog,{signal,objectId}={}){
    cancel(signal);const st=await lstat(path);
    check(st.isFile()&&!st.isSymbolicLink()&&st.size===pin.bytes&&st.size<=LIMITS.file,'archive file/size');
    const fd=await open(path,'r');
    try{
        const before=await fd.stat();check(before.isFile()&&before.size===pin.bytes,'archive changed');
        const full=createHash('sha256');let at=0;
        const take=async n=>{cancel(signal);const b=await readExact(fd,n,at);full.update(b);at+=n;return b};
        const h=parseHeader(await take(64),before.size),raw=await take(h.indexLength);
        check(hash(raw)===pin.indexSha256,'index hash');const ix=validateIndex(raw,h);
        check(ix.archiveId===pin.id&&route.id===pin.id&&same(ix.bundleIds,route.bundleIds),'archive membership');
        const expected=catalog.packingMode==='pack-all'?catalog:null;
        check(same(ix.catalog,expected),'embedded catalog mismatch');
        let selected=null;
        for(const o of ix.objects){
            check((await take(o.offset-at)).every(n=>n===0),'nonzero padding');
            const digest=createHash('sha256');const pieces=objectId===o.id?[]:null;
            for(let remaining=o.encodedLength;remaining>0;){const b=await take(Math.min(CHUNK,remaining));digest.update(b);if(pieces)pieces.push(b);remaining-=b.length;}
            check(digest.digest('hex')===o.id,'payload hash');
            if(pieces)selected=Buffer.concat(pieces,o.encodedLength);
        }
        check(at===h.fileLength&&full.digest('hex')===pin.sha256&&(await fd.stat()).size===before.size,'archive whole hash/size');
        check(objectId===undefined||selected!==null,'object missing');
        return {index:ix,object:selected};
    }finally{await fd.close();}
}
