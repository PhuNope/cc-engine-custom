// Bounded authored UI packet. Managed world Sprite pass only, no arbitrary scripts.
const require=(ok,msg)=>{if(!ok)throw Error('Managed UI: '+msg)};
const exact=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const num=(n,lo,hi)=>Number.isFinite(n)&&n>=lo&&n<=hi;
const xy=(v,lo,hi)=>exact(v,['x','y'])&&num(v.x,lo,hi)&&num(v.y,lo,hi);
const unit=n=>n?._euler?.x===0&&n?._euler?.y===0&&n?._euler?.z===0&&n?._lscale?.x===1&&n?._lscale?.y===1&&n?._lscale?.z===1;
export const UI_SYSTEM='managed-editor-ui-v1';
export function validateInsets(i,w,h){
    require(exact(i,['left','right','bottom','top'])&&Object.values(i).every(v=>Number.isSafeInteger(v)&&v>=0&&v<=1024)&&Object.values(i).some(v=>v>0)&&i.left+i.right<w&&i.bottom+i.top<h,'invalid nine-slice borders');
}
export function validateUi(table){
    const p=table[0]?.uiV1;if(p===undefined)return null;
    require(exact(p,['version','groups','slices',...['flipbooks','clips','controls'].filter(k=>Object.hasOwn(p,k))])&&p.version===1&&Array.isArray(p.groups)&&p.groups.length<=32&&Array.isArray(p.slices)&&p.slices.length<=64,'schema/budget');
    const nodes=new Map(),used=new Set(),slices=new Map(),animated=new Set(table[0].animationV1?.clips.flatMap(c=>c.tracks.map(t=>t.target))??[]);
    for(const n of table){if(n?.__type__==='cc.Node'&&typeof n._id==='string'){require(!nodes.has(n._id),'duplicate UUID');nodes.set(n._id,n);}}
    const sprite=(id)=>{const n=nodes.get(id);require(n?._parent?.__id__===1&&n._active&&table[1]._children.some(r=>table[r.__id__]===n),'root Sprite target');const c=n._components.map(r=>table[r.__id__]);const s=c.find(c=>c.__type__==='cc.Sprite'),ui=c.find(c=>c.__type__==='cc.UITransform');require(s&&ui,'missing Sprite/UITransform');return {n,s,ui};};
    if(p.groups.length||p.controls?.length){
        const camera=table.find(c=>c?.__type__==='cc.Camera'),owner=table[camera?.node?.__id__];
        require(camera?._projection===0&&owner?._parent?.__id__===1&&unit(owner),'responsive orthographic Camera');
    }
    for(const g of p.groups){
        require(exact(g,['layout','targets'])&&Array.isArray(g.targets)&&g.targets.length>0&&g.targets.length<=64,'group');const l=g.layout;
        require(exact(l,['size','mode','anchor','stretch','margin','gap','columns','resize_parent'])&&xy(l.size,.01,4096)&&xy(l.anchor,0,1)&&xy(l.margin,0,4096)&&Array.isArray(l.stretch)&&l.stretch.length===2&&l.stretch.every(v=>typeof v==='boolean')&&num(l.gap,0,4096)&&Number.isInteger(l.columns)&&num(l.columns,1,128)&&l.resize_parent===false&&['anchor','horizontal','vertical','grid'].includes(l.mode),'layout fields');
        for(const id of g.targets){const {n}=sprite(id);require(unit(n)&&!used.has(id)&&!animated.has(id),'duplicate, rotated or animated responsive target');used.add(id);}
        const ordered=table[1]._children.map(r=>table[r.__id__]?._id).filter(id=>g.targets.includes(id));
        require(ordered.length===g.targets.length&&ordered.every((id,i)=>id===g.targets[i]),'authored sibling order');
    }
    require(used.size<=64,'responsive budget');
    for(const row of p.slices){
        require(exact(row,['target','insets'])&&!slices.has(row.target),'slice row');require(sprite(row.target).s._type===1,'slice requires SLICED Sprite');
        validateInsets(row.insets,1025,1025);slices.set(row.target,row.insets);
    }
    for(const [key,field] of [['flipbooks','atlas'],['clips','rect']]){
        const values=Object.hasOwn(p,key)?p[key]:[];require(Array.isArray(values)&&values.length<=64,'Sprite metadata budget');const seen=new Set();
        for(const row of values){require(exact(row,['target',field])&&!seen.has(row.target),'duplicate Sprite metadata target');seen.add(row.target);
            const {s}=sprite(row.target);if(key==='flipbooks'){require(s._type===0&&!slices.has(row.target),'flipbook requires SIMPLE Sprite');validateAtlas(row.atlas);}
            else validateClip(row.rect);
        }
    }
    if(Object.hasOwn(p,'controls')){
        require(Array.isArray(p.controls)&&p.controls.length<=64,'control budget');const seen=new Set();
        if(p.controls.length)require(!Object.hasOwn(table[0],'renderObjectsV1')&&!Object.hasOwn(table[0],'renderObjectsV2'),'controls require base Sprite pass');
        for(const row of p.controls){
            require(exact(row,['target','control'])&&!seen.has(row.target),'duplicate control target');seen.add(row.target);
            const {n}=sprite(row.target);require(unit(n)&&!animated.has(row.target),'control needs unrotated unit-scale Sprite without TRS animation');
            validateControl(row.control);
        }
    }
    return p;
}
export function sliceFor(table,owner){return table[0].uiV1?.slices.find(row=>row.target===owner._id)?.insets;}
export function validateTextureSlices(table,textures){
    for(const row of table[0].uiV1?.slices??[]){
        const n=table.find(n=>n._id===row.target);
        const s=n._components.map(r=>table[r.__id__]).find(c=>c.__type__==='cc.Sprite');
        const texture=textures.get(s._spriteFrame.__uuid__);require(texture,'missing sliced PNG');validateInsets(row.insets,texture.width,texture.height);
    }
    for(const row of table[0].uiV1?.flipbooks??[]){
        const n=table.find(n=>n._id===row.target);
        const s=n._components.map(r=>table[r.__id__]).find(c=>c.__type__==='cc.Sprite');
        const tex=textures.get(s._spriteFrame.__uuid__);require(tex,'missing atlas PNG');validateAtlas(row.atlas,tex.width,tex.height);
    }
}
export function validateAtlas(a,w,h){
    require(exact(a,['columns','rows','first','count','fps','looped'])&&Number.isInteger(a.columns)&&num(a.columns,1,64)&&Number.isInteger(a.rows)&&num(a.rows,1,64)&&Number.isInteger(a.first)&&num(a.first,0,4095)&&Number.isInteger(a.count)&&num(a.count,1,256)&&a.first+a.count<=a.columns*a.rows&&Number.isInteger(a.fps)&&num(a.fps,1,60)&&typeof a.looped==='boolean','invalid atlas');
    if(w!==undefined||h!==undefined)require(Number.isSafeInteger(w)&&w>0&&w%a.columns===0&&Number.isSafeInteger(h)&&h>0&&h%a.rows===0,'atlas grid does not divide PNG');
}
export function validateClip(r){require(exact(r,['x','y','w','h'])&&Object.values(r).every(n=>num(n,0,1))&&r.w>0&&r.h>0&&r.x+r.w<=1&&r.y+r.h<=1,'invalid Sprite clip');}
export function atlasUv(a,frame){
    const cell=a.first+frame,x=cell%a.columns,y=Math.floor(cell/a.columns);
    return [x/a.columns,(y+1)/a.rows,(x+1)/a.columns,y/a.rows];
}
// Clip each patch in the same local coordinate space as the Sprite bounds.
// Both UV axes may run backwards, so interpolate, never reorder them.
export function clipPatch(p,w,h,ax,ay,r){
    if(!r)return p;
    const [pw,ph,x,y]=p.geometry,[u0,v0,u1,v1]=p.uv;
    const left=Math.max(x,(r.x-ax)*w),bottom=Math.max(y,(r.y-ay)*h);
    const right=Math.min(x+pw,(r.x+r.w-ax)*w),top=Math.min(y+ph,(r.y+r.h-ay)*h);
    if(right-left<=1e-8||top-bottom<=1e-8)return null;
    const lerp=(a,b,t)=>a+(b-a)*t;
    return {geometry:[right-left,top-bottom,left,bottom],uv:[lerp(u0,u1,(left-x)/pw),lerp(v0,v1,(bottom-y)/ph),lerp(u0,u1,(right-x)/pw),lerp(v0,v1,(top-y)/ph)]};
}
export const ATLAS_SYSTEM='managed-editor-atlas-v1';
export function installAtlas(cc,scene,states){
    if(!states.size)return ()=>{};
    const system=new cc.System();
    system.update=dt=>{
        if(cc.director.getScene()!==scene||!Number.isFinite(dt)||dt<0)return;
        for(const state of states.values()){
            const a=state.atlas;let n=state.clock+dt*a.fps;
            state.clock=a.looped?n%a.count:Math.min(a.count-1,n);
            state.frame=Math.min(a.count-1,Math.floor(state.clock+1e-8));
        }
    };
    require(!cc.director.getSystem(ATLAS_SYSTEM),'duplicate atlas system');cc.director.registerSystem(ATLAS_SYSTEM,system,91);
    return ()=>cc.director.unregisterSystem(system);
}
// Destination borders scale proportionally if the region is smaller than
// both borders: center collapses, no negative or overlapping quads.
export function ninePatches(width,height,anchorX,anchorY,sourceWidth,sourceHeight,i){
    validateInsets(i,sourceWidth,sourceHeight);
    require(num(width,.001,4096)&&num(height,.001,4096)&&num(anchorX,0,1)&&num(anchorY,0,1),'destination geometry');
    const xs=Math.min(1,width/Math.max(1,i.left+i.right)),ys=Math.min(1,height/Math.max(1,i.bottom+i.top));
    const x=[0,i.left*xs,width-i.right*xs,width],y=[0,i.bottom*ys,height-i.top*ys,height];
    const u=[0,i.left/sourceWidth,1-i.right/sourceWidth,1],v=[1,1-i.bottom/sourceHeight,i.top/sourceHeight,0];
    const output=[];
    for(let row=0;row<3;row++)for(let col=0;col<3;col++){
        const w=x[col+1]-x[col],h=y[row+1]-y[row];if(w<=1e-8||h<=1e-8)continue;
        output.push({geometry:[w,h,x[col]-anchorX*width,y[row]-anchorY*height],uv:[u[col],v[row],u[col+1],v[row+1]]});
    }
    return output;
}
export function responsiveLayout(l,items,width,height,cx=0,cy=0){
    require(items.length>0&&num(width,.01,4096)&&num(height,.01,4096),'viewport');
    const mx=Math.min(l.margin.x,width*.45),my=Math.min(l.margin.y,height*.45);
    const iw=width-2*mx,ih=height-2*my;
    const cols=l.mode==='horizontal'?items.length:l.mode==='grid'?Math.min(l.columns,items.length):1;
    const rows=l.mode==='vertical'?items.length:l.mode==='grid'?Math.ceil(items.length/cols):1;
    const gx=cols>1?Math.min(l.gap,iw*.5/(cols-1)):0,gy=rows>1?Math.min(l.gap,ih*.5/(rows-1)):0;
    const cw=(iw-gx*(cols-1))/cols,ch=(ih-gy*(rows-1))/rows;
    return items.map((item,index)=>{
        const w=l.stretch[0]?cw:Math.min(item.width,cw),h=l.stretch[1]?ch:Math.min(item.height,ch);
        const col=l.mode==='anchor'?0:index%cols,row=l.mode==='anchor'?0:Math.floor(index/cols);
        const minX=cx-width/2+mx+col*(cw+gx)+(cw-w)*l.anchor.x;
        const minY=cy+height/2-my-row*(ch+gy)-ch+(ch-h)*l.anchor.y;
        return {width:w,height:h,x:minX+w*item.anchorX,y:minY+h*item.anchorY};
    });
}
export function installResponsive(cc,scene,camera,packet){
    if(!packet?.groups.length)return ()=>{};
    const nodes=new Map(scene.children.map(n=>[n.uuid,n]));
    const groups=packet.groups.map(g=>({layout:g.layout,items:g.targets.map(id=>{const node=nodes.get(id),ui=node?.getComponent(cc.UITransform);require(ui,'native target missing');return {node,ui,width:ui.width,height:ui.height,anchorX:ui.anchorX,anchorY:ui.anchorY};})}));
    const system=new cc.System();system.targetIds=new Set(packet.groups.flatMap(g=>g.targets));
    let last=null;
    system.update=()=>{
        if(cc.director.getScene()!==scene)return;
        const aspect=camera.camera.aspect;const height=Math.min(4096,2*camera.orthoHeight),width=Math.min(4096,height*aspect);
        const pos=camera.node.worldPosition;
        if(!num(width,.01,4096)||!num(height,.01,4096)||!Number.isFinite(pos.x)||!Number.isFinite(pos.y))return;
        const stamp=[width,height,pos.x,pos.y];if(last?.every((x,i)=>x===stamp[i]))return;last=stamp;
        for(const g of groups)responsiveLayout(g.layout,g.items,width,height,pos.x,pos.y).forEach((p,i)=>{const a=g.items[i];a.ui.setContentSize(p.width,p.height);a.node.setPosition(p.x,p.y,a.node.position.z);});
    };
    require(!cc.director.getSystem(UI_SYSTEM),'duplicate layout system');cc.director.registerSystem(UI_SYSTEM,system,90);system.update();
    return ()=>cc.director.unregisterSystem(system);
}

