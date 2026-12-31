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
    require(exact(p,['version','groups','slices',...['flipbooks','clips','controls','panels','texts','language','locale_switches','particles'].filter(k=>Object.hasOwn(p,k))])&&p.version===1&&Array.isArray(p.groups)&&p.groups.length<=32&&Array.isArray(p.slices)&&p.slices.length<=64,'schema/budget');
    const nodes=new Map(),used=new Set(),slices=new Map(),animated=new Set(table[0].animationV1?.clips.flatMap(c=>c.tracks.map(t=>t.target))??[]);
    for(const n of table){if(n?.__type__==='cc.Node'&&typeof n._id==='string'){require(!nodes.has(n._id),'duplicate UUID');nodes.set(n._id,n);}}
    const sprite=(id)=>{const n=nodes.get(id);require(n?._active&&panelParent(table,table.indexOf(n)),'Sprite target must be root or explicit Panel child');const c=n._components.map(r=>table[r.__id__]);const s=c.find(c=>c.__type__==='cc.Sprite'),ui=c.find(c=>c.__type__==='cc.UITransform');require(s&&ui,'missing Sprite/UITransform');return {n,s,ui};};
    if(p.groups.length||p.controls?.length||p.panels?.length){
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
    if(Object.hasOwn(p,'panels')){
        require(Array.isArray(p.panels)&&p.panels.length<=32,'panel budget');
        if(p.panels.length)require(!Object.hasOwn(table[0],'renderObjectsV1')&&!Object.hasOwn(table[0],'renderObjectsV2'),'panels require base Sprite pass');
        const seen=new Set(),panelIds=new Set(p.panels.map(row=>row?.target));
        for(const row of p.panels){
            require(exact(row,['target','panel'])&&!seen.has(row.target),'duplicate Panel');seen.add(row.target);validatePanel(row.panel);
            const n=nodes.get(row.target);
            require(n?._active&&unit(n)&&Array.isArray(n._components)&&!n._components.length&&Array.isArray(n._children)&&panelParent(table,table.indexOf(n))&&!animated.has(row.target),'Panel owner');
            const childIds=new Set();
            for(const ref of n._children){
                const c=table[ref?.__id__];require(c?.__type__==='cc.Node'&&c._active&&unit(c)&&typeof c._id==='string'&&!childIds.has(c._id)&&!animated.has(c._id)&&c._parent?.__id__===table.indexOf(n),'Panel child');childIds.add(c._id);
                if(!panelIds.has(c._id)){sprite(c._id);require((c._children??[]).length===0,'Panel Sprite leaf');}
            }
        }
    }
    const textRows=Object.hasOwn(p,'texts')?p.texts:[];const switches=Object.hasOwn(p,'locale_switches')?p.locale_switches:[];
    const language=Object.hasOwn(p,'language')?p.language:'en';
    require(validLanguage(language)&&Array.isArray(textRows)&&textRows.length<=16&&Array.isArray(switches)&&switches.length<=32,'text/locale budget');
    const textMap=new Map(),controlMap=new Map((p.controls??[]).map(row=>[row.target,row.control]));
    if(textRows.length)require(!Object.hasOwn(table[0],'renderObjectsV1')&&!Object.hasOwn(table[0],'renderObjectsV2'),'text requires base Sprite pass');
    for(const row of textRows){
        require(exact(row,['target','text'])&&!textMap.has(row.target),'duplicate text');
        const {s}=sprite(row.target);require(s._type===0&&!slices.has(row.target)&&!(p.flipbooks??[]).some(a=>a.target===row.target),'text requires SIMPLE carrier');
        validateText(row.text);require((row.text.kind==='input')===(controlMap.get(row.target)?.kind==='text_input'),'text control binding');textMap.set(row.target,row.text);
    }
    for(const [id,c] of controlMap)if(c.kind==='text_input')require(textMap.get(id)?.kind==='input','missing text input');
    const switchIds=new Set();
    for(const row of switches){
        require(exact(row,['target','language'])&&!switchIds.has(row.target)&&validLanguage(row.language)&&controlMap.get(row.target)?.kind==='button'&&[...textMap.values()].some(t=>Object.hasOwn(t.translations,row.language)),'locale switch');switchIds.add(row.target);
    }
    const emitters=p.particles??[];require(Array.isArray(emitters)&&emitters.length<=8,'particle budget');
    const emitterIds=new Set();let capacity=0;
    for(const row of emitters){
        require(exact(row,['target','emitter'])&&!emitterIds.has(row.target),'duplicate Particle emitter');emitterIds.add(row.target);
        const {n,s}=sprite(row.target);require(n._parent?.__id__===1&&s._type===0&&!used.has(row.target)&&!slices.has(row.target)&&!controlMap.has(row.target)&&!textMap.has(row.target)&&!(p.flipbooks??[]).some(a=>a.target===row.target)&&!(p.clips??[]).some(a=>a.target===row.target),'Particle carrier needs independent root SIMPLE Sprite');
        validateEmitter(row.emitter);capacity+=row.emitter.capacity;
    }
    require(capacity<=256,'aggregate Particle capacity');
    return p;
}
export function panelParent(table,id){
    if(id<2)return false;
    const rows=table[0]?.uiV1?.panels;
    const ids=new Set(Array.isArray(rows)?rows.map(r=>r?.target):[]);
    const seen=new Set();
    for(let depth=0;depth<=8;depth++){
        if(seen.has(id))return false;seen.add(id);
        const n=table[id],p=n?._parent?.__id__,parent=table[p];
        if(!Number.isInteger(p)||Object.keys(n._parent).length!==1||!Array.isArray(parent?._children)||parent._children.filter(r=>r?.__id__===id).length!==1||!parent._children.some(r=>r?.__id__===id&&Object.keys(r).length===1))return false;
        if(p===1)return true;
        if(!ids.has(parent._id)||!parent._active)return false;
        id=p;
    }return false;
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
    require(exact(c,['kind','enabled','tab_order','checked','value','step'])&&['button','toggle','slider','text_input'].includes(c.kind)&&typeof c.enabled==='boolean'&&typeof c.checked==='boolean'&&Number.isInteger(c.tab_order)&&num(c.tab_order,0,65535)&&Number.isInteger(c.value)&&num(c.value,0,100)&&Number.isInteger(c.step)&&num(c.step,1,100),'invalid control');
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
export function controlRouter(states,project,emit,onFocus=()=>{}){
    let focused=null,armed=null,shift=false;
    const ordered=[...states.values()].sort((a,b)=>a.control.tab_order-b.control.tab_order||a.child-b.child);
    const top=[...states.values()].reverse(); // original map follows Sprite painter order
    const usable=s=>s.control.enabled&&!!project(s);
    const cancel=()=>{if(armed)armed.pressed=false;armed=null;shift=false;};
    const focus=s=>{if(focused===s){onFocus(s);return;}if(focused)focused.focused=false;focused=s;if(s)s.focused=true;onFocus(s);};
    const sync=()=>{for(const s of ordered)s.enabled=usable(s);if(focused&&!focused.enabled)focus(null);if(armed&&!armed.enabled)cancel();};
    const hit=p=>top.find(s=>s.enabled&&inside(p,project(s)?.clip))??null;
    const change=(s,v)=>{if(v===s.value)return;s.value=v;s.activations=Math.min(Number.MAX_SAFE_INTEGER,s.activations+1);emit(s,'managed-ui-change',s.value);};
    const activate=s=>{if(!s?.enabled)return;if(s.control.kind==='slider'||s.control.kind==='text_input')return;
        if(s.control.kind==='toggle'){s.checked=!s.checked;emit(s,'managed-ui-change',s.checked);}
        s.activations=Math.min(Number.MAX_SAFE_INTEGER,s.activations+1);emit(s,'managed-ui-click',s.checked);
    };
    const drag=(s,p)=>{const r=project(s)?.full;if(!r||!p)return;const step=s.control.step;const raw=clamp((p.x-r.x0)/(r.x1-r.x0)*100,0,100);
        change(s,raw===100?100:clamp(Math.round(raw/step)*step,0,100));};
    const cycle=reverse=>{const list=ordered.filter(s=>s.enabled);if(!list.length){focus(null);return;}
        const at=list.indexOf(focused);focus(list[at<0?(reverse?list.length-1:0):(at+(reverse?-1:1)+list.length)%list.length]);};
    const directional=(dx,dy)=>{
        if(!focused)return;
        const p=center(project(focused).clip);
        const candidates=ordered.filter(s=>s.enabled&&s!==focused).map(s=>{const q=center(project(s).clip),x=q.x-p.x,y=q.y-p.y;return {s,forward:x*dx+y*dy,side:Math.abs(x*dy-y*dx)};})
            .filter(c=>c.forward>1e-6).sort((a,b)=>(a.forward+a.side*2)-(b.forward+b.side*2)||a.s.control.tab_order-b.s.control.tab_order||a.s.child-b.s.child);
        if(candidates.length)focus(candidates[0].s);
    };
    return {
        sync,cancel,blur(){cancel();focus(null);},
        down(p){sync();cancel();const s=hit(p);focus(s);if(!s)return;armed=s;s.pressed=true;if(s.control.kind==='slider')drag(s,p);},
        move(p){sync();if(armed?.control.kind==='slider')drag(armed,p);},
        up(p){sync();const s=armed;if(!s)return;armed=null;s.pressed=false;if(s.control.kind==='slider'){drag(s,p);return;}if(hit(p)===s){if(s.control.kind==="text_input")onFocus(s);else activate(s);}},
        key(code,down){sync();if(code===16||code===2000){shift=down;return;}if(!down)return;
            if(code===9){cycle(shift);return;}
            if(code===13||code===32){activate(focused);return;}
            if((code===37||code===39)&&focused?.control.kind==='slider'){change(focused,clamp(focused.value+(code===39?1:-1)*focused.control.step,0,100));return;}
            const dirs={37:[-1,0],38:[0,1],39:[1,0],40:[0,-1]};if(dirs[code])directional(...dirs[code]);
        },
        snapshot(){sync();return ordered.map(s=>({target:s.target,kind:s.control.kind,enabled:s.enabled,focused:s.focused,pressed:s.pressed,checked:s.checked,value:s.value,activations:s.activations}));}
    };
}
export function installControls(cc,scene,camera,states,panels=new Map()){
    if(!states.size)return ()=>{};
    for(const [id,state] of states){const owner=nativeNodes(scene).get(id);require(owner?.uuid===id,'control owner identity');state.owner=owner;state.ui=owner.getComponent(cc.UITransform);require(state.ui,'control UITransform');state.target=id;}
    const canvas=cc.director.root.device.gl.canvas;
    const point=e=>{const l=e.getLocation(),r=canvas.getBoundingClientRect(),dpr=cc.screen.devicePixelRatio;return {x:l.x*camera.camera.width/(r.width*dpr),y:l.y*camera.camera.height/(r.height*dpr)};};
    const project=s=>{
        if(cc.director.getScene()!==scene||!s.owner.activeInHierarchy||!(s.owner.layer&camera.visibility))return null;
        const ui=s.ui,p=s.owner.worldPosition;
        const rect=r=>{const a=camera.worldToScreen(new cc.Vec3(p.x+(r.x-ui.anchorX)*ui.width,p.y+(r.y-ui.anchorY)*ui.height,p.z));
            const b=camera.worldToScreen(new cc.Vec3(p.x+(r.x+r.w-ui.anchorX)*ui.width,p.y+(r.y+r.h-ui.anchorY)*ui.height,p.z));
            const q={x0:Math.min(a.x,b.x),y0:Math.min(a.y,b.y),x1:Math.max(a.x,b.x),y1:Math.max(a.y,b.y)};
            if(!Object.values(q).every(Number.isFinite)||q.x0>=q.x1||q.y0>=q.y1)return null;return q;};
        const full=rect({x:0,y:0,w:1,h:1}),clipped=rect(effectiveClip(s.owner,s.ui,s.clip,panels)??{x:0,y:0,w:1,h:1});
        if(!full||!clipped)return null;
        const clip={x0:Math.max(0,clipped.x0),y0:Math.max(0,clipped.y0),x1:Math.min(camera.camera.width,clipped.x1),y1:Math.min(camera.camera.height,clipped.y1)};
        return clip.x0<clip.x1&&clip.y0<clip.y1?{full,clip}:null;
    };
    let router;
    const textSystem=()=>cc.director.getSystem(TEXT_SYSTEM);
    router=controlRouter(states,project,(s,event,value)=>{s.owner.emit(event,value);if(event==='managed-ui-click')textSystem()?.switchByButton(s.target);},s=>textSystem()?.focusControl(s?.target??null,router));
    const system=new cc.System();system.targetIds=new Set(states.keys());system.snapshot=router.snapshot;system.cancel=()=>{router.blur();};system.update=router.sync;
    require(!cc.director.getSystem(CONTROL_SYSTEM),'duplicate controls system');
    const listeners=[],on=(type,fn)=>{cc.input.on(type,fn);listeners.push(()=>cc.input.off(type,fn));};
    const running=()=>cc.director.getScene()===scene&&!cc.game.isPaused();
    try{
        on(cc.Input.EventType.MOUSE_DOWN,e=>{if(running()&&e.getButton()===0)router.down(point(e));});
        on(cc.Input.EventType.MOUSE_MOVE,e=>{if(running())router.move(point(e));});
        on(cc.Input.EventType.MOUSE_UP,e=>{if(running()&&e.getButton()===0)router.up(point(e));});
        on(cc.Input.EventType.KEY_DOWN,e=>{if(running())router.key(e.keyCode,true);});
        on(cc.Input.EventType.KEY_UP,e=>{if(running())router.key(e.keyCode,false);});
        globalThis.addEventListener('blur',router.blur);
        cc.director.registerSystem(CONTROL_SYSTEM,system,92);router.sync();
    }catch(error){for(const off of listeners)off();globalThis.removeEventListener('blur',router.blur);throw error;}
    return ()=>{router.blur();for(const off of listeners)off();globalThis.removeEventListener('blur',router.blur);cc.director.unregisterSystem(system);};
}

// Nested native Node panels; clipping is geometric, never a shared GL scissor.
export const PANEL_SYSTEM='managed-editor-panels-v1';
export function validatePanel(p){
    require(exact(p,['width','height','content_height','offset','step'])&&num(p.width,1,4096)&&num(p.height,1,4096)&&num(p.content_height,p.height,8192)&&num(p.offset,0,p.content_height-p.height)&&num(p.step,1,1024),'invalid Panel dimensions');
}
export function nativeNodes(scene){
    const result=new Map(),stack=[scene];let visited=0;
    while(stack.length){const node=stack.pop();require(++visited<=1024,'native UI hierarchy budget');if(typeof node.uuid==='string'){require(!result.has(node.uuid),'duplicate native UI identity');result.set(node.uuid,node);}for(let i=node.children.length-1;i>=0;i--)stack.push(node.children[i]);}
    return result;
}
export function panelBounds(state){
    const p=state.node.worldPosition,{width,height}=state.spec;
    return {x0:p.x-width/2,y0:p.y-height/2,x1:p.x+width/2,y1:p.y+height/2};
}
export function intersectRect(a,b){return {x0:Math.max(a.x0,b.x0),y0:Math.max(a.y0,b.y0),x1:Math.min(a.x1,b.x1),y1:Math.min(a.y1,b.y1)};}
const positiveRect=r=>r.x1>r.x0&&r.y1>r.y0;
export function visiblePanelBounds(state,panels){
    let r=panelBounds(state);
    for(let p=state.node.parent;p&&panels.has(p.uuid);p=p.parent)r=intersectRect(r,panelBounds(panels.get(p.uuid)));
    return positiveRect(r)?r:null;
}
export function effectiveClip(owner,ui,clip,panels){
    if(!panels.has(owner.parent?.uuid))return clip;
    const pos=owner.worldPosition,x=pos.x-ui.anchorX*ui.width,y=pos.y-ui.anchorY*ui.height;
    const local=clip??{x:0,y:0,w:1,h:1};
    let bounds={x0:x+local.x*ui.width,y0:y+local.y*ui.height,x1:x+(local.x+local.w)*ui.width,y1:y+(local.y+local.h)*ui.height};
    for(let p=owner.parent;p&&panels.has(p.uuid);p=p.parent)bounds=intersectRect(bounds,panelBounds(panels.get(p.uuid)));
    if(!positiveRect(bounds))return {x:0,y:0,w:0,h:0};
    return {x:(bounds.x0-x)/ui.width,y:(bounds.y0-y)/ui.height,w:(bounds.x1-bounds.x0)/ui.width,h:(bounds.y1-bounds.y0)/ui.height};
}
export function scrollPanel(state,delta){
    if(!Number.isFinite(delta)||delta===0)return false;
    const next=clamp(state.offset+Math.sign(delta)*state.spec.step,0,state.spec.content_height-state.spec.height);
    if(next===state.offset)return false;state.offset=next;
    for(const {node,xyz} of state.children)node.setPosition(xyz[0],xyz[1]+state.offset,xyz[2]);return true;
}
export function installPanels(cc,scene,camera,panels){
    if(!panels.size)return ()=>{};
    const index=nativeNodes(scene),locked=new Set();
    for(const [id,state] of panels){
        state.node=index.get(id);require(state.node,'native Panel UUID missing');state.offset=state.spec.offset;
        state.children=state.node.children.map(node=>({node,xyz:[node.position.x,node.position.y,node.position.z]}));
        locked.add(id);for(const {node,xyz} of state.children){locked.add(node.uuid);node.setPosition(xyz[0],xyz[1]+state.offset,xyz[2]);}
        let depth=0;for(let p=state.node.parent;p;p=p.parent)depth++;state.depth=depth;
    }
    const system=new cc.System();system.targetIds=locked;system.snapshot=()=>[...panels].map(([target,s])=>({target,offset:s.offset,maximum:s.spec.content_height-s.spec.height}));
    require(!cc.director.getSystem(PANEL_SYSTEM),'duplicate Panel system');
    const canvas=cc.director.root.device.gl.canvas;
    const order=new Map([...index.keys()].map((id,i)=>[id,i]));
    const ordered=[...panels.values()].sort((a,b)=>b.depth-a.depth||order.get(b.node.uuid)-order.get(a.node.uuid));
    const wheel=e=>{
        if(cc.director.getScene()!==scene||cc.game.isPaused())return;
        const l=e.getLocation(),r=canvas.getBoundingClientRect(),dpr=cc.screen.devicePixelRatio;
        const point={x:l.x*camera.camera.width/(r.width*dpr),y:l.y*camera.camera.height/(r.height*dpr)};
        for(const s of ordered){
            if(!s.node.activeInHierarchy)continue;
            const b=visiblePanelBounds(s,panels);if(!b)continue;
            const a=camera.worldToScreen(new cc.Vec3(b.x0,b.y0,s.node.worldPosition.z)),z=camera.worldToScreen(new cc.Vec3(b.x1,b.y1,s.node.worldPosition.z));
            const rect={x0:Math.min(a.x,z.x),y0:Math.min(a.y,z.y),x1:Math.max(a.x,z.x),y1:Math.max(a.y,z.y)};
            if(inside(point,rect)&&scrollPanel(s,-e.getScrollY())){cc.director.getSystem(CONTROL_SYSTEM)?.cancel();break;}
        }
    };
    cc.input.on(cc.Input.EventType.MOUSE_WHEEL,wheel);try{cc.director.registerSystem(PANEL_SYSTEM,system,89);}catch(error){cc.input.off(cc.Input.EventType.MOUSE_WHEEL,wheel);throw error;}
    return ()=>{cc.input.off(cc.Input.EventType.MOUSE_WHEEL,wheel);cc.director.unregisterSystem(system);};
}

// Text is a managed raster, not a fake cc.Label. No remote font fetch or
// arbitrary font URL. Generic system fallback is left to the browser.
export const TEXT_SYSTEM='managed-editor-text-v1';
export const fontStack=Object.freeze({
    sans:'"Segoe UI", Arial, "Noto Sans", sans-serif',
    serif:'"Times New Roman", Georgia, "Noto Serif", serif',
    mono:'Consolas, "Courier New", "Noto Sans Mono", monospace'
});
const validLanguage=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(s);
const scalars=s=>Array.from(s);
const cleanText=(s,n)=>scalars(s).filter(c=>!/[\u0000-\u001f\u007f-\u009f]/u.test(c)&&!(/^[\ud800-\udfff]$/u.test(c))).slice(0,n).join('');
const validText=(s,multi,n)=>typeof s==='string'&&scalars(s).length<=n&&new TextEncoder().encode(s).length<=4096&&scalars(s).every(c=>!(/^[\ud800-\udfff]$/u.test(c))&&(!/[\u0000-\u001f\u007f-\u009f]/u.test(c)||(multi&&(c==='\n'||c==='\t'))));
export function validateText(t){
    require(exact(t,['kind','value','placeholder','font_size','family','align','wrap','max_chars','translations'])&&['label','input'].includes(t.kind)&&Number.isInteger(t.font_size)&&num(t.font_size,8,256)&&Object.hasOwn(fontStack,t.family)&&Number.isInteger(t.align)&&num(t.align,0,2)&&typeof t.wrap==='boolean'&&Number.isInteger(t.max_chars)&&num(t.max_chars,1,256),'invalid text style');
    const multi=t.kind==='label';require(validText(t.value,multi,multi?1024:t.max_chars)&&validText(t.placeholder,false,256)&&t.translations&&typeof t.translations==='object'&&!Array.isArray(t.translations)&&Object.keys(t.translations).length<=16&&(multi||(!t.wrap&&!Object.keys(t.translations).length))&&Object.entries(t.translations).every(([k,v])=>validLanguage(k)&&validText(v,true,1024)),'invalid text content');
}
export function localized(t,lang){return Object.hasOwn(t.translations,lang)?t.translations[lang]:t.value;}
export function textLines(text,wrap,width,measure){
    const out=[];
    for(const paragraph of text.split('\n')){
        if(!wrap){out.push(paragraph);continue;}
        let line='';
        for(const char of scalars(paragraph)){if(line&&measure(line+char)>width){out.push(line);line=char;}else line+=char;}
        out.push(line);
    }return out;
}
export function textState(spec){return {spec,value:spec.value,display:spec.value,focused:false,composing:false,submits:0,selection_start:0,selection_end:0};}
function updateTextTexture(cc,state){
    const ui=state.ui,scale=Math.min(1,512/Math.max(ui.width,ui.height)),w=Math.max(1,Math.ceil(ui.width*scale)),h=Math.max(1,Math.ceil(ui.height*scale));
    const s=state.spec,display=state.display||((s.kind==='input')?s.placeholder:'');
    const stamp=JSON.stringify([w,h,display,state.focused,state.composing,state.selection_start,state.selection_end,state.visual_selection,state.display.length]);
    if(state.stamp===stamp)return;state.stamp=stamp;
    if(state.canvas.width!==w||state.canvas.height!==h||!state.texture){state.canvas.width=w;state.canvas.height=h;state.texture??=new cc.Texture2D();state.texture.reset({width:w,height:h});}
    const g=state.canvas.getContext('2d',{willReadFrequently:true});g.clearRect(0,0,w,h);const size=Math.max(1,s.font_size*scale),pad=Math.min(5*scale,w/4),lineH=size*1.2;
    g.font=size+'px '+fontStack[s.family];g.textBaseline='middle';g.fillStyle='#ffffff';g.globalAlpha=(!state.display&&s.kind==='input')?.5:1;
    const lines=textLines(display,s.wrap,w-pad*2,x=>g.measureText(x).width);
    const count=Math.max(1,Math.floor(h/lineH)),visible=lines.slice(0,count);
    const top=(h-visible.length*lineH)/2+lineH/2;
    const xFor=line=>s.align===1?(w-g.measureText(line).width)/2:s.align===2?w-pad-g.measureText(line).width:pad;
    let shift=0;
    if(s.kind==='input'&&state.focused){const caret=g.measureText(state.display.slice(0,state.visual_selection??state.selection_end)).width;shift=Math.max(0,xFor(display)+caret-(w-pad-1));}
    for(let i=0;i<visible.length;i++)g.fillText(visible[i],xFor(visible[i])-shift,top+i*lineH);
    g.globalAlpha=1;
    if(s.kind==='input'&&state.focused){
        const cx=clamp(xFor(display)+g.measureText(state.display.slice(0,state.visual_selection??state.selection_end)).width-shift,pad,w-pad);
        g.fillRect(Math.floor(cx),Math.max(0,(h-size)/2),Math.max(1,Math.round(scale)),Math.min(h,size));
        if(state.composing)g.fillRect(pad,Math.max(0,h-2),Math.max(1,w-pad*2),1);
    }
    const bytes=g.getImageData(0,0,w,h).data;state.texture.uploadData(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength));
}
export function installTexts(cc,scene,states,initialLanguage,switches){
    if(!states.size)return ()=>{};
    const index=nativeNodes(scene),canvas=cc.director.root.device.gl.canvas;
    let language=initialLanguage??'en',focused=null,activeRouter=null;
    const input=[...states.values()].some(s=>s.spec.kind==='input')?document.createElement('input'):null;
    for(const [id,s] of states){s.owner=index.get(id);require(s.owner,'native text identity');s.ui=s.owner.getComponent(cc.UITransform);require(s.ui,'native text UITransform');s.canvas=document.createElement('canvas');s.canvas.width=0;s.canvas.height=0;s.value=s.spec.kind==='label'?localized(s.spec,language):s.spec.value;s.display=s.value;}
    const running=()=>cc.director.getScene()===scene&&!cc.game.isPaused();
    const syncSelection=()=>{if(!focused||!input)return;focused.visual_selection=input.selectionEnd??0;focused.selection_start=Math.min(focused.value.length,input.selectionStart??0);focused.selection_end=Math.min(focused.value.length,input.selectionEnd??0);};
    const commit=()=>{
        if(!focused||!input)return;const next=cleanText(input.value,focused.spec.max_chars);
        if(input.value!==next)input.value=next;
        const changed=focused.value!==next;focused.value=next;focused.display=next;focused.composing=false;syncSelection();
        if(changed)focused.owner.emit('managed-ui-text-change',next);
    };
    const cancel=()=>{
        if(focused&&input){input.value=focused.value;focused.display=focused.value;focused.composing=false;focused.focused=false;syncSelection();}
        focused=null;if(input&&document.activeElement===input)canvas.focus({preventScroll:true});
    };
    const focusControl=(id,router)=>{
        activeRouter=router;const next=states.get(id);
        if(next?.spec.kind!=='input'){cancel();return;}
        if(next===focused&&document.activeElement===input)return;
        cancel();focused=next;next.focused=true;input.maxLength=next.spec.max_chars*2;input.value=next.value;input.focus({preventScroll:true});input.setSelectionRange(input.value.length,input.value.length);syncSelection();
    };
    const switchByButton=id=>{const lang=switches.get(id);if(!lang||lang===language)return;language=lang;for(const state of states.values())if(state.spec.kind==='label'){state.value=localized(state.spec,language);state.display=state.value;}};
    const listeners=[],on=(type,fn)=>{input.addEventListener(type,fn);listeners.push(()=>input.removeEventListener(type,fn));};
    if(input){
        input.type='text';input.autocomplete='off';input.spellcheck=false;input.setAttribute('aria-label','Managed Game text input');
        Object.assign(input.style,{position:'fixed',left:'0px',top:'0px',width:'1px',height:'1px',opacity:'0',pointerEvents:'none'});document.body.appendChild(input);
        on('compositionstart',()=>{if(focused&&running())focused.composing=true;});
        on('input',e=>{if(!focused||!running())return;if(e.isComposing||focused.composing){focused.display=cleanText(input.value,focused.spec.max_chars);syncSelection();}else commit();});
        on('compositionend',()=>{if(focused&&running())commit();});
        on('select',syncSelection);
        on('keydown',e=>{
            if(!focused||!running())return;
            if(e.key==='Tab'){e.preventDefault();activeRouter?.key(16,e.shiftKey);activeRouter?.key(9,true);activeRouter?.key(16,false);}
            else if(e.key==='Enter'&&!e.isComposing&&!focused.composing){e.preventDefault();commit();if(focused){focused.submits=Math.min(Number.MAX_SAFE_INTEGER,focused.submits+1);focused.owner.emit('managed-ui-text-submit',focused.value);}}
            else if(e.key==='Escape'){e.preventDefault();if(activeRouter?.blur)activeRouter.blur();else cancel();}
        });
        on('blur',()=>{if(focused){focused.display=focused.value;focused.composing=false;focused.focused=false;focused=null;}});
    }
    const system=new cc.System();system.targetIds=new Set(states.keys());system.focusControl=focusControl;system.cancel=cancel;system.switchByButton=switchByButton;
    system.canReceive=()=>!!focused&&running()&&document.activeElement===input;
    system.locale=()=>language;system.snapshot=()=>[...states].map(([target,s])=>({target,kind:s.spec.kind,value:s.value,focused:s.focused,composing:s.composing,submits:s.submits,selection_start:s.selection_start,selection_end:s.selection_end}));
    system.update=()=>{if(focused)syncSelection();for(const s of states.values())updateTextTexture(cc,s);};
    require(!cc.director.getSystem(TEXT_SYSTEM),'duplicate text system');
    const dispose=()=>{cancel();for(const off of listeners)off();input?.remove();for(const s of states.values())s.texture?.destroy();};
    try{system.update();cc.director.registerSystem(TEXT_SYSTEM,system,93);}catch(error){dispose();throw error;}
    return ()=>{dispose();cc.director.unregisterSystem(system);};
}

