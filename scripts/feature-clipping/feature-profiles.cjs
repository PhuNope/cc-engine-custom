'use strict';
// FC2 Engine owns all catalog dependency/capability and candidate metadata.
// This is an advisory configuration receipt, not compiler flags or authority.
const fs=require('node:fs'),path=require('node:path');
const {createHash}=require('node:crypto');
const catalog=require('./feature-catalog.json');
const {planFeatures,mandatoryFeatures}=require('./feature-plan.cjs');
const sha=b=>createHash('sha256').update(b).digest('hex'),digest=v=>sha(JSON.stringify(v));
const order=(a,b)=>a<b?-1:a>b?1:0,sorted=a=>[...new Set(a)].sort(order),own=(o,k)=>Object.hasOwn(o,k);
const plain=v=>v&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k));
const targetDetails={
 'web-webgl2': ['web','webgl2',['browser'],['static-web','development']],
 'web-webgpu': ['web','webgpu',['browser'],['static-web','development']],
 'android-gles3': ['android','gles3',['arm64','x64-emulator'],['play-store','direct','development']],
 'android-vulkan': ['android','vulkan',['arm64','x64-emulator'],['play-store','direct','development']],
 'ios-metal': ['ios','metal',['arm64','arm64-simulator'],['app-store','development']],
 'windows-vulkan': ['windows','vulkan',['x64','arm64'],['direct','store','development']],
 'macos-metal': ['macos','metal',['arm64','x64'],['direct','store','development']],
 'linux-vulkan': ['linux','vulkan',['x64','arm64'],['direct','development']],
};
const templates={
 'custom':{label:'Custom',enable:[]},
 'ui-only':{label:'UI only',enable:['ui','text-ui','input-ui']},
 '2d-lightweight':{label:'2D lightweight',enable:['renderer-2d','ui']},
 '2d-lit':{label:'2D lit',enable:['light-2d','light-2d-normals','light-2d-shadows','ui']},
 '3d':{label:'3D',enable:['renderer-3d','ui']},
 'vfx-compute':{label:'VFX compute',enable:['vfx-graph']},
};
const quality={tiers:['low','medium','high','custom'],renderScalePercent:[50,200],particleBudget:[0,100000],textureBudgetMiB:[16,16384]};
const mandatory=mandatoryFeatures;
const distributionDeniedCapabilities={'play-store':['remote-code'],'app-store':['remote-code'],'store':['remote-code']};
const architectureDistributions=(id)=>Object.fromEntries(targetDetails[id][2].map(a=>[a,/emulator|simulator/.test(a)?['development']:targetDetails[id][3]]));
const modes=['debug','release'],policies=['enable','disable','preserve'];
const schema={version:1,targets:targetDetails,architectureDistributions:Object.fromEntries(Object.keys(targetDetails).map(id=>[id,architectureDistributions(id)])),distributionDeniedCapabilities,templates,quality,modes,policies};
const schemaSha256=digest(schema),catalogSha256=digest(catalog);
// Hash exact trusted source and catalog files, including the FC1 resolver;
// future edits change the cache namespace, not just feature/profile inputs.
const toolFiles=['feature-catalog.json','feature-plan.cjs','feature-profiles.cjs','project-feature-map.cjs','project-feature-plan.cjs','full-project-semantic.cjs','full-project-discovery.cjs','plan-project-cli.mjs','bounded-input.mjs','resource-plan.mjs','../content-addressables/ab1-config.cjs'];
function toolsDigest(){return digest(toolFiles.map(name=>[name,sha(fs.readFileSync(path.join(__dirname,name)))]));}
function seal(value){return {...value,fingerprint:digest(value)};}
const loadedToolSha256=toolsDigest();
function profileCatalog(){
 if(toolsDigest()!==loadedToolSha256)throw Error('FC2 trusted planner source changed during execution; relaunch');
 if(JSON.stringify(sorted(Object.keys(targetDetails)))!==JSON.stringify(sorted(Object.keys(catalog.targets)))||Object.values(templates).some(t=>t.enable.some(id=>!own(catalog.features,id))))throw Error('FC2 Engine profile schema/catalog drift');
 const targets=Object.keys(catalog.targets).sort(order).map(id=>{const [os,backend,architectures,distributions]=targetDetails[id];return {id,os,backend,architectures,distributions,architectureDistributions:architectureDistributions(id),capabilities:sorted(catalog.targets[id]),qualification:'not-qualified'};});
 const features=Object.keys(catalog.features).sort(order).map(id=>({id,requires:sorted(catalog.features[id].requires??[]),capabilities:sorted(catalog.features[id].capabilities??[]),mandatory:mandatory.includes(id)}));
 return seal({version:1,status:'profile-catalog',buildQualified:false,catalogSha256,schemaSha256,toolSha256:loadedToolSha256,targets,features,distributionDeniedCapabilities,templates:Object.keys(templates).sort(order).map(id=>({id,label:templates[id].label,enable:sorted(templates[id].enable)})),modes,policies,quality});
}
const slug=s=>typeof s==='string'&&/^[a-z0-9][a-z0-9-]{0,39}$/.test(s)&&!(/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(s));
const label=s=>typeof s==='string'&&s.trim().length>0&&s.length<=80&&!/[\u0000-\u001f\u007f]/.test(s);
const between=(n,[a,b])=>Number.isSafeInteger(n)&&n>=a&&n<=b;
function normalizeProfile(p){
 if(!exact(p,['version','id','label','target','architecture','distribution','mode','template','quality','selection'])||p.version!==1||!slug(p.id)||!label(p.label)||!own(targetDetails,p.target)||!own(templates,p.template)||!modes.includes(p.mode)||!plain(p.selection))throw Error('Invalid FC2 profile schema');
 const [, ,arch,dist]=targetDetails[p.target];
 if(!arch.includes(p.architecture)||!dist.includes(p.distribution)||!architectureDistributions(p.target)[p.architecture].includes(p.distribution))throw Error('FC2 architecture/distribution unavailable for target');
 const q=p.quality;
 if(!exact(q,['tier','renderScalePercent','particleBudget','textureBudgetMiB'])||!quality.tiers.includes(q.tier)||!between(q.renderScalePercent,quality.renderScalePercent)||!between(q.particleBudget,quality.particleBudget)||!between(q.textureBudgetMiB,quality.textureBudgetMiB))throw Error('Invalid FC2 quality metadata');
 if(Object.keys(p.selection).length>Object.keys(catalog.features).length||Object.entries(p.selection).some(([k,v])=>!own(catalog.features,k)||!policies.includes(v)))throw Error('Invalid FC2 feature selection');
 return {version:1,id:p.id,label:p.label,target:p.target,architecture:p.architecture,distribution:p.distribution,mode:p.mode,template:p.template,quality:{tier:q.tier,renderScalePercent:q.renderScalePercent,particleBudget:q.particleBudget,textureBudgetMiB:q.textureBudgetMiB},selection:Object.fromEntries(Object.keys(p.selection).sort(order).map(k=>[k,p.selection[k]]))};
}
function featureList(v,name){if(!Array.isArray(v)||v.length>128||v.some(k=>!own(catalog.features,k)))throw Error('Invalid '+name+' features');return sorted(v);}
function evaluateProfile(raw,discovery,globalPolicy={},expectedCacheKey=null){
 const p=normalizeProfile(raw),c=profileCatalog();
 if(!discovery||discovery.version!==2||discovery.status!=='project-roots-advisory'||discovery.buildQualified!==false||discovery.complete!==false||discovery.target!==p.target||discovery.catalogSha256!==catalogSha256||!/^([a-f0-9]{64})$/.test(discovery.fingerprint))throw Error('FC2 requires matching full FC1 discovery');
 const {fingerprint:actual,...body}=discovery;if(digest(body)!==actual)throw Error('FC2 discovery fingerprint mismatch');
 if(!plain(globalPolicy))throw Error('Invalid global authoring feature policy');
 const global={enable:featureList(globalPolicy.enable??[],'global enabled'),disable:featureList(globalPolicy.disable??[],'global disabled'),preserve:featureList(discovery.preserve??[],'global discovered preserve')};
 const required=featureList(discovery.required,'required');
 const chosen=kind=>Object.keys(p.selection).filter(k=>p.selection[k]===kind);
 const inputs={enable:sorted([...templates[p.template].enable,...global.enable,...chosen('enable')]),required,preserve:sorted([...global.preserve,...chosen('preserve')]),disable:sorted([...global.disable,...chosen('disable')])};
 // Planner remains sole authority for closure. Per-root calls produce useful
 // reasons even if the aggregate plan is in conflict.
 const request={version:1,target:p.target,...inputs};
 const denied=distributionDeniedCapabilities[p.distribution]??[];
 function policyDenied(result){return result.included.filter(id=>(catalog.features[id].capabilities??[]).some(cap=>denied.includes(cap)));}
 let plan=null,conflict=null;
 try{const candidate=planFeatures(request);const blocked=policyDenied(candidate);if(blocked.length)conflict='Distribution '+p.distribution+' does not admit '+blocked.join(', ')+' (remote executable policy unqualified)';else plan=candidate;}catch(e){conflict=e.message;}
 const roots=[...mandatory.map(root=>({root,kind:'mandatory'})),...['enable','required','preserve'].flatMap(kind=>inputs[kind].map(root=>({root,kind})))];
 const byFeature=new Map(),conflicts=[];
 const add=(id,r)=>{const rows=byFeature.get(id)??[];if(!rows.some(x=>JSON.stringify(x)===JSON.stringify(r)))rows.push(r);byFeature.set(id,rows);};
 for(const {root,kind} of roots){
  const single={version:1,target:p.target,enable:[],required:[],preserve:[],disable:[]};
  if(kind!=='mandatory')single[kind]=[root];
  try{const trial=planFeatures(single);for(const [id,reasons] of Object.entries(trial.reasons))for(const reason of reasons)if(reason.root===root&&reason.kind===kind)add(id,reason);}
  catch(e){conflicts.push({root,kind,message:e.message});}
 }
 // Every disabled feature reachable from any requested root is shown,
 // not only the first failing chain returned by aggregate planner.
 for(const id of inputs.disable)for(const r of byFeature.get(id)??[])conflicts.push({root:r.root,kind:r.kind,message:'Disabled required feature ('+r.kind+'): '+r.chain.join(' -> ')});
 if(conflict&&conflict.startsWith('Distribution '))conflicts.push({root:'profile',kind:'distribution',message:conflict});
 if(conflict&&!conflicts.length)conflicts.push({root:'profile',kind:'aggregate',message:conflict});
 const exactConflicts=[...new Map(conflicts.map(r=>[JSON.stringify(r),r])).values()].sort((a,b)=>order(JSON.stringify(a),JSON.stringify(b)));
 const witnessMap=new Map();
 for(const w of discovery.witnesses){if(!own(catalog.features,w.feature))throw Error('Unknown discovery witness');const list=witnessMap.get(w.feature)??[];list.push({source:w.source,location:w.location,kind:w.kind,sha256:w.sha256});witnessMap.set(w.feature,list);}
 const rows=c.features.map(f=>{
  let supported=true,unsupportedReason=null;try{const standalone=planFeatures({version:1,target:p.target,enable:[f.id]});if(policyDenied(standalone).length)throw Error('Distribution '+p.distribution+' does not admit '+policyDenied(standalone).join(', '));}catch(e){supported=false;unsupportedReason=e.message;}
  const reasons=plan?.reasons[f.id]??byFeature.get(f.id)??[],disabled=inputs.disable.includes(f.id);
  const demanded=roots.some(r=>r.root===f.id)||reasons.length>0;
  let state=disabled&&demanded?'disabled-required':!supported?'unsupported':f.mandatory?'mandatory':inputs.preserve.includes(f.id)?'preserved':inputs.enable.includes(f.id)?'enabled':required.includes(f.id)?'required':reasons.length?'dependency':disabled?'disabled':'not-requested';
  const samples=witnessMap.get(f.id)??[];
  return {id:f.id,selection:p.selection[f.id]??'auto',state,supported,unsupportedReason,qualification:'not-qualified',included:plan?plan.included.includes(f.id):null,requires:f.requires,capabilities:f.capabilities,reasons,witnessCount:samples.length,witnesses:samples.slice(0,4)};
 });
 const discoverySummary={fingerprint:actual,files:discovery.files.length,witnesses:discovery.witnesses.length,openFindings:discovery.closure.openFindings,closureStatus:discovery.closure.status,required,sourcePreserve:global.preserve};
 const profileSha256=digest(p);
 const cacheKey=digest({version:1,profileSha256,catalogFingerprint:c.fingerprint,discoveryFingerprint:actual,inputs,planFingerprint:plan?.fingerprint??null,conflicts:exactConflicts});
 if(expectedCacheKey!==null&&expectedCacheKey!==cacheKey)throw Error('FC2 profile snapshot stale; re-evaluate saved project and profile');
 return seal({version:1,status:'profile-advisory',buildQualified:false,qualification:'not-qualified',profile:p,profileSha256,catalogSha256,schemaSha256,toolSha256:c.toolSha256,catalogFingerprint:c.fingerprint,discovery:discoverySummary,global,inputs,rows,plan,conflict,conflicts:exactConflicts,cacheKey,limitations:['Engine catalog ceiling is a design candidate, not physical device/backend qualification.','Required roots are FC1 conservative union, never candidate-reachable-only pruning.','Quality and architecture metadata are captured only; no compiler mapping, physical clipping, runtime feature stripping, build or release authorization.']});
}
module.exports={normalizeProfile,profileCatalog,evaluateProfile};
