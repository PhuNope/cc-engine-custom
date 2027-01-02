// EV6 scoped verified native JSON routing. Unrelated downloader requests retain
// the original handler; missing package URLs are never fetched from network.
type Entry = readonly [string,string];
export interface VerifiedNativeImportMount {
    /** Add immutable UUID routes atomically. Existing routes cannot change. */
    add(entries:readonly Entry[]):void;
    /** AB4: release immutable routes; the old URL scope remains fail-closed. */
    close():void;
}
let active:{base:string;routes:Map<string,string>;bytes:number}|undefined;
const retired = new Set<string>();
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}(?:@[A-Za-z0-9]{1,64})?$/;
const MAX_BYTES=128*1024*1024,MAX_TABLES=4096;
export function mountVerifiedNativeEventImports(base:string,entries:readonly Entry[]):VerifiedNativeImportMount {
    if(active||retired.has(base)||retired.size>=128||typeof base!=='string'||!/^https?:\/\//.test(base)||base.endsWith('/')||/[?#]/.test(base))throw Error('EV6 invalid or already mounted import scope');
    const state={base,routes:new Map<string,string>(),bytes:0};
    let closed=false;
    const add=(rows:readonly Entry[]):void=>{
        if(closed)throw Error('AB4 closed native import scope');
        const next=new Map(state.routes);let bytes=state.bytes;
        for(const [id,text] of rows){
            if(!UUID.test(id)||typeof text!=='string'||!text||text.length>32*1024*1024)throw Error('EV6 invalid verified import');
            const path=id.slice(0,2)+'/'+id+'.json',old=next.get(path);
            if(old!==undefined){if(old!==text)throw Error('EV6 immutable UUID conflict '+id);continue;}
            // Text has already been hash checked by the trusted loader. Validate
            // JSON shape again and count UTF-16 upper-bound bytes for route memory.
            if(!Array.isArray(JSON.parse(text)))throw Error('EV6 invalid native object table');
            bytes+=text.length*2;if(bytes>MAX_BYTES||next.size>=MAX_TABLES)throw Error('EV6 import route budget exceeded');
            next.set(path,text);
        }
        state.routes=next;state.bytes=bytes;
    };
    add(entries);active=state;
    const close=():void=>{
        if(closed)return;
        if(active!==state)throw Error('AB4 native import scope differs');
        closed=true;retired.add(base);state.routes.clear();state.bytes=0;active=undefined;
    };
    return Object.freeze({add,close});
}
export function verifiedNativeEventImport(url:string):{matched:boolean;data?:any}{
    const s=active;
    for(const base of retired)if(url.startsWith(base+'/'))throw Error('AB4 retired native import scope');
    if(!s||!url.startsWith(s.base+'/'))return {matched:false};
    const relative=url.slice(s.base.length+1).replace(/\?_t=\d+$/,'');
    const text=s.routes.get(relative);if(text===undefined)throw Error('EV6 unsigned or missing native import '+relative);
    // Native deserializer mutates the parsed object table. Return a fresh
    // object graph for each distinct Cocos download, not cached parsed arrays.
    return {matched:true,data:JSON.parse(text)};
}
