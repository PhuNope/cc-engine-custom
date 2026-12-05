'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {extractEffectSource}=require('./effect-source.cjs');
const extract=s=>extractEffectSource(Buffer.from(s,'utf8'));
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const header='CCEffect %{\n  techniques: []\n}%\n';
const program=(id,body)=>'CCProgram '+id+' %{\n'+body+'}%\n';
test('preserve body bytes and source lines, leave effect YAML opaque',()=>{
    const yaml='  techniques:\r\n  - passes:\r\n    - vert: external/vs:main\r\n      frag: fs:frag\r\n';
    const body='  #include <common/color/gamma>\r\n  vec4 frag() { return vec4(1.0); }\r\n';
    const source='\ufeff// header\r\nCCEffect %{\r\n'+yaml+'}%\r\n\r\nCCProgram fs %{\r\n'+body+'}%';
    const result=extract(source);
    assert.equal(result.effectSha256,hash(source));assert.equal(result.status,'effect-extracted');assert.equal(result.buildQualified,false);
    assert.deepEqual(result.metadata,{source:yaml,sha256:hash(yaml),startLine:3,endLineExclusive:7});
    assert.deepEqual(result.programs,[{id:'fs',source:body,sha256:hash(body),startLine:10,endLineExclusive:12,includes:['common/color/gamma']}]);
});
test('extract ordered programs, conditional includes and delimiter-like comments',()=>{
    const a='/* comment\n}%\nCCProgram fake %{\n*/\n#if 0\n#include <a>\n#endif\n// #include <ignored>\n';
    const b='#include <z>\n#include <a>\n#include <z>\n';
    const r=extract('/* outside\nCCEffect %{\n*/\n'+header+program('sprite-vs',a)+program('sprite-fs',b));
    assert.deepEqual(r.programs.map(p=>p.id),['sprite-vs','sprite-fs']);
    assert.deepEqual(r.programs[0].includes,['a']);assert.deepEqual(r.programs[1].includes,['a','z']);assert.equal(r.programs[0].source,a);
});
test('allow external-only effect metadata and preserve YAML anchors and indented delimiters',()=>{
    const yaml='  temporaries:\n    state: &state { depthTest: false }\n    note: |\n      }%\n  techniques:\n  - passes:\n    - vert: builtin/external-vs\n      frag: builtin/external-fs\n      depthStencilState: *state\n';
    const r=extract('CCEffect %{\n'+yaml+'}%\n');assert.equal(r.metadata.source,yaml);assert.deepEqual(r.programs,[]);
});
test('reject missing, duplicate, nested or truncated blocks and unexpected top-level tokens',()=>{
    for(const [source,expected] of [['',/byte count/],['// only',/Missing CCEffect/],[program('vs',''),/preceding/],[header+header,/Duplicate CCEffect/],[header+program('vs','')+program('vs',''),/Duplicate CCProgram/],['CCEffect %{\nCCProgram vs %{\n}%\n',/Nested/],[header+'CCProgram vs %{\n',/Unterminated CCProgram/],[header+'/* comment',/Unterminated effect comment/],[header+'junk',/outside effect block/],[header+'CCProgram ../bad %{\n}%\n',/outside effect block/],[header+'}%\n',/outside effect block/]])assert.throws(()=>extract(source),expected);
});
test('strict UTF-8, size and count bounds, unsupported include syntax',()=>{
    assert.throws(()=>extractEffectSource(Buffer.from([0xff])),/UTF-8/);assert.throws(()=>extractEffectSource('text'),/byte count/);assert.throws(()=>extractEffectSource(Buffer.alloc(8*1024*1024+1)),/byte count/);assert.throws(()=>extract(header+'\0'),/NUL/);
    assert.throws(()=>extract(header+Array.from({length:257},(_,i)=>program('p'+i,'')).join('')),/count limit/);
    assert.throws(()=>extract(header+program('vs','#include "x"\n')),/Program vs.*Unsupported shader include/);
});
test('hash only program body for source identity, effect hash reflects metadata edits',()=>{
    const body='void main() {}\n',a=extract(header+program('p',body)),b=extract(header.replace('[]','[{}]')+program('p',body));
    assert.equal(a.programs[0].sha256,b.programs[0].sha256);assert.notEqual(a.effectSha256,b.effectSha256);assert.notEqual(a.metadata.sha256,b.metadata.sha256);
});
test('extracted program bytes feed verified cross-bundle source bindings without rewriting',()=>{
    const {bindShaderSources}=require('./shader-sources.cjs');
    const effect=extract(header+program('fs','#include <common>\nvoid main() {}\n'));
    const p=effect.programs[0],chunk='vec4 common() { return vec4(1.0); }\n',chunkHash=hash(chunk);
    const bytes=new Map([[p.sha256,Buffer.from(p.source)],[chunkHash,Buffer.from(chunk)]]);
    const request={version:1,features:{version:1,target:'web-webgl2',enable:['ui']},toolchainSha256:'b'.repeat(64),boot:['shared'],onDemand:['dlc'],packages:[{id:'shared',dependencies:[],variants:[]},{id:'dlc',dependencies:['shared'],variants:[{artifactSha256:p.sha256,program:p.id,kind:'raster',defines:{},requires:['ui']}]}]};
    const artifacts={version:1,artifacts:[{sha256:p.sha256,bytes:bytes.get(p.sha256).length,dependencies:[chunkHash]},{sha256:chunkHash,bytes:bytes.get(chunkHash).length,dependencies:[]}]};
    const sources={version:1,sources:[{sha256:p.sha256,package:'dlc',id:'reward/'+p.id,kind:'program',includes:p.includes.map(name=>({name,sha256:chunkHash}))},{sha256:chunkHash,package:'shared',id:'common',kind:'chunk',includes:[]}]};
    const bound=bindShaderSources(request,artifacts,sources,id=>bytes.get(id));
    assert.equal(bound.readSource(p.sha256),p.source);assert.equal(bound.resolveInclude(p.sha256,'common').source,chunk);assert.equal(bound.report.jobs[0].phase,'on-demand');
});