// CPU emitter state is isolated from authored Node/Scene data. Each fixed step
// consumes only the native Director's dt; rendering never advances simulation.
export const PARTICLE_SYSTEM='managed-editor-particles-v1';
const emitterKeys=['seed','capacity','rate','burst','lifetime','looped','radius','direction','spread','speed_min','speed_max','gravity','size_start','size_end','color_start','color_end'];
const rgba=c=>exact(c,['r','g','b','a'])&&Object.values(c).every(v=>Number.isInteger(v)&&num(v,0,255));
export function validateEmitter(p){
    require(exact(p,emitterKeys)&&Number.isInteger(p.seed)&&num(p.seed,0,0xffffffff)&&Number.isInteger(p.capacity)&&num(p.capacity,1,64)&&Number.isInteger(p.burst)&&num(p.burst,0,p.capacity)&&num(p.rate,0,120)&&num(p.lifetime,.1,10)&&typeof p.looped==='boolean'&&num(p.radius,0,500)&&num(p.direction,-360,360)&&num(p.spread,0,360)&&num(p.speed_min,0,500)&&num(p.speed_max,p.speed_min,500)&&num(p.gravity,-500,500)&&num(p.size_start,.1,256)&&num(p.size_end,0,256)&&rgba(p.color_start)&&rgba(p.color_end),'invalid CPU Particle recipe');
}
export function emitterState(spec){
    validateEmitter(spec);
    const s={spec,particles:[],rng:spec.seed>>>0,carry:0,rateCarry:0,emitted:0,dropped:0,steps:0};
    spawn(s,spec.burst);return s;
}
function rand(s){s.rng=(Math.imul(s.rng,1664525)+1013904223)>>>0;return s.rng/4294967296;}
function spawn(s,n){
    const p=s.spec;
    for(let i=0;i<n;i++){
        if(s.particles.length>=p.capacity){s.dropped=Math.min(Number.MAX_SAFE_INTEGER,s.dropped+1);continue;}
        const angle=(p.direction+(rand(s)-.5)*p.spread)*Math.PI/180;
        const speed=p.speed_min+rand(s)*(p.speed_max-p.speed_min);
        const disk=rand(s)*Math.PI*2,radius=Math.sqrt(rand(s))*p.radius;
        s.particles.push({x:Math.cos(disk)*radius,y:Math.sin(disk)*radius,vx:Math.cos(angle)*speed,vy:Math.sin(angle)*speed,age:0});
        s.emitted=Math.min(Number.MAX_SAFE_INTEGER,s.emitted+1);
    }
}
export function advanceEmitter(s,dt){
    if(!Number.isFinite(dt)||dt<0)return;
    const step=1/60,p=s.spec;
    s.carry+=Math.min(dt,.25);
    for(let i=0;i<16&&s.carry+1e-10>=step;i++){
        s.carry=Math.max(0,s.carry-step);s.steps=Math.min(Number.MAX_SAFE_INTEGER,s.steps+1);
        for(const particle of s.particles){particle.age+=step;particle.vy+=p.gravity*step;particle.x+=particle.vx*step;particle.y+=particle.vy*step;}
        s.particles=s.particles.filter(b=>b.age+1e-10<p.lifetime);
        if(p.looped){s.rateCarry+=p.rate*step;const n=Math.floor(s.rateCarry+1e-10);s.rateCarry=Math.max(0,s.rateCarry-n);spawn(s,n);}
    }
}
export function particlePatches(s){
    const p=s.spec;
    return s.particles.map(b=>{
        const t=Math.min(1,b.age/p.lifetime),lerp=(a,c)=>a+(c-a)*t,size=lerp(p.size_start,p.size_end);
        return {geometry:[size,size,b.x-size/2,b.y-size/2],uv:[0,1,1,0],
            tint:['r','g','b','a'].map(k=>lerp(p.color_start[k],p.color_end[k])/255)};
    }).filter(b=>b.geometry[0]>0&&b.tint[3]>0);
}
export function installParticles(cc,scene,states){
    if(!states.size)return ()=>{};
    const nodes=nativeNodes(scene),system=new cc.System();
    for(const id of states.keys())require(nodes.has(id),'missing native Particle owner');
    system.targetIds=new Set(states.keys());
    system.update=dt=>{if(cc.director.getScene()===scene)for(const [id,s] of states)if(nodes.get(id).activeInHierarchy)advanceEmitter(s,dt);};
    system.snapshot=()=>[...states].map(([target,s])=>({target,alive:s.particles.length,capacity:s.spec.capacity,emitted:s.emitted,dropped:s.dropped,steps:s.steps}));
    require(!cc.director.getSystem(PARTICLE_SYSTEM),'duplicate particle system');cc.director.registerSystem(PARTICLE_SYSTEM,system,92);
    return ()=>cc.director.unregisterSystem(system);
}
