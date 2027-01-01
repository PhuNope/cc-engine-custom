// FC7 matrix. Unsupported capability is not a skipped success.
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),catalog=require('./feature-catalog.json');
export const checks=Object.freeze([
 ['managed-text-ui-particles','Managed Sprite text and CPU UI particles'],
 ['managed-mesh-3d','Actual 3D mesh draw'],
 ['managed-input-ime','Keyboard action and browser IME'],
 ['excluded-class-import','Excluded class/import/feature rejection'],
 ['source-bound-preserve','Exact reviewed dynamic preserve'],
 ['release-v2','Release V2 without debugger/legacy pipeline'],
 ['remote-data-dlc','Signed resource DLC install, replay, missing capability'],
]);
export const blockedWeb=Object.freeze([
 ['overlay-no-camera','No-camera overlay host is not admitted by managed V2 Camera'],
 ['tmp-overlay','TMP/SDF native text is not the managed Sprite text raster adapter'],
 ['lit-2d-shadows','2D lighting and shadows have no physical managed mapping'],
 ['gpu-vfx','WebGL2 has no compute capability'],
 ['gameplay-hot-update','Remote executable gameplay code is not admitted by FC5 data-only player'],
]);
const targets=Object.keys(catalog.targets);
const sha=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export function makeMatrix(evidence=null){
 if(evidence!==null){
  if(evidence.version!==1||evidence.target!=='web-webgl2'||evidence.mode!=='release'||!sha(evidence.receiptSha256)||!sha(evidence.engineSha256)||!sha(evidence.compilerSourceSha256)||!sha(evidence.screenshotSha256)||typeof evidence.browser!=='string'||!evidence.browser||!Array.isArray(evidence.passed)||evidence.passed.length!==6||new Set(evidence.passed).size!==6||!checks.slice(0,6).every(([id])=>evidence.passed.includes(id)))throw Error('FC7 incomplete or invalid actual evidence');
 }
 return {version:1,scope:'fixture-qualification-not-device-or-project-certification',evidence,
 targets:targets.map(target=>({target,status:target==='web-webgl2'?(evidence?'partial-actual':'awaiting-actual'):'unqualified',cases:target==='web-webgl2'?[...checks.map(([id,label])=>({id,label,status:id==='remote-data-dlc'?'separate-fc5-gate':evidence?'passed':'awaiting-actual'})),...blockedWeb.map(([id,reason])=>({id,status:'blocked',reason}))]:[...checks,...blockedWeb].map(([id,label])=>({id,label,status:'blocked',reason:'No FC3 physical player, SDK or device qualification for this target'}))}))};
}
