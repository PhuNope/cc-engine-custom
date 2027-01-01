// FC3: checked FC0b mapping for the first actual WebGL2 managed player.
// FC2 remains advisory; this maps its exact closure to ccbuild feature IDs.
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {profileCatalog,normalizeProfile}=require('./feature-profiles.cjs');
const {planFeatures}=require('./feature-plan.cjs');
const catalog=require('./feature-catalog.json');
export const hash=value=>createHash('sha256').update(value).digest('hex');
export const digest=value=>hash(JSON.stringify(value));
const sorted=xs=>[...new Set(xs)].sort();
const fail=(condition,message)=>{if(!condition)throw Error('FC3: '+message);};
// The existing Builtin CRP uses ReflectionProbeManager (3d), UI/2d
// initialization, and core side-effect registrations. They cannot be stripped
// at this seam without changing the already-qualified managed game host.
export const HOST_FEATURES=Object.freeze(['base','2d','ui','3d','custom-pipeline','gfx-webgl2']);
const retained=Object.freeze({
 core:['base'],serialization:['base'],content:['base'],'render-core':['base','gfx-webgl2','custom-pipeline'],
 'renderer-2d':['2d'],'renderer-3d':['3d'],'shader-custom':['custom-pipeline'],
 ui:['2d','ui'],input:['base'],'serialized-events':['base'],
 'text-core':['base','2d'],'text-ui':['2d'],'text-input':['ui'],'input-ui':['ui'],
});
const optional=Object.freeze({
 'renderer-2d':['graphics','mask','sorting-2d'],
 'text-ui':['rich-text'],
 'input-ui':['video','webview'],
 animation:['animation','skeletal-animation','tween'],audio:['audio'],
 'particle-core':[],'particle-ui':[],'remote-content':[],
});
// Every unlisted demand has no admitted FC3 managed-player adapter. Do not
// guess a physics implementation, native backend, compute or remote code.
export const mapping=Object.freeze(Object.fromEntries(Object.keys(catalog.features).sort().map(id=>[id,{
 status:Object.hasOwn(retained,id)?'retained-host':Object.hasOwn(optional,id)?'selected':'unsupported',
 host:retained[id]??[],add:optional[id]??[],
}])));
export const expandedFeatures=Object.freeze(sorted([...HOST_FEATURES,...Object.values(optional).flat()]));
export function physicalSelection(receipt,ccConfig,{release,table,profile,fullBaseline=false}={}){
 fail(receipt&&typeof receipt==='object'&&receipt.version===1&&receipt.status==='profile-advisory'&&receipt.buildQualified===false,'expected FC2 advisory receipt');
 const {fingerprint,...body}=receipt;
 fail(digest(body)===fingerprint,'receipt fingerprint mismatch');
 const p=normalizeProfile(receipt.profile),c=profileCatalog();
 fail(receipt.catalogFingerprint===c.fingerprint&&receipt.catalogSha256===c.catalogSha256&&receipt.schemaSha256===c.schemaSha256&&receipt.toolSha256===c.toolSha256&&receipt.profileSha256===digest(p),'catalog, tool or profile changed');
 fail(p.target==='web-webgl2'&&p.architecture==='browser'&&['static-web','development'].includes(p.distribution),'only WebGL2 browser supported');
 fail(!receipt.conflict&&receipt.conflicts.length===0&&receipt.plan&&receipt.discovery.openFindings===0&&receipt.discovery.closureStatus==='captured-closure-checked','resolve all FC1 findings and FC2 conflicts before compilation');
 const plan=planFeatures({version:1,target:p.target,...receipt.inputs});
 fail(JSON.stringify(plan)===JSON.stringify(receipt.plan),'feature plan mismatch');
 const key=digest({version:1,profileSha256:receipt.profileSha256,catalogFingerprint:c.fingerprint,discoveryFingerprint:receipt.discovery.fingerprint,inputs:receipt.inputs,planFingerprint:plan.fingerprint,conflicts:[]});
 fail(key===receipt.cacheKey,'snapshot key mismatch');
 fail(release===undefined||release===(p.mode==='release'),'preset Debug/Release must match feature profile');
 for(const id of plan.inputs.disable)fail(!Object.hasOwn(retained,id),'cannot disable host-retained feature '+id);
 const unsupported=plan.included.filter(id=>mapping[id]?.status==='unsupported');
 fail(unsupported.length===0,'unqualified managed-player mapping: '+unsupported.join(', '));
 if(table){
  fail(profile!=='managed-game-webgl-scene-v1','FC3 requires the actual V2 Camera player');
  const header=table[0],needs=[];
  if(header.animationV1?.clips?.length)needs.push('animation');
  if(header.audioV1)needs.push('audio');
  if(header.systemsV1)needs.push('input');
  if(header.uiV1?.particles?.length)needs.push('particle-ui');
  if(header.uiV1?.texts?.length)needs.push('text-ui');
  if(header.uiV1?.texts?.some(row=>row.text?.kind==='input'))needs.push('text-input');
  if(header.uiV1?.controls?.length)needs.push('input-ui');
  if(profile==='managed-game-webgl-camera-sprite-v1'||profile==='managed-game-webgl-camera-sprites-v1')needs.push('renderer-2d');
  if(header.meshV1||header.meshV2||header.meshV3)needs.push('renderer-3d');
  for(const id of needs)fail(plan.included.includes(id),'staged scene packet not covered by snapshot: '+id);
 }
 fail(typeof fullBaseline==="boolean","invalid FC6 full baseline");
 const features=fullBaseline?[...expandedFeatures]:sorted([...HOST_FEATURES,...plan.included.flatMap(id=>mapping[id].add)]);
 fail(features.length>0&&features.every(id=>Object.hasOwn(ccConfig.features,id)),'cc.config feature mapping drift');
 const modules=sorted(features.flatMap(id=>ccConfig.features[id].modules??[]));
 const retainedFeatures=Object.keys(retained).sort();
 const unrequestedRetained=retainedFeatures.filter(id=>!plan.included.includes(id));
 // Some logical features share modules. Retained hosts are explicitly reported,
 // never counted as removed. Only independent modules are asserted absent.
 return {version:1,profileId:p.id,cacheKey:key,profileSha256:receipt.profileSha256,
  discoveryFingerprint:receipt.discovery.fingerprint,catalogFingerprint:c.fingerprint,planFingerprint:plan.fingerprint,
  target:p.target,architecture:p.architecture,distribution:p.distribution,remoteContent:plan.included.includes('remote-content'),fullBaseline,quality:p.quality,mode:p.mode,features,modules,requested:plan.included,retained:retainedFeatures,unrequestedRetained,
  omittedCompilerFeatures:Object.keys(ccConfig.features).filter(id=>!features.includes(id)).sort(),
  // Pinned ccbuild 2.3.16 normalizes nativeCodeBundleMode='both' to 2.
  // Bind that effective value before passing the compiler its mutable options.
  flags:{DEBUG:p.mode==='debug',NATIVE_CODE_BUNDLE_MODE:2},compress:p.mode==='release',mappingSha256:digest(mapping)};
}
