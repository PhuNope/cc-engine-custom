import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {physicalSelection,mapping,HOST_FEATURES,digest} from './physical-selection.mjs';
import {esmExports} from './selected-declarations.mjs';
const require=createRequire(import.meta.url);
const compiler=process.env.COCOS_FEATURE_TYPESCRIPT;
const ts=require(compiler);
const {fullProject}=require('./full-project-discovery.cjs'),{evaluateProfile}=require('./feature-profiles.cjs');
const cc=JSON.parse(readFileSync(new URL('../../cc.config.json',import.meta.url),'utf8'));
const catalog=require('./feature-catalog.json');
export const profile=(changes={})=>({version:1,id:'fc3-test',label:'FC3',target:'web-webgl2',architecture:'browser',distribution:'static-web',mode:'release',template:'custom',quality:{tier:'medium',renderScalePercent:100,particleBudget:1024,textureBudgetMiB:256},selection:{},...changes});
export const source=JSON.stringify({root:1,nodes:{1:{components:[{type_id:'cc.Camera',enabled:true,props:{}}]}}});
const receipt=(p=profile(),files=[{path:'assets/Main.scene',bytes:Buffer.from(source)}])=>evaluateProfile(p,fullProject({files,target:p.target},ts));
test('FC3 maps every logical feature explicitly, preserves host roots and independent optionals',()=>{
 assert.equal(Object.keys(mapping).length,Object.keys(catalog.features).length);
 const small=physicalSelection(receipt(),cc,{release:true});
 assert.deepEqual(new Set(small.features),new Set(HOST_FEATURES));
 assert.ok(small.unrequestedRetained.includes('renderer-3d'));
 assert.ok(small.omittedCompilerFeatures.includes('audio'));
 const p=profile({template:'ui-only',selection:{audio:'enable',animation:'preserve'}});
 const large=physicalSelection(receipt(p),cc,{release:true});
 for(const f of ['audio','animation','skeletal-animation','tween','rich-text','video','webview'])assert.ok(large.features.includes(f),f);
 assert.deepEqual(small.flags,{DEBUG:false,NATIVE_CODE_BUNDLE_MODE:2});
 assert.deepEqual(large.flags,{DEBUG:false,NATIVE_CODE_BUNDLE_MODE:2});
 const debug=physicalSelection(receipt(profile({mode:'debug'})),cc,{release:false});
 assert.deepEqual(debug.flags,{DEBUG:true,NATIVE_CODE_BUNDLE_MODE:2});assert.equal(debug.compress,false);
});
test('FC3 rejects stale/tampered receipts, host disable, unsupported targets and unknown runtime demand',()=>{
 const r=receipt();assert.throws(()=>physicalSelection({...r,cacheKey:'a'.repeat(64)},cc),/fingerprint/);
 assert.throws(()=>physicalSelection(r,cc,{release:false}),/Debug\/Release/);
 assert.throws(()=>physicalSelection(receipt(profile({selection:{'renderer-3d':'disable'}})),cc),/host-retained/);
 assert.throws(()=>physicalSelection(receipt(profile({selection:{'physics-2d':'enable'}})),cc),/unqualified/);
 assert.throws(()=>physicalSelection(receipt(profile({target:'web-webgpu'})),cc),/WebGL2/);
 assert.throws(()=>physicalSelection(receipt(profile(),[{path:'assets/Unknown.ts',bytes:Buffer.from('import { Mystery } from "cc"')}]),cc),/findings/);
 assert.throws(()=>physicalSelection(r,cc,{table:[{audioV1:{}}],profile:'managed-game-webgl-camera-v1'}),/not covered/);
 const fake={...r,plan:{...r.plan,included:['core']}};delete fake.fingerprint;assert.throws(()=>physicalSelection({...fake,fingerprint:digest(fake)},cc),/plan mismatch/);
});
test('actual ESM AST export surface refuses forwarding and detects aliases',()=>{
 assert.deepEqual(esmExports(ts,Buffer.from('const a=1; export {a as Node}; export class Camera {}')),['Camera','Node']);
 assert.throws(()=>esmExports(ts,Buffer.from('export * from "./other.js"')),/forwarding/);
});

test('FC3 exact default Mixer is inert, customized and unknown settings preserve audio demand',()=>{
 const mixer={version:1,buses:[{id:'Master',label:'Master',parent:null,gain_db:0,mute:false,solo:false,sends:[],effects:[]}],routes:{}};
 const project=(m)=>[{path:'assets/Main.scene',bytes:Buffer.from(source)},{path:'settings/project.json',bytes:Buffer.from(JSON.stringify({audio_mixer:m}))}];
 const small=physicalSelection(receipt(profile(),project(mixer)),cc);
 assert.ok(!small.requested.includes('audio'));assert.ok(!small.features.includes('audio'));
 const changed=structuredClone(mixer);changed.buses[0].gain_db=-1;
 assert.ok(physicalSelection(receipt(profile(),project(changed)),cc).features.includes('audio'));
 assert.ok(physicalSelection(receipt(profile(),project({...mixer,unknown:true})),cc).features.includes('audio'));
});

test('FC7 managed Sprite particle recipe differs from unqualified native CPU particles',()=>{
 const files=[{path:'assets/Main.scene',bytes:Buffer.from(JSON.stringify({root:1,nodes:{1:{components:[{type_id:'cc.Camera',props:{}},{type_id:'cc.Sprite',props:{}}]}},runtime_ui:{particles:{1:{capacity:4}}}}))}];
 const p=physicalSelection(receipt(profile(),files),cc,{table:[{uiV1:{particles:[{}]}}],profile:'managed-game-webgl-camera-sprite-v1'});
 assert.ok(p.requested.includes('particle-ui'));assert.ok(!p.requested.includes('particle-cpu'));
 const native=[{path:'assets/Main.scene',bytes:Buffer.from(JSON.stringify({root:1,nodes:{1:{components:[{type_id:'cc.ParticleSystem',props:{}}]}}}))}];
 assert.throws(()=>physicalSelection(receipt(profile(),native),cc),/unqualified.*particle-cpu/);
});
