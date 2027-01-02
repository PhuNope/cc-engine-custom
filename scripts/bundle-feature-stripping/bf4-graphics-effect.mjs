// Actual engine-owned builtin graphics effect, specialized for WebGL2 using
// the existing Cocos descriptor layouts. No placeholder shader or material.
import {readFile} from 'node:fs/promises';import {join} from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
import scanner from '../shader-precompile/effect-source.cjs';import yaml from '../shader-precompile/effect-yaml.cjs';
import {gfx,globalDescriptorSetLayout,localDescriptorSetLayout} from '../managed-game/crp-builtin/layout-tools.mjs';
import {uniformBlock,opaqueDescriptors,surfaceShader} from '../managed-game/crp-builtin/opaque-effect.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
export async function graphicsFixtureEffect(engine){
 const path='editor/assets/effects/internal/builtin-graphics.effect',mp='editor/assets/default_materials/ui-graphics-material.mtl';
 const bytes=await readFile(join(engine,path)),meta=JSON.parse(await readFile(join(engine,path+'.meta'))),matBytes=await readFile(join(engine,mp)),mat=JSON.parse(matBytes),metaMat=JSON.parse(await readFile(join(engine,mp+'.meta')));
 assert.equal(mat._effectAsset.__uuid__,meta.uuid);assert.equal(mat._techIdx,0);assert.deepEqual(mat._defines,[{}]);assert.deepEqual(mat._props,[{}]);
 const e=scanner.extractEffectSource(bytes,{allowRelative:true,spliceContinuations:true}),[pass]=structuredClone(yaml.parseEffectMetadata(e.metadata.source)).techniques[0].passes;
 assert.equal(pass.vert,'vs:vert');assert.equal(pass.frag,'fs:frag');assert.deepEqual(pass.blendState.targets,[{blend:true,blendSrc:'one',blendDst:'one_minus_src_alpha',blendSrcAlpha:'one',blendDstAlpha:'one_minus_src_alpha'}]);
 assert.deepEqual(pass.depthStencilState,{depthTest:false,depthWrite:false});assert.deepEqual(pass.rasterizerState,{cullMode:'none'});
 let vs=e.programs.find(p=>p.id==='vs').source,fs=e.programs.find(p=>p.id==='fs').source;
 vs=vs.replace('#include <builtin/uniforms/cc-global>',uniformBlock(globalDescriptorSetLayout.layouts.CCCamera)).replace('#include <builtin/uniforms/cc-local>',uniformBlock(localDescriptorSetLayout.layouts.CCLocal));
 assert.doesNotMatch(vs,/#include/);
 const attrs=[['a_position','vec3',gfx.Format.RGB32F],['a_color','vec4',gfx.Format.RGBA32F],['a_dist','float',gfx.Format.R32F]];
 for(let i=0;i<attrs.length;i++){const [name,type]=attrs[i],src='in '+type+' '+name+';';assert.ok(vs.includes(src));vs=vs.replace(src,'layout(location = '+i+') '+src);}
 vs+='\nvoid main(){ gl_Position = vert(); }\n';
 fs=fs.replace(/^[ \t]*#pragma extension[^\n]*$/m,'')+'\nlayout(location = 0) out vec4 fragColor;\nvoid main(){ fragColor = frag(); }\n';
 const name='internal/builtin-graphics',program=name+'|vs|fs',attributes=attrs.map(([name,,format],location)=>({name,location,format,stream:0,isNormalized:false,isInstanced:false,defines:[]}));
 const shader=surfaceShader(program,{vert:vs,frag:fs},attributes,opaqueDescriptors());
 const effect={name,uuid:meta.uuid,techniques:[{passes:[{program,phase:'default',depthStencilState:{depthTest:false,depthWrite:false},rasterizerState:{cullMode:gfx.CullMode.NONE},blendState:{targets:[{blend:true,blendSrc:gfx.BlendFactor.ONE,blendDst:gfx.BlendFactor.ONE_MINUS_SRC_ALPHA,blendSrcAlpha:gfx.BlendFactor.ONE,blendDstAlpha:gfx.BlendFactor.ONE_MINUS_SRC_ALPHA}]}}]}],shaders:[shader]};
 return {effect,material:{key:'ui-graphics-material',uuid:metaMat.uuid,effectName:name,effectSourceSha256:hash(bytes),materialSourceSha256:hash(matBytes)}};
}
