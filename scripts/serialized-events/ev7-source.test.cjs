'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const map=require('../../engine-features/ev7-legacy-events.json'),schemas=require('../../engine-features/ev4-builtins.json');
test('EV7 every audited EventHandler list has matching typed host field, guarded legacy dispatch and no unreviewed source list',()=>{
 const file={'cc.Button':'ui/button.ts','cc.Toggle':'ui/toggle.ts','cc.Slider':'ui/slider.ts','cc.ScrollView':'ui/scroll-view.ts','cc.PageView':'ui/page-view.ts','cc.EditBox':'ui/editbox/edit-box.ts','cc.ToggleContainer':'ui/toggle-container.ts','cc.VideoPlayer':'video/video-player.ts','cc.WebView':'web-view/web-view.ts','cc.UICoordinateTracker':'ui/ui-coordinate-tracker.ts'};
 for(const [host,fields] of Object.entries(map))for(const [old,field] of Object.entries(fields)){
    assert(Object.hasOwn(schemas[host],field.event),host+'.'+field.event);
    const s=fs.readFileSync(path.join(root,'cocos',file[host]),'utf8');
    if(host==='cc.Toggle'&&old==='clickEvents'||host==='cc.PageView'&&old==='scrollEvents')continue;
    assert(s.includes(old),host+'.'+old);
    assert(s.includes(field.event)&&s.includes('dispatchBuiltinEvent'),host);
 }
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
 for(const p of walk(path.join(root,'cocos')).filter(p=>p.endsWith('.ts'))){
    const s=fs.readFileSync(p,'utf8');if(!/\b(?:ComponentEventHandler|EventHandler)\.emitEvents\(/.test(s))continue;
    const rel=path.relative(path.join(root,'cocos'),p).split(path.sep).join('/');
    assert(Object.values(file).includes(rel),'Unreviewed legacy authored dispatch '+rel);
 }
});
