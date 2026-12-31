import test from 'node:test';
import assert from 'node:assert/strict';
import {validateAudio,decodeAudioPacket,pcmWav,soloAllows,meter} from './runtime-audio.mjs';
import {validDebugOperation} from './editor-debug.mjs';
const A='12345678-1234-1234-1234-123456789abc',S='12345678-1234-1234-1234-123456789abd';
const bus=id=>({id,label:id,parent:id==='Master'?null:'Master',gain_db:0,mute:false,solo:false,sends:[],effects:[]});
const meta=()=>({version:1,mixer:{version:1,buses:[bus('Master'),bus('SFX'),bus('FX')],routes:{[A]:'SFX'}},sources:[{id:S,owner:null,clip:A,bus:'SFX',volume:1,looping:false,autoplay:false}]});
function wav(){
    const b=Buffer.alloc(52);b.write('RIFF',0);b.writeUInt32LE(44,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(8000,24);b.writeUInt32LE(16000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(8,40);[0,16384,-32768,32767].forEach((v,i)=>b.writeInt16LE(v,44+2*i));return b;
}
function pack(w=wav()){const h=Buffer.alloc(46);h.write('AUV1');h.writeUInt16LE(1,4);h.write(A,6);h.writeUInt32LE(w.length,42);return Buffer.concat([h,w]);}
test('reject mixer cycles, duplicate IDs, invalid effects, missing routes and enabled hidden audition',()=>{
    const m=meta();m.mixer.buses[1].sends=[{target:'FX',gain_db:-6}];m.mixer.buses[2].effects=[{kind:'low_pass',frequency:300,q:.707}];assert.equal(validateAudio(m,[]),m);
    for(const edit of [m=>m.mixer.buses[2].parent='SFX',m=>m.mixer.buses[0].solo=true,m=>m.mixer.buses[1].sends.push({target:'FX',gain_db:0}),m=>m.mixer.buses[2].effects[0].frequency=NaN,m=>m.sources[0].autoplay=true,m=>m.sources[0].bus='Master',m=>m.sources.push(m.sources[0])]){
        const bad=structuredClone(m);edit(bad);assert.throws(()=>validateAudio(bad,[]),/Invalid managed audio/);
    }
});
test('exact PCM packet and actual sample values, reject malformed/missing/trailing data',()=>{
    const w=pcmWav(wav());assert.equal(w.channels,1);assert.equal(w.frames,4);assert.equal(w.sample(0,1),.5);assert.equal(w.sample(0,2),-1);
    assert.equal(decodeAudioPacket(pack(),meta()).get(A).duration,4/8000);
    const bad=wav();bad.writeUInt16LE(3,20);assert.throws(()=>decodeAudioPacket(pack(bad),meta()),/PCM16/);
    assert.throws(()=>decodeAudioPacket(Buffer.concat([pack(),Buffer.from([0])]),meta()),/trailing/);
    const wrong=pack();wrong[6]=0;assert.throws(()=>decodeAudioPacket(wrong,meta()),/identity/);
});
test('solo permits only primary-route subtree, meter computed from received samples',()=>{
    const m=meta().mixer.buses;assert.equal(soloAllows(m,'FX'),true);m[1].solo=true;assert.equal(soloAllows(m,'FX'),false);m[2].parent='SFX';assert.equal(soloAllows(m,'FX'),true);
    const p=meter(Float32Array.from([0,.5,-.5,0]));assert.equal(p.peak,.5);assert.ok(Math.abs(p.rms-Math.sqrt(.125))<1e-10);
    assert.throws(()=>meter(Float32Array.from([NaN])),/Nonfinite/);
});
test('typed live audio ops reject unknown fields and unsafe values',()=>{
    assert.ok(validDebugOperation({type:'audio_play',source:S,offset:0.5}));
    assert.ok(validDebugOperation({type:'audio_bus',bus:'SFX',gain_db:-12,mute:false,solo:true}));
    assert.ok(validDebugOperation({type:'audio_stop',source:S}));
    for(const o of [{type:'audio_play',source:S,offset:-1},{type:'audio_bus',bus:'Master',gain_db:0,mute:false,solo:true},{type:'audio_stop',source:S,script:'x'}])assert.equal(validDebugOperation(o),false);
});

test('native compressor gain-reduction meter preserves ordered actual parameter readings',async()=>{
 const {compressorReductions}=await import('./runtime-audio.mjs');
 assert.deepEqual(compressorReductions([{reduction:-24.5},{reduction:0}]),[-24.5,0]);
 assert.deepEqual(compressorReductions([]),[]);
 assert.throws(()=>compressorReductions([{reduction:NaN}]),/reduction/);
 assert.throws(()=>compressorReductions([{reduction:2}]),/reduction/);
});
