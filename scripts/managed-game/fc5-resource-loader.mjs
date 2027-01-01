// Trusted player-side raw resource patch admission. No eval, imports of
// downloaded modules, native constructors, scene activation or auto fetch.
import {ABI,NAME,SHA,MAX_FILE,MAX_TOTAL,check,fail,shape,same,digest,decoder,validateInstalled,validatePatch,dataOnly,objectPath,signaturePayload} from './fc5-contract.mjs';
function endpoint(input,origin){
 const u=new URL(input,origin);
 check(u.pathname.endsWith('/')&&!u.search&&!u.hash&&!u.username&&!u.password&&(u.protocol==='https:'||u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname)),'endpoint must be HTTPS or loopback HTTP');return u;
}
async function fetchBytes(base,path,cap,exact){
 const r=await fetch(new URL(path,base),{credentials:'omit',redirect:'error',cache:'no-store'});
 check(r.ok&&r.body,'missing artifact '+path);
 const reader=r.body.getReader(),parts=[];let length=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;length+=value.byteLength;check(length<=cap,'artifact budget '+path);parts.push(value);}}
 catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
 check(exact===undefined||length===exact,'artifact length mismatch '+path);
 const b=new Uint8Array(length);let n=0;for(const p of parts){b.set(p,n);n+=p.length;}return b;
}
function base64(s,max){check(typeof s==='string'&&s.length<=max*2&&/^[A-Za-z0-9+/]+={0,2}$/.test(s),'invalid trust base64');const b=Uint8Array.from(atob(s),x=>x.charCodeAt(0));check(b.length<=max&&btoa(String.fromCharCode(...b))===s,'invalid canonical trust base64');return b;}
async function authenticate(bytes,e,policy){
 shape(e,['version','algorithm','publisher','channel','sequence','keyId','manifestSha256','manifestBytes','signature']);
 shape(policy,['version','publisher','channel','minimumSequence','keys']);
 check(e.version===1&&e.algorithm==='Ed25519'&&policy.version===1&&NAME.test(e.publisher)&&NAME.test(e.channel)&&e.publisher===policy.publisher&&e.channel===policy.channel&&Number.isSafeInteger(e.sequence)&&e.sequence>=1&&Number.isSafeInteger(policy.minimumSequence)&&policy.minimumSequence>=1&&e.sequence>=policy.minimumSequence&&SHA.test(e.keyId)&&SHA.test(e.manifestSha256)&&e.manifestBytes===bytes.length&&Array.isArray(policy.keys)&&policy.keys.length>0&&policy.keys.length<=32,'publisher/channel/sequence rejected');
 const pins=new Map();for(const pin of policy.keys){shape(pin,['keyId','spki']);const der=base64(pin.spki,1024);check(SHA.test(pin.keyId)&&!pins.has(pin.keyId)&&await digest(der)===pin.keyId,'bad key pin');pins.set(pin.keyId,der);}
 const key=pins.get(e.keyId);check(key,'untrusted publisher key');check(await digest(bytes)===e.manifestSha256,'signed manifest SHA mismatch');
 const sig=base64(e.signature,64);check(sig.length===64,'invalid Ed25519 signature');
 const publicKey=await crypto.subtle.importKey('spki',key,{name:'Ed25519'},false,['verify']);
 check(await crypto.subtle.verify('Ed25519',publicKey,sig,signaturePayload(e)),'signature verification failed');
}
// Browser journal serializes same-origin admissions across tabs. On crash
// after floor write but before in-memory mount, fail closed on that generation.
// This is a generation floor, not a durable remote byte cache.
export function browserJournal(){
 return {commit:async(key,value)=>{check(typeof navigator!=='undefined'&&navigator.locks&&typeof localStorage!=='undefined','durable generation journal unavailable');return navigator.locks.request('cocos-fc5:'+key,()=>{
  const stored=localStorage.getItem('cocos-fc5:'+key),prior=stored?JSON.parse(stored):null;
  if(prior)check(Number.isSafeInteger(prior.sequence)&&prior.sequence>=1&&prior.publisher===value.publisher&&prior.channel===value.channel&&value.sequence>prior.sequence,'persistent generation replay/downgrade');
  localStorage.setItem('cocos-fc5:'+key,JSON.stringify(value));
 })}};
}
export async function openInstalledSession({base,expectedSha256,journal,origin=globalThis.location?.href}){
 check(SHA.test(expectedSha256)&&journal&&typeof journal.commit==='function','trusted installed identity and journal required');
 const root=endpoint(base,origin),raw=await fetchBytes(root,'fc5-installed.json',4*1024*1024);
 check(await digest(raw)===expectedSha256,'installed manifest SHA mismatch');
 const installed=JSON.parse(decoder.decode(raw)),index=validateInstalled(installed);check(installed.enabled,'NEW_APP_REQUIRED: remote-content adapter absent');
 for(const f of [installed.engine,...installed.loaders]){const bytes=await fetchBytes(root,f.path,f.bytes,f.bytes);check(await digest(bytes)===f.sha256,'installed runtime artifact mismatch '+f.path);}
 const initial=new Map(index.ids),baseObject=new Map(installed.resources.map(r=>[r.sha256,r]));
 let active=null,busy=false,sessionObjects=new Map(),sessionAssets=new Map(initial);
 async function readBase(sha){const row=baseObject.get(sha);check(row,'unavailable base object');const b=await fetchBytes(root,objectPath(sha),row.bytes,row.bytes);check(await digest(b)===sha,'base resource SHA mismatch');return b;}
 const api={
  installed:()=>JSON.parse(JSON.stringify(installed)),active:()=>active,
  read:async id=>{const row=sessionAssets.get(id);check(row,'unknown resource UUID '+id);const b=sessionObjects.get(row.sha256)??await readBase(row.sha256);return b.slice();},
  install:async(patchUrl,policy)=>{
   check(!busy,'admission already in progress');busy=true;
   try{
    const endpointUrl=endpoint(patchUrl,origin),trust=JSON.parse(JSON.stringify(policy));
    const raw=await fetchBytes(endpointUrl,'manifest.json',4*1024*1024),envelope=JSON.parse(decoder.decode(await fetchBytes(endpointUrl,'signature.json',4096)));
    await authenticate(raw,envelope,trust);
    const m=JSON.parse(decoder.decode(raw));check(m.abi===ABI&&m.publisher===envelope.publisher&&m.channel===envelope.channel&&m.sequence===envelope.sequence,'signed patch identity mismatch');
    if(active)check(active.publisher===m.publisher&&active.channel===m.channel&&m.sequence>active.sequence,'generation replay/downgrade/channel change');
    const validated=validatePatch(installed,expectedSha256,m),nextAssets=new Map(sessionAssets),nextObjects=new Map(sessionObjects);
    for(const row of validated.assets.values()){const old=nextAssets.get(row.uuid);check(!old||same(old,row),'immutable UUID conflict '+row.uuid);nextAssets.set(row.uuid,row);}
    check(nextAssets.size<=8192,'session alias quota');
    let memory=[...nextObjects.values()].reduce((n,b)=>n+b.length,0);
    for(const o of validated.objects){
      let bytes=nextObjects.get(o.sha256);
      if(!bytes){bytes=o.path===null?await readBase(o.sha256):await fetchBytes(endpointUrl,o.path,o.bytes,o.bytes);
        check(await digest(bytes)===o.sha256,'patch object SHA mismatch');memory+=bytes.length;check(memory<=MAX_TOTAL,'session byte quota');nextObjects.set(o.sha256,bytes);}
      check(bytes.length===o.bytes,'object size differs');
      for(const row of validated.assets.values())if(row.sha256===o.sha256)check(dataOnly(row.source,bytes),'forbidden native/executable payload');
    }
    // Persist generation only after signatures, compatibility and all bytes
    // validate. No mutation of the live maps on any earlier rejection.
    const generation=Object.freeze({bundleId:m.bundleId,publisher:m.publisher,channel:m.channel,sequence:m.sequence,manifestSha256:envelope.manifestSha256,roots:Object.freeze([...m.roots])});
    // Bind the publisher/channel to durable base identity, not the CDN URL.
    // Use one journal per base and publisher so channels cannot be swapped.
    await journal.commit(expectedSha256+':'+m.publisher,{publisher:m.publisher,channel:m.channel,sequence:m.sequence,manifestSha256:envelope.manifestSha256});
    sessionAssets=nextAssets;sessionObjects=nextObjects;active=generation;return active;
   }finally{busy=false;}
  }
 };
 return Object.freeze(api);
}
