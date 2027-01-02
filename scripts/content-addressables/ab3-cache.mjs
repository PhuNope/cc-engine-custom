import {check} from './ab3-metadata.mjs';
const MAX_ITEMS=256;
const validKey=k=>typeof k==='string'&&/^[a-z0-9:-]{1,212}$/.test(k);
const cost=b=>b.byteLength;
export class MemoryArchiveCache {
    #rows=new Map();#bytes=0;#limit;
    constructor(limit){check(Number.isSafeInteger(limit)&&limit>=0&&limit<=256*1024*1024,'memory quota');this.#limit=limit;}
    Get(key){const x=this.#rows.get(key);if(!x)return undefined;this.#rows.delete(key);this.#rows.set(key,x);return x;}
    Put(key,value){check(validKey(key)&&value.bytes instanceof Uint8Array,'cache record');this.Delete(key);const size=cost(value.bytes);if(size>this.#limit||this.#limit===0)return false;
        while(this.#bytes+size>this.#limit||this.#rows.size>=MAX_ITEMS)this.Delete(this.#rows.keys().next().value);
        this.#rows.set(key,value);this.#bytes+=size;return true;}
    Delete(key){const x=this.#rows.get(key);if(x){this.#bytes-=cost(x.bytes);this.#rows.delete(key);}}
    Clear(){this.#rows.clear();this.#bytes=0;}
    Stats(){return {entries:this.#rows.size,bytes:this.#bytes,quota:this.#limit};}
}
function request(r){return new Promise((ok,bad)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error);});}
function done(tx){return new Promise((ok,bad)=>{tx.oncomplete=ok;tx.onabort=()=>bad(tx.error??Error('AB3 cache transaction aborted'));tx.onerror=()=>bad(tx.error);});}
export class IndexedDbArchiveCache {
    #db;#limit;#now=0;
    constructor(db,limit){this.#db=db;this.#limit=limit;}
    static async Open(name,limit){
        check(typeof name==='string'&&/^[a-z0-9-]{1,64}$/.test(name)&&Number.isSafeInteger(limit)&&limit>=0&&limit<=256*1024*1024,'persistent cache options');
        const open=indexedDB.open('cocos-ab3-'+name,1);
        open.onupgradeneeded=()=>{open.result.createObjectStore('bytes',{keyPath:'key'});open.result.createObjectStore('meta',{keyPath:'key'});};
        const db=await new Promise((ok,bad)=>{let settled=false;const timer=setTimeout(()=>{settled=true;bad(Error('AB3 indexedDB open timeout'));},5000);open.onblocked=()=>{clearTimeout(timer);settled=true;bad(Error('AB3 indexedDB blocked'));};open.onerror=()=>{clearTimeout(timer);settled=true;bad(open.error);};open.onsuccess=()=>{clearTimeout(timer);if(settled)open.result.close();else{settled=true;ok(open.result);}};});db.onversionchange=()=>db.close();return new IndexedDbArchiveCache(db,limit);
    }
    async Get(key,expectedLength,maxLength=256*1024*1024){
        check(validKey(key)&&Number.isSafeInteger(maxLength)&&maxLength>=0&&maxLength<=256*1024*1024&&(expectedLength===undefined||Number.isSafeInteger(expectedLength)&&expectedLength>=0&&expectedLength<=maxLength),'persistent key/length');
        const tx=this.#db.transaction(['bytes','meta'],'readwrite'),finished=done(tx);finished.catch(()=>{});
        const meta=tx.objectStore('meta'),bytes=tx.objectStore('bytes');
        const m=await request(meta.get(key));let b;
        if(m&&Number.isSafeInteger(m.size)&&m.size>=0&&(expectedLength===undefined||m.size===expectedLength)&&m.size<=maxLength&&m.size<=this.#limit){const x=await request(bytes.get(key));
            if(x?.data instanceof ArrayBuffer&&x.data.byteLength===m.size){b=new Uint8Array(x.data);meta.put({key,size:m.size,used:(this.#now=Math.max(Date.now(),this.#now+1))});}
        }
        if(!b&&m){meta.delete(key);bytes.delete(key);}
        await finished;return b;
    }
    async Put(key,b){
        check(validKey(key)&&b instanceof Uint8Array,'persistent record');if(b.byteLength>this.#limit||this.#limit===0)return false;
        const tx=this.#db.transaction(['bytes','meta'],'readwrite'),finished=done(tx);finished.catch(()=>{});
        const meta=tx.objectStore('meta'),bytes=tx.objectStore('bytes'),rows=await request(meta.getAll(undefined,MAX_ITEMS+1));
        if(rows.length>MAX_ITEMS){meta.clear();bytes.clear();rows.length=0;}
        let used=0,kept=[];
        for(const m of rows){if(!validKey(m.key)||!Number.isSafeInteger(m.size)||m.size<0||m.size>this.#limit||!Number.isFinite(m.used)||m.key===key){meta.delete(m.key);bytes.delete(m.key);}else{used+=m.size;kept.push(m);}}
        kept.sort((a,b)=>a.used-b.used||a.key.localeCompare(b.key));
        while(used+b.byteLength>this.#limit||kept.length>=MAX_ITEMS){const m=kept.shift();used-=m.size;meta.delete(m.key);bytes.delete(m.key);}
        bytes.put({key,data:b.slice().buffer});meta.put({key,size:b.byteLength,used:(this.#now=Math.max(Date.now(),this.#now+1))});
        await finished;return true;
    }
    async Delete(key){const tx=this.#db.transaction(['bytes','meta'],'readwrite'),finished=done(tx);tx.objectStore('bytes').delete(key);tx.objectStore('meta').delete(key);await finished;}
    async Clear(){const tx=this.#db.transaction(['bytes','meta'],'readwrite'),finished=done(tx);tx.objectStore('bytes').clear();tx.objectStore('meta').clear();await finished;}
    async Stats(){const tx=this.#db.transaction('meta'),finished=done(tx),rows=await request(tx.objectStore('meta').getAll());await finished;return {entries:rows.length,bytes:rows.reduce((n,x)=>n+x.size,0),quota:this.#limit};}
    Close(){this.#db.close();}
}
