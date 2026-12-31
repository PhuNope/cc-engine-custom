// Bounded managed project configuration. No dynamic scripts or external assets.
export const SYSTEM='managed-editor-systems-v1';
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const int=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max;
export const validName=s=>typeof s==='string'&&s.trim()===s&&/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(s);
export const validBinding=s=>typeof s==='string'&&s.trim()===s&&/^(?:Key[A-Z]|Digit[0-9]|Arrow(?:Up|Down|Left|Right)|Space|PadButton(?:[0-9]|1[0-5])|PadAxis[0-7][+-])$/.test(s);
const requireValid=(b)=>{if(!b)throw Error('Invalid managed runtime systems');};
const cell=(p,g)=>Array.isArray(p)&&p.length===2&&int(p[0],0,g.width-1)&&int(p[1],0,g.height-1);
export function validateSystems(c){
    if(c===undefined)return null;
    requireValid(exact(c,['version','actions','services','navigation'])&&c.version===1&&Array.isArray(c.actions)&&c.actions.length<=32&&Array.isArray(c.services)&&c.services.length<=16);
    let names=new Set(),bound=new Set();
    for(const a of c.actions){
        requireValid(exact(a,['name','dead_zone','bindings'])&&validName(a.name)&&!names.has(a.name)&&Number.isFinite(a.dead_zone)&&a.dead_zone>=0&&a.dead_zone<=.95&&Array.isArray(a.bindings)&&a.bindings.length>0&&a.bindings.length<=4);
        names.add(a.name);for(const b of a.bindings){requireValid(validBinding(b)&&!bound.has(b));bound.add(b);}
    }
    names=new Set();
    for(const s of c.services){requireValid(exact(s,['name','initial'])&&validName(s.name)&&!names.has(s.name)&&int(s.initial,-2147483648,2147483647));names.add(s.name);}
    const g=c.navigation;if(g!==null){
        requireValid(exact(g,['width','height','cell_size','blocked','start','goal'])&&int(g.width,1,32)&&int(g.height,1,32)&&int(g.cell_size,1,1024)
            &&cell(g.start,g)&&cell(g.goal,g)&&Array.isArray(g.blocked)&&g.blocked.length<=1024&&g.blocked.every((b,i)=>int(b,0,g.width*g.height-1)&&(i===0||g.blocked[i-1]<b)));
    }
    return c;
}
export function gridPath(g,start,goal){
    if(!g||!cell(start,g)||!cell(goal,g))return null;
    const index=p=>p[1]*g.width+p[0],s=index(start),t=index(goal),blocks=new Set(g.blocked);
    if(blocks.has(s)||blocks.has(t))return null;
    const parent=new Map([[s,s]]),queue=[s];
    for(let next=0;next<queue.length;next++){
        const i=queue[next];
        if(i===t){const path=[];for(let j=t;;j=parent.get(j)){path.push([j%g.width,Math.floor(j/g.width)]);if(j===s)break;}return path.reverse();}
        const x=i%g.width,y=Math.floor(i/g.width);
        for(const [dx,dy] of [[1,0],[0,1],[-1,0],[0,-1]]){
            const p=[x+dx,y+dy];if(!cell(p,g))continue;const j=index(p);
            if(!parent.has(j)&&!blocks.has(j)){parent.set(j,i);queue.push(j);}
        }
    }return null;
}
export function actionRouter(actions){
    const keys=new Set(),rows=actions.map(a=>({name:a.name,strength:0,presses:0,releases:0}));let pad=null;
    const analog=(b,d)=>{
        if(keys.has(b))return 1;
        if(!pad)return 0;
        const button=/^PadButton(\d+)$/.exec(b),axis=/^PadAxis(\d+)([+-])$/.exec(b);
        if(!button&&!axis)return 0;
        const raw=button?pad.buttons?.[Number(button[1])]?.value:((pad.axes?.[Number(axis[1])]??0)*(axis[2]==='+'?1:-1));
        const value=Number.isFinite(raw)?Math.min(1,Math.max(0,raw)):0;
        return value<=d?0:(value-d)/(1-d);
    };
    const refresh=()=>{for(const [i,a] of actions.entries()){const r=rows[i],v=Math.max(...a.bindings.map(b=>analog(b,a.dead_zone)));if(v>0&&r.strength===0)r.presses++;if(v===0&&r.strength>0)r.releases++;r.strength=v;}};
    return {
        key(code,down){if(!validBinding(code)||code.startsWith('Pad'))return;if(down)keys.add(code);else keys.delete(code);refresh();},
        sample(next){pad=next?.connected===true?next:null;refresh();},
        clear(){keys.clear();pad=null;refresh();},
        snapshot:()=>rows.map(r=>({...r})),
        strength:name=>rows.find(r=>r.name===name)?.strength??0,
    };
}
export function installRuntimeSystems(cc,scene,config){
    const c=validateSystems(config);if(!c)return null;
    const d=cc.director;if(d.getSystem(SYSTEM))throw Error('Duplicate managed runtime system');
    const system=new cc.System(),router=actionRouter(c.actions),roots=new Map();
    let active=false,gamepad=false,disposed=false,registered=false,nav=c.navigation?{start:c.navigation.start.slice(),goal:c.navigation.goal.slice(),path:gridPath(c.navigation,c.navigation.start,c.navigation.goal)}:null;
    const canvas=document.getElementById('GameCanvas');
    const typing=()=>d.getSystem('managed-editor-text-v1')?.canReceive()===true||['INPUT','TEXTAREA'].includes(document.activeElement?.tagName)||document.activeElement?.isContentEditable===true;
    const clear=()=>{router.clear();gamepad=false;};
    const reset=()=>{active=false;clear();};
    const focus=e=>{if(e.target===canvas){active=true;}else reset();};
    const key=e=>{
        if(e.type==='keyup'){router.key(e.code,false);return;}
        if(!active||typing()||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
        if(!e.repeat)router.key(e.code,true);
    };
    const visibility=()=>{if(document.hidden)reset();};
    const dispose=()=>{
        if(disposed)return;disposed=true;reset();
        globalThis.removeEventListener('pointerdown',focus,true);globalThis.removeEventListener('keydown',key,true);globalThis.removeEventListener('keyup',key,true);
        globalThis.removeEventListener('blur',reset);globalThis.removeEventListener('pagehide',dispose);document.removeEventListener('visibilitychange',visibility);
        if(registered)d.unregisterSystem(system);
        for(const {node} of roots.values()){d.removePersistRootNode(node);node.destroy();}roots.clear();
    };
    try{
        for(const s of c.services){
            const node=new cc.Node('Service: '+s.name);let value=s.initial;
            const api=Object.freeze({get value(){return value;},set(next){if(!int(next,-2147483648,2147483647))return false;value=next;return true;}});
            roots.set(s.name,{node,api});node.parent=scene;d.addPersistRootNode(node);
            if(!d.isPersistRootNode(node))throw Error('Persistent startup root rejected');
        }
        system.update=()=>{
            if(!active||typing()){clear();return;} // Managed offscreen view is governed by explicit Editor capture/reset.
            // Actual browser Gamepad API; no fabricated connection. Tests use
            // actionRouter.sample separately for deterministic synthetic inputs.
            let p=null;try{p=Array.from(navigator.getGamepads?.()??[]).find(p=>p?.connected===true)??null;}catch{}
            gamepad=!!p;router.sample(p);
        };
        system.action=name=>router.strength(name);
        system.service=name=>roots.get(name)?.api;
        system.query=(start,goal)=>{
            if(!c.navigation||!cell(start,c.navigation)||!cell(goal,c.navigation))return false;
            nav={start:start.slice(),goal:goal.slice(),path:gridPath(c.navigation,start,goal)};return true;
        };
        system.path=(start,goal)=>gridPath(c.navigation,start,goal);
        system.worldPath=(start,goal)=>gridPath(c.navigation,start,goal)?.map(([x,y])=>[(x+.5)*c.navigation.cell_size,(y+.5)*c.navigation.cell_size])??null;
        system.capture=()=>{active=true;};
    system.reset=reset;
        system.dispose=dispose;
        system.snapshot=()=>({actions:router.snapshot(),gamepad,captured:active,text_focused:typing(),hidden:document.hidden,services:[...roots].map(([name,{node,api}])=>({name,id:node.uuid,value:api.value,persistent:d.isPersistRootNode(node),in_scene:node.parent===d.getScene()})),
            navigation:nav?{width:c.navigation.width,height:c.navigation.height,start:nav.start.slice(),goal:nav.goal.slice(),path:nav.path?.map(p=>p.slice())??null}:null});
        d.registerSystem(SYSTEM,system,85);registered=true;
        globalThis.addEventListener('pointerdown',focus,true);globalThis.addEventListener('keydown',key,true);globalThis.addEventListener('keyup',key,true);
        globalThis.addEventListener('blur',reset);globalThis.addEventListener('pagehide',dispose);document.addEventListener('visibilitychange',visibility);
        return system;
    }catch(e){dispose();throw e;}
}
