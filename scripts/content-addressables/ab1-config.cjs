'use strict';
// AB1 saved metadata schema, also used by legacy FC1 discovery. No execution.
const guard=(ok,m)=>{if(!ok)throw Error('AB1 '+m)};
const slug=x=>typeof x==='string'&&x===x.trimEnd()&&/^[a-z][a-z0-9-]{0,39}$/.test(x)&&!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(x);
const uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const sha=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const kind=x=>typeof x==='string'&&x===x.trimEnd()&&/^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/.test(x);
const address=x=>typeof x==='string'&&Buffer.byteLength(x)>0&&Buffer.byteLength(x)<=256&&!/[\x00-\x1f\x7f\\]/.test(x)&&!/[\ud800-\udfff]/u.test(x)&&x.split('/').every(p=>p&&p!=='.'&&p!=='..');
const generated=x=>typeof x==='string'&&x===x.trimEnd()&&/^ab-shared-[a-f0-9]{12}$/.test(x);
const shape=(o,keys)=>guard(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).sort().join(',')===keys.split(',').sort().join(','),'invalid shape');
const list=(xs,cap,validate,key=x=>x)=>{guard(Array.isArray(xs)&&xs.length<=cap,'list quota');const seen=new Set();for(const x of xs){guard(validate(x)&&!seen.has(key(x)),'invalid/duplicate list member');seen.add(key(x));}return xs;};
const defaults=()=>({version:1,entries:[],collectors:[],profiles:[{id:'default',packageId:'main',generation:1,mode:'release',packingMode:'per-bundle',packAllName:'game',selectedBundles:[],archiveGroups:[],policies:[]}],selected:'default'});
function validateConfig(c,names){
 shape(c,'version,entries,collectors,profiles,selected');guard(c.version===1,'config version');
 const known=x=>slug(x)&&names.has(x);
 list(c.entries,8192,e=>{shape(e,'uuid,kind,address,labels');return uuid(e.uuid)&&kind(e.kind)&&(e.address===null||address(e.address))&&!!list(e.labels,128,slug);},e=>e.uuid);
 list(c.entries.filter(e=>e.address!==null),8192,()=>true,e=>e.address);
 list(c.collectors,64,r=>{shape(r,'bundleId,kinds,addressRule,labels');return known(r.bundleId)&&['relative-path','uuid','none'].includes(r.addressRule)&&!!list(r.kinds,128,kind)&&!!list(r.labels,128,slug);},r=>r.bundleId);
 list(c.profiles,16,p=>{
  shape(p,'id,packageId,generation,mode,packingMode,packAllName,selectedBundles,archiveGroups,policies'+(Object.hasOwn(p,'web')?',web':'')+(Object.hasOwn(p,'engineFeatures')?',engineFeatures':''));
  if(Object.hasOwn(p,'engineFeatures')){const e=p.engineFeatures,units=['animation','audio','graphics','skeletal-animation','sorting-2d','tween','video','webview'];shape(e,'version,baseline,overrides,bundles');guard(e.version===1&&['full-engine','project-clipped','bundle-lazy'].includes(e.baseline),'BF6 baseline');const overrides=xs=>list(xs,units.length,x=>{shape(x,'feature,mode');return units.includes(x.feature)&&['auto','include','strip','force-boot'].includes(x.mode)},x=>x.feature);overrides(e.overrides);list(e.bundles,65,b=>{shape(b,'bundleId,overrides');return known(b.bundleId)&&!!overrides(b.overrides)},b=>b.bundleId);}
  if(Object.hasOwn(p,'web')){shape(p.web,'persistData,maxInstalledBytes,maxArchiveBytes,maxBootArchiveBytes');guard(typeof p.web.persistData==='boolean'&&['maxInstalledBytes','maxArchiveBytes','maxBootArchiveBytes'].every(k=>p.web[k]===null||Number.isSafeInteger(p.web[k])&&p.web[k]>=0&&p.web[k]<=1024*1024*1024),'AB7 Web settings');}
  guard(slug(p.id)&&slug(p.packageId)&&Number.isSafeInteger(p.generation)&&p.generation>0&&['debug','release'].includes(p.mode)&&['per-bundle','pack-all','custom'].includes(p.packingMode)&&slug(p.packAllName),'profile identity');
  list(p.selectedBundles,65,known);list(p.policies,65,x=>{shape(x,'bundleId,scope,channel,activation');return known(x.bundleId)&&['local','remote'].includes(x.scope)&&slug(x.channel)&&['boot','on-demand'].includes(x.activation);},x=>x.bundleId);
  const membership=new Set();
  list(p.archiveGroups,128,g=>{shape(g,'id,bundleIds');guard(slug(g.id)&&list(g.bundleIds,128,x=>known(x)||generated(x)).length>0,'custom archive group');for(const b of g.bundleIds){guard(!membership.has(b),'bundle assigned twice');membership.add(b)}return true},g=>g.id);
  guard(p.packingMode==='custom'||p.archiveGroups.length===0,'hidden custom assignments');return true;
 },p=>p.id);
 guard(c.profiles.length>0&&c.profiles.some(p=>p.id===c.selected),'selected profile missing');return c;
}
module.exports={guard,shape,list,slug,uuid,sha,kind,address,generated,defaults,validateConfig};
