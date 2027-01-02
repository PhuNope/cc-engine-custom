// Saved Addressables compiler-feature policy. Physical packing never changes
// logical demand. The default profile omits this versioned object.
import {HOST_FEATURES,expandedFeatures,mapping} from '../feature-clipping/physical-selection.mjs';
const sort=x=>[...new Set(x)].sort(),check=(v,m)=>{if(!v)throw Error('BF6 '+m)};
export const mutableFeatures=['animation','audio','graphics','skeletal-animation','sorting-2d','tween','video','webview'];
export const defaultEngineFeatures=()=>({version:1,baseline:'project-clipped',overrides:[],bundles:[]});
export function validateEngineFeatures(p,names){
 check(p&&Object.keys(p).sort().join(',')==='baseline,bundles,overrides,version'&&p.version===1&&['full-engine','project-clipped','bundle-lazy'].includes(p.baseline),'saved engine feature policy');
 function rows(xs){check(Array.isArray(xs)&&xs.length<=mutableFeatures.length,'override quota');const ids=new Set();for(const x of xs){check(x&&Object.keys(x).sort().join(',')==='feature,mode'&&mutableFeatures.includes(x.feature)&&['auto','include','strip','force-boot'].includes(x.mode)&&!ids.has(x.feature),'invalid/duplicate/unsupported feature override');ids.add(x.feature);}}
 rows(p.overrides);check(Array.isArray(p.bundles)&&p.bundles.length<=65,'bundle overrides quota');const ids=new Set();for(const b of p.bundles){check(b&&Object.keys(b).sort().join(',')==='bundleId,overrides'&&names.has(b.bundleId)&&!ids.has(b.bundleId),'unknown/duplicate bundle override');ids.add(b.bundleId);rows(b.overrides);}
 return p;
}
export function resolveEngineFeatures(bf1,policy,compiler){
 const scopes=[bf1.startup,...bf1.bundles],known=new Set(bf1.bundles.filter(b=>!b.generated).map(b=>b.id));for(const b of policy.bundles)known.add(b.bundleId);validateEngineFeatures(policy,known);
 const features=new Map(compiler.map(x=>[x.id,x])),profile=new Map(policy.overrides.map(x=>[x.feature,x.mode])),per=new Map(policy.bundles.map(b=>[b.bundleId,new Map(b.overrides.map(x=>[x.feature,x.mode]))]));
 const conflict=[],rows=new Map(),forced=new Set(HOST_FEATURES),globalPreserve=new Set(bf1.unscopedCompilerDemand.flatMap(x=>x.units));
 const selected=new Set(policy.baseline==='full-engine'?expandedFeatures:policy.baseline==='project-clipped'?[...HOST_FEATURES,...bf1.installedRequired.flatMap(f=>mapping[f]?.add??[])]:[...HOST_FEATURES,...globalPreserve]);
 const mode=(id,f)=>per.get(id)?.get(f)??profile.get(f)??'auto';
 for(const b of scopes){const demand=new Set(b.compilerDemand.map(x=>x.id));if(b.id==='startup')for(const f of HOST_FEATURES)demand.add(f);
  const requested=new Set(demand);for(const f of mutableFeatures){const m=mode(b.id,f);if(m==='include'||m==='force-boot'){requested.add(f);if(m==='force-boot')forced.add(f);}else if(m==='strip'&&(demand.has(f)||globalPreserve.has(f)||policy.baseline==='full-engine'))conflict.push({scope:b.id,feature:f,reason:'Strip conflicts with discovered/preserved or full baseline demand'});}
  rows.set(b.id,{id:b.id,dependencies:b.dependencies??[],boot:b.id==='startup'||b.bootReach===true,demand,requested});
 }
 for(const b of policy.bundles)if(!rows.has(b.bundleId))conflict.push({scope:b.bundleId,feature:'*',reason:'Override belongs to unselected bundle; Analyze selected layout'});
 // Propagate explicit includes along logical dependencies and boot bundles.
 let change=true;while(change){change=false;for(const row of rows.values())for(const dep of row.dependencies){const d=rows.get(dep);check(d,'missing dependency scope');for(const f of d.requested)if(!row.requested.has(f)){row.requested.add(f);change=true;}}}
 for(const row of rows.values()){for(const f of row.requested){selected.add(f);if(row.boot)forced.add(f);if(mode(row.id,f)==='strip'&&!row.demand.has(f))conflict.push({scope:row.id,feature:f,reason:'Strip conflicts with dependency or explicit include'});}}
 for(const f of globalPreserve){selected.add(f);forced.add(f);}
 if(policy.baseline!=='bundle-lazy')for(const f of selected)forced.add(f);
 for(const f of selected)if(!features.has(f)||features.get(f).status==='unsupported')conflict.push({scope:'installed',feature:f,reason:'Unsupported Engine compiler feature'});
 // Conservative project clipped may retain an otherwise undemanded coarse
 // logical optional unit. Explicit package Strip removes it only if no scope
 // demands it, no preserved dependency uses it and it is not a host unit.
 for(const f of mutableFeatures)if(profile.get(f)==='strip'&&policy.baseline!=='full-engine'&&!globalPreserve.has(f)&&![...rows.values()].some(r=>r.requested.has(f))){selected.delete(f);forced.delete(f);}
 return {version:1,baseline:policy.baseline,status:conflict.length?'review-required':'policy-checked',selected:sort(selected),forceBoot:sort(forced),scopes:[...rows.values()].map(r=>({id:r.id,required:sort(r.demand),requested:sort(r.requested),decisions:mutableFeatures.map(f=>({feature:f,mode:mode(r.id,f),required:r.demand.has(f),requested:r.requested.has(f),placement:forced.has(f)?'boot':selected.has(f)?'installed':'stripped'}))})),conflicts:conflict};
}
