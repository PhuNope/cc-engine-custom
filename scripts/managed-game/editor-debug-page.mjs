// Fixed, editor-debug-only page observer. This function is serialized by the
// trusted host into its own browser target. No user code/paths are evaluated.
export function installDebugPage(cc,authoredIds){
    if(globalThis.__managedDebug)return false;
    const director=cc.director,device=director.root.device,cmd=device.commandBuffer,queue=device.queue;
    const ids=new Set(authoredIds),originals=[],events=[],errors=[],authored=new WeakSet(),runtimeIds=new WeakMap();
    let nextId=1,breakpoint=null,breakHit=null,paused=false,trace=[],traceTruncated=false,begin=null,lastBegin=null,updateBegin=null,drawBegin=null;
    let metrics={interval_ms:null,cpu_ms:null,update_ms:null,draw_ms:null,gpu_ms:null,draws:null,triangles:null,instances:null,buffer_bytes:null,texture_bytes:null,heap_bytes:null,trace:[],trace_truncated:false,sample_frame:0};
    let updateMs=null,drawMs=null,interval=null,gpuMs=null;
    const safe=(v)=>Number.isFinite(v)&&v>=0?v:null;
    const count=(v)=>Number.isSafeInteger(v)&&v>=0?v:null;
    const trim=(v,n)=>String(v??'').replace(/\0/g,'').slice(0,n);
    const vec=v=>[v.x,v.y,v.z];
    const record=(type)=>{if(trace.length<128)trace.push(type);else traceTruncated=true;};
    const off=(event,fn)=>{director.on(event,fn);events.push(()=>director.off(event,fn));};
    const wrap=(obj,key,token)=>{const original=obj[key];if(typeof original!=='function')return;
        const had=Object.hasOwn(obj,key);const wrapper=function(...args){const result=original.apply(this,args);record(token);return result;};
        try{obj[key]=wrapper;if(obj[key]!==wrapper)return;originals.push(()=>{if(had)obj[key]=original;else delete obj[key];});}catch{}
    };
    // Optional GPU elapsed query in the real WebGL2 context. Never claim a
    // fabricated time if the extension is absent, busy or disjoint.
    const gl=device.gl;let ext=null,activeQuery=null,queries=[];
    try{ext=gl?.getExtension('EXT_disjoint_timer_query_webgl2')??null;}catch{}
    const readGpu=()=>{
        if(!ext)return;
        try{
            if(gl.getParameter(ext.GPU_DISJOINT_EXT)){gpuMs=null;queries.forEach(q=>gl.deleteQuery(q));queries=[];return;}
            while(queries.length&&gl.getQueryParameter(queries[0],gl.QUERY_RESULT_AVAILABLE)){
                const q=queries.shift(),ns=gl.getQueryParameter(q,gl.QUERY_RESULT);gpuMs=safe(ns/1e6);gl.deleteQuery(q);
            }
        }catch{gpuMs=null;ext=null;}
    };
    const beginGpu=()=>{if(!ext||queries.length>=4)return;try{
        if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return;
        const q=gl.createQuery();if(!q)return;gl.beginQuery(ext.TIME_ELAPSED_EXT,q);activeQuery=q;
    }catch{gpuMs=null;activeQuery=null;}};
    const endGpu=()=>{if(!activeQuery)return;try{gl.endQuery(ext.TIME_ELAPSED_EXT);queries.push(activeQuery);}catch{try{gl.deleteQuery(activeQuery);}catch{}gpuMs=null;}activeQuery=null;};
    off(cc.Director.EVENT_BEGIN_FRAME,()=>{
        const now=performance.now();interval=lastBegin===null||paused?null:safe(now-lastBegin);lastBegin=now;begin=now;
        updateBegin=null;drawBegin=null;updateMs=null;drawMs=null;trace=[];traceTruncated=false;readGpu();
    });
    off(cc.Director.EVENT_BEFORE_UPDATE,()=>{updateBegin=performance.now();});
    off(cc.Director.EVENT_AFTER_UPDATE,()=>{if(updateBegin!==null)updateMs=safe(performance.now()-updateBegin);});
    off(cc.Director.EVENT_BEFORE_DRAW,()=>{drawBegin=performance.now();beginGpu();});
    off(cc.Director.EVENT_AFTER_DRAW,()=>{endGpu();if(drawBegin!==null)drawMs=safe(performance.now()-drawBegin);});
    off(cc.Director.EVENT_END_FRAME,()=>{
        const frame=director.getTotalFrames()+1;
        metrics={interval_ms:interval,cpu_ms:begin===null?null:safe(performance.now()-begin),update_ms:updateMs,draw_ms:drawMs,gpu_ms:gpuMs,
            draws:count(device.numDrawCalls),triangles:count(device.numTris),instances:count(device.numInstances),
            buffer_bytes:count(device.memoryStatus?.bufferSize),texture_bytes:count(device.memoryStatus?.textureSize),heap_bytes:count(performance.memory?.usedJSHeapSize),
            trace:trace.slice(),trace_truncated:traceTruncated,sample_frame:frame};
        if(breakpoint!==null&&frame>=breakpoint){breakHit=frame;breakpoint=null;director.getSystem("managed-editor-audio-v1")?.stopAll();cc.game.pause();paused=true;lastBegin=null;}
    });
    wrap(cmd,'beginRenderPass','begin_pass');wrap(cmd,'endRenderPass','end_pass');wrap(cmd,'draw','draw');
    wrap(queue,'submit','submit');wrap(device,'present','present');
    const note=e=>{if(errors.length>=16)errors.shift();errors.push(trim(e?.message??(typeof e?.reason==='string'?e.reason:'Runtime error'),120));};
    window.addEventListener('error',note);window.addEventListener('unhandledrejection',note);
    // Map only actual native objects present at launch to authored stable UUID.
    const scene=director.getScene();
    const walk=(root,visit)=>{const stack=[[root,null,0]];let total=0;const seen=new Set();
        while(stack.length){const [n,parent,depth]=stack.pop();if(!n||seen.has(n)||depth>64||++total>1024)throw Error('Remote hierarchy budget');
            seen.add(n);visit(n,parent);for(let i=n.children.length-1;i>=0;i--)stack.push([n.children[i],n,depth+1]);}
    };
    walk(scene,n=>{if(ids.has(n.uuid))authored.add(n);});
    const nodeId=n=>{if(authored.has(n))return n.uuid;if(!runtimeIds.has(n))runtimeIds.set(n,'remote:'+nextId++);return runtimeIds.get(n);};
    const nativeValue=(n,f)=>f==='active'?n.active:vec(f==='position'?n.position:f==='rotation'?n.eulerAngles:n.scale);
    const mapNodes=()=>{const rows=[],map=new Map(),critical=new Set([scene]);
        const services=director.getSystem('managed-editor-systems-v1')?.snapshot()?.services??[];
        const persistent=new Set(services.map(s=>s.id));
        const animated=director.getSystem('managed-editor-animation-v1')?.targetIds;const responsive=director.getSystem('managed-editor-ui-v1')?.targetIds;const controls=director.getSystem('managed-editor-controls-v1')?.targetIds;const panels=director.getSystem('managed-editor-panels-v1')?.targetIds;const texts=director.getSystem('managed-editor-text-v1')?.targetIds;const particles=director.getSystem("managed-editor-particles-v1")?.targetIds;
        walk(director.getScene(),n=>{if(persistent.has(n.uuid)||animated?.has(n.uuid)||responsive?.has(n.uuid)||controls?.has(n.uuid)||panels?.has(n.uuid)||texts?.has(n.uuid)||particles?.has(n.uuid))critical.add(n);if(n.getComponent(cc.Camera))for(let p=n;p;p=p.parent)critical.add(p);});
        walk(director.getScene(),(n,parent)=>{
            const id=nodeId(n);if(map.has(id)||typeof id!=='string'||id.length>128||n.components.length>32)throw Error('Remote node identity or component budget');
            map.set(id,n);
            rows.push({id,parent:parent?nodeId(parent):null,name:trim(n.name,80),authored:authored.has(n),editable:!critical.has(n),active:n.active,
                position:vec(n.position),rotation:vec(n.eulerAngles),scale:vec(n.scale),components:n.components.map(c=>trim(cc.js?.getClassName?.(c)??c.constructor.name,40))});
        });
        return {rows,map,critical};
    };
    const snapshot=()=>{readGpu();const rows=mapNodes().rows;return {paused:cc.game.isPaused(),frame:director.getTotalFrames(),breakpoint,break_hit:breakHit,nodes:rows,metrics:{...metrics,gpu_ms:gpuMs},errors:errors.slice(),controls:director.getSystem("managed-editor-controls-v1")?.snapshot()??[],panels:director.getSystem("managed-editor-panels-v1")?.snapshot()??[],texts:director.getSystem("managed-editor-text-v1")?.snapshot()??[],language:director.getSystem("managed-editor-text-v1")?.locale()??null,particles:director.getSystem("managed-editor-particles-v1")?.snapshot()??[],rendering:director.getSystem("managed-editor-rendering-v1")?.snapshot()??null,...(director.getSystem("managed-editor-systems-v1")?{systems:director.getSystem("managed-editor-systems-v1").snapshot()}:{}),...(director.getSystem("managed-editor-audio-v1")?{audio:director.getSystem("managed-editor-audio-v1").snapshot()}:{})};};
    const apply=op=>{
        const before=director.getTotalFrames();
        if(op.type==='pause'){if(paused)return {ok:false,message:'already paused'};director.getSystem('managed-editor-audio-v1')?.stopAll();cc.game.pause();paused=true;lastBegin=null;}
        else if(op.type==='resume'){if(!paused)return {ok:false,message:'not paused'};paused=false;lastBegin=null;cc.game.resume();}
        else if(op.type==='step'){
            if(!paused||!cc.game.isPaused()||director.isPaused())return {ok:false,message:'step requires paused Game'};
            director.tick(1/60);
            if(director.getTotalFrames()!==before+1||!cc.game.isPaused())throw Error('Director step not exactly one frame');
        }else if(op.type==='break_frame'){
            if(op.frame!==null&&op.frame<=before)return {ok:false,message:'breakpoint frame already passed'};
            breakpoint=op.frame;breakHit=null;
        }else if(op.type==='audio_play'){
            if(paused||!director.getSystem('managed-editor-audio-v1')?.play(op.source,op.offset))return {ok:false,message:'Click Game View to unlock audio; source unavailable'};
        }else if(op.type==='audio_stop'){
            if(!director.getSystem('managed-editor-audio-v1')?.stop(op.source))return {ok:false,message:'Source not playing'};
        }else if(op.type==='audio_bus'){
            if(!director.getSystem('managed-editor-audio-v1')?.setBus(op.bus,op.gain_db,op.mute,op.solo))return {ok:false,message:'Invalid mixer bus'};
        }else if(op.type==='service_set'){
            if(!paused||!cc.game.isPaused())return {ok:false,message:'Service edit requires Pause'};
            const service=director.getSystem('managed-editor-systems-v1')?.service(op.name);
            if(!service||service.value!==op.expected||!service.set(op.value))return {ok:false,message:'Service state changed or unavailable'};
        }else if(op.type==='navigation_query'){
            if(!paused||!cc.game.isPaused())return {ok:false,message:'Navigation query requires Pause'};
            if(!director.getSystem('managed-editor-systems-v1')?.query(op.start,op.goal))return {ok:false,message:'Grid endpoint outside baked bounds'};
        }else if(op.type==='set'){
            if(!paused||!cc.game.isPaused())return {ok:false,message:'runtime edit requires Pause'};
            const {map,critical}=mapNodes();const n=map.get(op.node);
            if(!n||critical.has(n))return {ok:false,message:'node unavailable or camera-critical'};
            const old=nativeValue(n,op.field);
            const equal=typeof old==='boolean'?old===op.expected:old.every((v,i)=>Math.abs(v-op.expected[i])<=1e-6*Math.max(1,Math.abs(v)));
            if(!equal)return {ok:false,message:'runtime value changed'};
            if(op.field==='position')n.setPosition(...op.value);
            else if(op.field==='rotation')n.setRotationFromEuler(...op.value);
            else if(op.field==='scale')n.setScale(...op.value);
            else if(op.field==='active')n.active=op.value;
            const actual=nativeValue(n,op.field);
            if(op.field==='rotation'){
                const q=cc.Quat.fromEuler(new cc.Quat(),...op.value),r=n.rotation;
                if(Math.abs(q.x*r.x+q.y*r.y+q.z*r.z+q.w*r.w)<0.99999)throw Error('Native rotation rejected');
            }else if(typeof actual==='boolean'?actual!==op.value:actual.some((v,i)=>Math.abs(v-op.value[i])>1e-5*Math.max(1,Math.abs(op.value[i]))))throw Error('Native field rejected');
        }else throw Error('Invalid debug operation');
        if(paused!==cc.game.isPaused())throw Error('Unexpected Game pause state');
        return {ok:true,message:''};
    };
    const dispose=()=>{
        events.reverse().forEach(f=>f());originals.reverse().forEach(f=>f());
        window.removeEventListener('error',note);window.removeEventListener('unhandledrejection',note);
        if(activeQuery){try{gl.endQuery(ext.TIME_ELAPSED_EXT);gl.deleteQuery(activeQuery);}catch{}}for(const q of queries){try{gl.deleteQuery(q);}catch{}}
        delete globalThis.__managedDebug;
    };
    globalThis.__managedDebug={snapshot,apply,paused:()=>paused,dispose};return true;
}