// Managed root-Sprite controls. Native Cocos input + actual camera projection,
// detached state; never instantiate a fake native Button or invoke user code.
export const CONTROL_SYSTEM='managed-editor-controls-v1';
export function validateControl(c){
    require(exact(c,['kind','enabled','tab_order','checked','value','step'])&&['button','toggle','slider'].includes(c.kind)&&typeof c.enabled==='boolean'&&typeof c.checked==='boolean'&&Number.isInteger(c.tab_order)&&num(c.tab_order,0,65535)&&Number.isInteger(c.value)&&num(c.value,0,100)&&Number.isInteger(c.step)&&num(c.step,1,100),'invalid control');
}
export function controlState(control,child,clip){
    return {control,child,clip,checked:control.checked,value:control.value,focused:false,pressed:false,activations:0,enabled:false};
}
export function controlTint(state,fill=false){
    if(!state)return [1,1,1,1];
    if(!state.enabled)return [.35,.35,.35,.8];
    if(state.pressed)return [.45,.9,1,1];
    if(state.control.kind==='slider'&&!fill)return [.36,.42,.48,1];
    if(state.focused)return state.control.kind==="toggle"&&state.checked?[.72,1,.50,1]:[1,.86,.44,1];
    if(state.checked&&state.control.kind==='toggle'||fill)return [.45,1,.72,1];
    return [1,1,1,1];
}
const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const inside=(p,r)=>p&&r&&p.x>=r.x0&&p.x<=r.x1&&p.y>=r.y0&&p.y<=r.y1;
const center=r=>({x:(r.x0+r.x1)/2,y:(r.y0+r.y1)/2});
// Projection callback supplies full and clipped live rectangles. This state
// machine is also used by the real native adapter (no parallel simulation).
export function controlRouter(states,project,emit){
    let focused=null,armed=null,shift=false;
    const ordered=[...states.values()].sort((a,b)=>a.control.tab_order-b.control.tab_order||a.child-b.child);
    const top=[...states.values()].reverse(); // original map follows Sprite painter order
    const usable=s=>s.control.enabled&&!!project(s);
    const cancel=()=>{if(armed)armed.pressed=false;armed=null;shift=false;};
    const focus=s=>{if(focused===s)return;if(focused)focused.focused=false;focused=s;if(s)s.focused=true;};
    const sync=()=>{for(const s of ordered)s.enabled=usable(s);if(focused&&!focused.enabled)focus(null);if(armed&&!armed.enabled)cancel();};
    const hit=p=>top.find(s=>s.enabled&&inside(p,project(s)?.clip))??null;
    const change=(s,v)=>{if(v===s.value)return;s.value=v;s.activations=Math.min(Number.MAX_SAFE_INTEGER,s.activations+1);emit(s,'managed-ui-change',s.value);};
    const activate=s=>{if(!s?.enabled)return;if(s.control.kind==='slider')return;
        if(s.control.kind==='toggle'){s.checked=!s.checked;emit(s,'managed-ui-change',s.checked);}
        s.activations=Math.min(Number.MAX_SAFE_INTEGER,s.activations+1);emit(s,'managed-ui-click',s.checked);
    };
    const drag=(s,p)=>{const r=project(s)?.full;if(!r||!p)return;const step=s.control.step;const raw=clamp((p.x-r.x0)/(r.x1-r.x0)*100,0,100);
        change(s,raw===100?100:clamp(Math.round(raw/step)*step,0,100));};
    const cycle=reverse=>{const list=ordered.filter(s=>s.enabled);if(!list.length){focus(null);return;}
        const at=list.indexOf(focused);focus(list[at<0?(reverse?list.length-1:0):(at+(reverse?-1:1)+list.length)%list.length]);};
    const directional=(dx,dy)=>{
        if(!focused){cycle(false);return;}
        const p=center(project(focused).clip);
        const candidates=ordered.filter(s=>s.enabled&&s!==focused).map(s=>{const q=center(project(s).clip),x=q.x-p.x,y=q.y-p.y;return {s,forward:x*dx+y*dy,side:Math.abs(x*dy-y*dx)};})
            .filter(c=>c.forward>1e-6).sort((a,b)=>(a.forward+a.side*2)-(b.forward+b.side*2)||a.s.control.tab_order-b.s.control.tab_order||a.s.child-b.s.child);
        if(candidates.length)focus(candidates[0].s);
    };
    return {
        sync,cancel,
        down(p){sync();cancel();const s=hit(p);focus(s);if(!s)return;armed=s;s.pressed=true;if(s.control.kind==='slider')drag(s,p);},
        move(p){sync();if(armed?.control.kind==='slider')drag(armed,p);},
        up(p){sync();const s=armed;if(!s)return;armed=null;s.pressed=false;if(s.control.kind==='slider'){drag(s,p);return;}if(hit(p)===s)activate(s);},
        key(code,down){sync();if(code===16||code===2000){shift=down;return;}if(!down)return;
            if(code===9){cycle(shift);return;}
            if(code===13||code===32){if(!focused)cycle(false);activate(focused);return;}
            if((code===37||code===39)&&focused?.control.kind==='slider'){change(focused,clamp(focused.value+(code===39?1:-1)*focused.control.step,0,100));return;}
            const dirs={37:[-1,0],38:[0,1],39:[1,0],40:[0,-1]};if(dirs[code])directional(...dirs[code]);
        },
        snapshot(){sync();return ordered.map(s=>({target:s.target,kind:s.control.kind,enabled:s.enabled,focused:s.focused,pressed:s.pressed,checked:s.checked,value:s.value,activations:s.activations}));}
    };
}
export function installControls(cc,scene,camera,states){
    if(!states.size)return ()=>{};
    for(const [id,state] of states){const owner=scene.children[state.child];require(owner?.uuid===id,'control owner identity');state.owner=owner;state.ui=owner.getComponent(cc.UITransform);require(state.ui,'control UITransform');state.target=id;}
    const canvas=cc.director.root.device.gl.canvas;
    const point=e=>{const l=e.getLocation(),r=canvas.getBoundingClientRect(),dpr=cc.screen.devicePixelRatio;return {x:l.x*camera.camera.width/(r.width*dpr),y:l.y*camera.camera.height/(r.height*dpr)};};
    const project=s=>{
        if(cc.director.getScene()!==scene||!s.owner.activeInHierarchy||!(s.owner.layer&camera.visibility))return null;
        const ui=s.ui,p=s.owner.worldPosition;
        const rect=r=>{const a=camera.worldToScreen(new cc.Vec3(p.x+(r.x-ui.anchorX)*ui.width,p.y+(r.y-ui.anchorY)*ui.height,p.z));
            const b=camera.worldToScreen(new cc.Vec3(p.x+(r.x+r.w-ui.anchorX)*ui.width,p.y+(r.y+r.h-ui.anchorY)*ui.height,p.z));
            const q={x0:Math.min(a.x,b.x),y0:Math.min(a.y,b.y),x1:Math.max(a.x,b.x),y1:Math.max(a.y,b.y)};
            if(!Object.values(q).every(Number.isFinite)||q.x0>=q.x1||q.y0>=q.y1)return null;return q;};
        const full=rect({x:0,y:0,w:1,h:1}),clipped=rect(s.clip??{x:0,y:0,w:1,h:1});
        if(!full||!clipped)return null;
        const clip={x0:Math.max(0,clipped.x0),y0:Math.max(0,clipped.y0),x1:Math.min(camera.camera.width,clipped.x1),y1:Math.min(camera.camera.height,clipped.y1)};
        return clip.x0<clip.x1&&clip.y0<clip.y1?{full,clip}:null;
    };
    const router=controlRouter(states,project,(s,event,value)=>s.owner.emit(event,value));
    const system=new cc.System();system.targetIds=new Set(states.keys());system.snapshot=router.snapshot;system.cancel=router.cancel;system.update=router.sync;
    require(!cc.director.getSystem(CONTROL_SYSTEM),'duplicate controls system');
    const listeners=[],on=(type,fn)=>{cc.input.on(type,fn);listeners.push(()=>cc.input.off(type,fn));};
    const running=()=>cc.director.getScene()===scene&&!cc.game.isPaused();
    try{
        on(cc.Input.EventType.MOUSE_DOWN,e=>{if(running()&&e.getButton()===0)router.down(point(e));});
        on(cc.Input.EventType.MOUSE_MOVE,e=>{if(running())router.move(point(e));});
        on(cc.Input.EventType.MOUSE_UP,e=>{if(running()&&e.getButton()===0)router.up(point(e));});
        on(cc.Input.EventType.KEY_DOWN,e=>{if(running())router.key(e.keyCode,true);});
        on(cc.Input.EventType.KEY_UP,e=>{if(running())router.key(e.keyCode,false);});
        globalThis.addEventListener('blur',router.cancel);
        cc.director.registerSystem(CONTROL_SYSTEM,system,92);router.sync();
    }catch(error){for(const off of listeners)off();globalThis.removeEventListener('blur',router.cancel);throw error;}
    return ()=>{router.cancel();for(const off of listeners)off();globalThis.removeEventListener('blur',router.cancel);cc.director.unregisterSystem(system);};
}
