import {ArchiveProvider,DEFAULT_POLICY} from './ab3-provider.mjs';
import {sha256} from './ab3-metadata.mjs';
const $=id=>document.getElementById(id),pins=await (await fetch('/packages.json',{cache:'no-store'})).json();
for(const n of Object.keys(pins)){const o=document.createElement('option');o.textContent=n;o.value=n;$('package').append(o);}
let provider,controller,identity;
const status=s=>$('status').textContent=s;
function show(v){$('result').textContent=JSON.stringify(v,null,2);}
async function run(fn){try{await fn();}catch(e){status(e.message);}}
$('open').onclick=()=>run(async()=>{provider?.Close();provider=null;identity=$('package').value;provider=await ArchiveProvider.Open(location.origin+'/'+identity+'/',pins[identity],{policy:{...DEFAULT_POLICY,mode:$('mode').value},cacheName:'demo',offline:$('offline').checked});status('Pinned catalog ready');show({catalog:provider.Describe().catalog,traffic:provider.Stats(),cache:await provider.CacheStats()});});
$('load').onclick=()=>run(async()=>{if(!provider)throw Error('Open metadata first');controller?.abort();controller=new AbortController();const signal=controller.signal,rows=[];
    for(const r of provider.Describe().receipt.runtime){const bytes=await provider.LoadRuntime(r.path,{signal,offline:$('offline').checked,onProgress:p=>{$('progress').max=p.total||1;$('progress').value=p.received;status(p.phase+' '+r.path+' '+p.received+'/'+p.total);}});rows.push({path:r.path,bytes:bytes.length,sha256:await sha256(bytes)});}
    status('Verified all runtime objects (no scene activation)');show({rows,traffic:provider.Stats(),cache:await provider.CacheStats()});});
$('cancel').onclick=()=>controller?.abort();
$('clear').onclick=()=>run(async()=>{if(provider){await provider.ClearCache();status('Cache cleared');show(provider.Stats());}});
