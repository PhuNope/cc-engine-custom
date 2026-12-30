// Managed animation packet. No source execution, component reflection, or path/name binding.
const assert=(c,m)=>{if(!c)throw Error('Animation: '+m)};
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o);
const exact=(o,keys)=>plain(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const name=s=>typeof s==='string'&&/^[A-Za-z0-9_ -]{1,64}$/.test(s);
const num=n=>typeof n==='number'&&Number.isFinite(n)&&Math.abs(n)<=1e6;
const within=(n,d)=>num(n)&&n>=0&&n<=d;
const vector=v=>exact(v,['x','y','z'])&&[v.x,v.y,v.z].every(num);
const props=['position','rotation','scale'];
export const SYSTEM_ID='managed-editor-animation-v1';
export function validateAnimation(packet,table){
    if(packet===undefined)return null;
    assert(exact(packet,['version','clips','start','parameters','transitions'])&&packet.version===1,'version or fields');
    assert(Array.isArray(packet.clips)&&packet.clips.length<=32&&plain(packet.parameters)&&Object.keys(packet.parameters).length<=32&&Array.isArray(packet.transitions)&&packet.transitions.length<=128,'budget');
    const critical=new Set();
    const ids=new Map();
    for(const [i,n] of table.entries()){
        if(n?.__type__==='cc.Node'){assert(typeof n._id==='string'&&n._id.length<=128&&!ids.has(n._id),'node identity');ids.set(n._id,i);}
        if(n?.__type__==='cc.Camera'){let id=n.node?.__id__;for(let j=0;j<table.length&&Number.isInteger(id);j++){if(critical.has(id))break;critical.add(id);id=table[id]?._parent?.__id__;}}
    }
    const clips=new Map();let total=0;
    for(const c of packet.clips){
        assert(exact(c,['name','duration','looping','tracks','markers'])&&name(c.name)&&!clips.has(c.name)&&num(c.duration)&&c.duration>=.01&&c.duration<=600&&typeof c.looping==='boolean','clip');
        assert(Array.isArray(c.tracks)&&c.tracks.length<=128&&Array.isArray(c.markers)&&c.markers.length<=128,'clip budget');
        clips.set(c.name,c);const seen=new Set();
        for(const t of c.tracks){
            assert(exact(t,['target','property','keys'])&&ids.has(t.target)&&!critical.has(ids.get(t.target))&&props.includes(t.property),'target/property');
            const pair=t.target+':'+t.property;assert(!seen.has(pair),'duplicate track');seen.add(pair);
            assert(Array.isArray(t.keys)&&t.keys.length>0&&t.keys.length<=512,'key budget');total+=t.keys.length;assert(total<=8192,'total key budget');
            let previous=-1;
            for(const k of t.keys){assert(exact(k,['time','value','interpolation'])&&within(k.time,c.duration)&&k.time>previous&&vector(k.value)&&['step','linear','smooth'].includes(k.interpolation),'key');previous=k.time;}
        }
        let previous=-1;for(const m of c.markers){assert(exact(m,['time','name'])&&name(m.name)&&within(m.time,c.duration)&&m.time>=previous,'marker');previous=m.time;}
    }
    assert(clips.size?clips.has(packet.start):packet.start==='','start clip');
    for(const [k,v] of Object.entries(packet.parameters))assert(name(k)&&num(v),'parameter');
    for(const t of packet.transitions){
        assert(exact(t,['from','to','exit_time','blend','parameter','threshold'])&&clips.has(t.from)&&clips.has(t.to)&&t.from!==t.to&&within(t.exit_time,clips.get(t.from).duration)&&t.exit_time>0&&within(t.blend,10)&&num(t.threshold)&&typeof t.parameter==='string'&&(t.parameter===''||Object.hasOwn(packet.parameters,t.parameter)),'transition');
    }
    return packet;
}
const array=v=>[v.x,v.y,v.z];
const lerp=(a,b,w)=>a.map((x,i)=>x+(b[i]-x)*w);
export function sample(track,t){
    const ks=track.keys;if(t<=ks[0].time)return array(ks[0].value);
    let i=1;while(i<ks.length&&ks[i].time<=t)i++;
    const a=ks[i-1],b=ks[i];if(!b)return array(a.value);
    const x=(t-a.time)/(b.time-a.time);
    return lerp(array(a.value),array(b.value),a.interpolation==='step'?0:a.interpolation==='smooth'?x*x*(3-2*x):x);
}
// The actual Engine AnimationClip/VectorTrack evaluates the three scalar curves.
 // The destination is a detached scratch object; the only path is a trusted
// fixed property, never an authored hierarchy path or script.
export function nativeSampler(cc,track,duration){
    assert(typeof cc.AnimationClip==='function'&&typeof cc.animation?.VectorTrack==='function'&&typeof cc.animation?.TrackPath==='function','native animation feature missing');
    const clip=new cc.AnimationClip();clip.duration=duration;
    const native=new cc.animation.VectorTrack();native.componentsCount=3;
    native.path=new cc.animation.TrackPath().toProperty('value');
    for(const [axis,channel] of native.channels().slice(0,3).entries()){
        channel.curve.assignSorted(track.keys.map(k=>[k.time,{
            value:array(k.value)[axis],
            interpolationMode:k.interpolation==='step'?1:k.interpolation==='smooth'?2:0,
            leftTangent:0,rightTangent:0,tangentWeightMode:0,easingMethod:0,
        }]));
    }
    clip.addTrack(native);
    const target={value:new cc.Vec3()};
    const evaluator=clip.createEvaluator({target});
    assert(evaluator&&typeof evaluator.evaluate==='function','native evaluator unavailable');
    return t=>{evaluator.evaluate(t);const result=array(target.value);assert(result.every(num),'invalid native curve sample');return result;};
}
export function attachAnimation(cc,scene,packet){
    if(!packet?.clips.length)return;
    const nodes=new Map(),stack=[scene];
    while(stack.length){const n=stack.pop();assert(!nodes.has(n.uuid),'duplicate runtime UUID');nodes.set(n.uuid,n);stack.push(...n.children);}
    const slots=new Map(),clips=new Map(packet.clips.map(c=>[c.name,c]));
    for(const c of packet.clips)for(const t of c.tracks){
        const node=nodes.get(t.target);assert(node&&node!==scene,'missing native target');
        const key=t.target+':'+t.property;
        if(!slots.has(key))slots.set(key,{node,property:t.property,base:array(t.property==='rotation'?node.eulerAngles:node[t.property])});
    }
    let current=clips.get(packet.start),elapsed=0,blend=null;
    const parameters=new Map(Object.entries(packet.parameters));
    const samplers=new Map(packet.clips.flatMap(c=>c.tracks.map(t=>[t,nativeSampler(cc,t,c.duration)])));
    const marks=(c,a,b)=>{for(const m of c.markers)if(m.time>a&&m.time<=b)scene.emit('editor-animation-event',c.name,m.name,m.time);};
    const time=(c,e)=>c.looping?e%c.duration:Math.min(e,c.duration);
    const pose=(c,e)=>new Map(c.tracks.map(t=>[t.target+':'+t.property,samplers.get(t)(time(c,e))]));
    const render=()=>{
        const now=pose(current,elapsed);
        for(const [id,{node,property,base}] of slots){
            let v=now.get(id)??base;
            if(blend)v=lerp(blend.from.get(id)??base,v,Math.min(1,blend.elapsed/blend.duration));
            if(property==='rotation')node.setRotationFromEuler(...v);else if(property==='position')node.setPosition(...v);else node.setScale(...v);
        }
    };
    const targetIds=new Set([...slots.values()].map(s=>s.node.uuid));
    const system=new cc.System();
    system.targetIds=targetIds;
    system.setParameter=(n,value)=>{assert(parameters.has(n)&&num(value),'unknown or invalid parameter');parameters.set(n,value);};
    system.update=dt=>{
        if(cc.director.getScene()!==scene){return;}
        if(!Number.isFinite(dt)||dt<=0)return;
        dt=Math.min(dt,.25);
        const previous=elapsed;elapsed+=dt;
        if(current.looping){
            const first=Math.floor(previous/current.duration),last=Math.floor(elapsed/current.duration);
            if(first===last)marks(current,time(current,previous),time(current,elapsed));
            else {marks(current,time(current,previous),current.duration);for(let i=first+1;i<last;i++)marks(current,-1,current.duration);marks(current,-1,time(current,elapsed));}
        }else {marks(current,Math.min(previous,current.duration),Math.min(elapsed,current.duration));}
        if(blend){blend.elapsed+=dt;if(blend.elapsed>=blend.duration)blend=null;}
        const next=!blend&&packet.transitions.find(t=>t.from===current.name&&elapsed>=t.exit_time&&(t.parameter===''||parameters.get(t.parameter)>=t.threshold));
        if(next){const from=pose(current,elapsed);current=clips.get(next.to);elapsed=0;blend=next.blend>0?{from,duration:next.blend,elapsed:0}:null;marks(current,-1,0);}
        render();
    };
    assert(!cc.director.getSystem(SYSTEM_ID),'duplicate system');
    cc.director.registerSystem(SYSTEM_ID,system,100);
    marks(current,-1,0);render();
    return system;
}
