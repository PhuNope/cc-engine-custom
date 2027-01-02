// One strict IndexedDB transaction stores active metadata, entire verified
// candidate archives, monotonic sequence and pointer together. A failed put,
// quota or transaction abort never overwrites the last committed generation.
import {check,MAX_GENERATION} from './ab6-contract.mjs';
const req=r=>new Promise((ok,bad)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>bad(r.error);});
const done=tx=>new Promise((ok,bad)=>{tx.oncomplete=ok;tx.onabort=()=>bad(tx.error??Error('AB6 journal transaction aborted'));tx.onerror=()=>bad(tx.error??Error('AB6 journal error'));});
export class GenerationJournal{
 #db;
 constructor(db){this.#db=db;}
 static async Open(name='default'){
  check(/^[a-z0-9-]{1,64}$/.test(name)&&globalThis.indexedDB,'durable AB6 IndexedDB unavailable');
  const r=indexedDB.open('cocos-ab6-'+name,1);r.onupgradeneeded=()=>r.result.createObjectStore('generation');
  const db=await new Promise((ok,bad)=>{let settled=false;const timer=setTimeout(()=>{settled=true;bad(Error('AB6 journal open timeout'));},5000);r.onblocked=()=>{clearTimeout(timer);settled=true;bad(Error('AB6 journal blocked'));};r.onerror=()=>{clearTimeout(timer);settled=true;bad(r.error);};r.onsuccess=()=>{clearTimeout(timer);if(settled)r.result.close();else ok(r.result);};});
  db.onversionchange=()=>db.close();return new GenerationJournal(db);
 }
 async Load(key){const tx=this.#db.transaction('generation','readonly'),finished=done(tx);finished.catch(()=>{});const row=await req(tx.objectStore('generation').get(key));await finished;return row??null;}
 async Commit(key,oldPin,record,signal){
  check(!signal?.aborted,'cancelled');check(Array.isArray(record.archives)&&record.archives.length<=128&&record.archives.reduce((n,x)=>n+x[1].byteLength,0)<=MAX_GENERATION,'journal generation size');
  const tx=this.#db.transaction('generation','readwrite'),finished=done(tx);finished.catch(()=>{});
  const stop=()=>{try{tx.abort()}catch{}};signal?.addEventListener('abort',stop,{once:true});
  try{
   const store=tx.objectStore('generation'),prior=await req(store.get(key));
   if((prior?.pin??record.basePin)!==oldPin||record.sequence<=(prior?.sequence??0)||record.generation<=(prior?.generation??0)){tx.abort();await finished.catch(()=>{});throw Error('AB6 stale/replayed generation journal CAS');}
   if(signal?.aborted){tx.abort();await finished.catch(()=>{});throw Error('AB6 cancelled');}
   store.put(record,key);await finished; // durable commit linearization
  }catch(e){try{tx.abort()}catch{}await finished.catch(()=>{});throw e;}
  finally{signal?.removeEventListener('abort',stop);}
 }
 Close(){this.#db.close();}
}
