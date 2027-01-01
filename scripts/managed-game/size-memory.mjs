// FC6 host measurement only: sample isolated Chromium's actual process
// working sets and renderer JS heap. These are not GPU allocations or a
// theoretical device peak; no invented zero or estimate.
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
function safeCount(v){return Number.isSafeInteger(v)&&v>=0?v:null;}
async function workingSets(ids){
 if(!ids.length||ids.length>128||ids.some(n=>!Number.isSafeInteger(n)||n<=0))return null;
 if(process.platform==='linux'){
    try{const values=await Promise.all(ids.map(async pid=>{const stat=await readFile('/proc/'+pid+'/status','utf8'),m=/^VmRSS:\s+(\d+)\s+kB$/m.exec(stat);if(!m)throw Error('RSS missing');return Number(m[1])*1024;}));return safeCount(values.reduce((a,b)=>a+b,0));}catch{return null;}
 }
 if(process.platform==='win32'){
    const cmd='@(Get-Process -Id '+ids.join(',')+' -ErrorAction Stop | ForEach-Object {[long]$_.WorkingSet64}) | ConvertTo-Json -Compress';
    const r=spawnSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',cmd],{encoding:'utf8',timeout:5000,maxBuffer:16384,windowsHide:true});
    if(r.status!==0)return null;
    try{const raw=JSON.parse(r.stdout),values=Array.isArray(raw)?raw:[raw];if(values.length!==ids.length||values.some(x=>safeCount(x)===null))return null;return safeCount(values.reduce((a,b)=>a+b,0));}catch{return null;}
 }
 return null;
}
export async function sampleMemory(pipe,sessionId){
 let jsHeap=null,resident=null,processCount=0;
 try{const m=await pipe.command('Performance.getMetrics',{},sessionId,4000);jsHeap=safeCount(Math.round(m.metrics?.find(x=>x.name==='JSHeapUsedSize')?.value));}catch{}
 try{
    const p=await pipe.command('SystemInfo.getProcessInfo',{},undefined,4000);
    const ids=[...new Set((p.processInfo??[]).map(x=>x.id))];processCount=ids.length;resident=await workingSets(ids);
 }catch{}
 return {jsHeap,resident,processCount};
}
export function memoryEvidence(receiptSha256,version,samples){
 const peak=field=>{const values=samples.map(x=>x[field]).filter(x=>x!==null);return values.length?Math.max(...values):null;};
 return {version:1,status:'measured-samples',scope:'isolated-chromium-sampled',receiptSha256,hostPlatform:process.platform,browser:version,sampleCount:samples.length,
    residentPeakSampledBytes:peak('resident'),jsHeapPeakSampledBytes:peak('jsHeap'),gpuAllocationBytes:null,samples,
    residentSemantics:'Sum of sampled Chromium process resident working sets; shared pages may be counted more than once. Not unique physical memory or continuous peak.',
    gpuSemantics:'GPU allocation unavailable from this browser evidence; no zero or process RSS substitution.'};
}
