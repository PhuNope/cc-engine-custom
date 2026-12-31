'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../..');
const map=require('../../engine-features/ev7-legacy-events.json'),schemas=require('../../engine-features/ev4-builtins.json');
test('EV8 all audited hosts retain typed notification fields and remove retired authoring arrays',()=>{
 const file={'cc.Button':'ui/button.ts','cc.Toggle':'ui/toggle.ts','cc.Slider':'ui/slider.ts','cc.ScrollView':'ui/scroll-view.ts','cc.PageView':'ui/page-view.ts','cc.EditBox':'ui/editbox/edit-box.ts','cc.ToggleContainer':'ui/toggle-container.ts','cc.VideoPlayer':'video/video-player.ts','cc.WebView':'web-view/web-view.ts','cc.UICoordinateTracker':'ui/ui-coordinate-tracker.ts'};
 for(const [host,fields] of Object.entries(map))for(const [old,field] of Object.entries(fields)){
    assert(Object.hasOwn(schemas[host],field.event),host+'.'+field.event);
    const s=fs.readFileSync(path.join(root,'cocos',file[host]),'utf8');
    assert(!new RegExp('public\\s+'+old+'\\s*:').test(s),host+'.'+old);
    if(host==='cc.Toggle'&&old==='clickEvents'||host==='cc.PageView'&&old==='scrollEvents')continue;
    assert(s.includes(field.event)&&s.includes('dispatchBuiltinEvent'),host);
 }
 const gate=fs.readFileSync(path.join(root,'cocos/serialization/retired-event-admission.ts'),'utf8');
 for(const[host,fields]of Object.entries(map)){assert(gate.includes("'"+host+"'"));for(const old of Object.keys(fields))assert(gate.includes("'"+old+"'"));}
});
test('EV8 shipping source has no legacy callback implementation/export; only admission inventory allowed',()=>{
 const walk=d=>fs.readdirSync(d,{withFileTypes:true}).flatMap(e=>e.isDirectory()?walk(path.join(d,e.name)):[path.join(d,e.name)]);
 for(const dir of ['cocos','exports','engine-features','bin/native-preview']){
  for(const p of walk(path.join(root,dir)).filter(p=>/\.(ts|js|json)$/.test(p))){
    if(p.endsWith('retired-event-admission.ts')||p.endsWith('ev7-legacy-events.json'))continue;
    const s=fs.readFileSync(p,'utf8');
    assert(!/\bEventHandler\b|\bComponentEventHandler\b|cc\.ClickEvent|serializedClickSignals|SerializedSignalBinding|SerializedSignals|component-event-handler|serialized-signal/.test(s),'Retired runtime dependency: '+path.relative(root,p));
    if(dir==='bin/native-preview')assert(!p.endsWith('.js'),'Stale native preview JS must not ship');
  }
 }
 assert(!fs.existsSync(path.join(root,'cocos/scene-graph/component-event-handler.ts')));
 assert(!fs.existsSync(path.join(root,'cocos/ui/serialized-signal.ts')));
 assert(!fs.existsSync(path.join(root,'engine-features/SerializedSignals.ts')));
});
