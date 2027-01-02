// Explicit native imports only. A raw Editor source .scene/.prefab is not an
// imported object table, even if it happens to contain JSON.
export const NATIVE_PREFIX='source:native-';
export const NATIVE_CLASSES=new Set(['cc.SceneAsset','cc.Prefab','cc.ManagedScriptableAsset','cc.JsonAsset','cc.TextAsset']);
export const requireAB4=(ok,msg)=>{if(!ok)throw Error('AB4 '+msg);};
export const DIRECT_CLASSES=Object.freeze({'source:imported-rgba8':'cc.Texture2D','source:imported-material-v1':'cc.Material'});
export function nativeClass(row){if(Object.hasOwn(DIRECT_CLASSES,row?.type))return DIRECT_CLASSES[row.type];const t=row?.type?.startsWith(NATIVE_PREFIX)?row.type.slice(NATIVE_PREFIX.length):null;return NATIVE_CLASSES.has(t)?t:null;}
export function inspectNativeTable(bytes,row,byUuid){
    const kind=nativeClass(row);
    requireAB4(kind&&row.subasset===null&&bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=32*1024*1024,'native import type/bytes');
    const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes),table=JSON.parse(text);
    if(row.type==='source:imported-rgba8'){
        const p=table;requireAB4(p&&Object.keys(p).sort().join(',')==='height,pixelsHex,version,width'&&p.version===1&&Number.isInteger(p.width)&&p.width>0&&p.width<=1024&&Number.isInteger(p.height)&&p.height>0&&p.height<=1024&&typeof p.pixelsHex==='string'&&p.pixelsHex.length===p.width*p.height*8&&/^[a-f0-9]+$/.test(p.pixelsHex)&&row.dependencies.length===0,'invalid imported RGBA8');
        const pixels=new Uint8Array(p.width*p.height*4);for(let i=0;i<pixels.length;i++)pixels[i]=parseInt(p.pixelsHex.slice(i*2,i*2+2),16);return {table:[{__type__:kind}],factory:{kind:'rgba8',width:p.width,height:p.height,pixels}};
    }
    if(row.type==='source:imported-material-v1'){
        const p=table;requireAB4(p&&Object.keys(p).sort().join(',')==='effectName,technique,version'&&p.version===1&&typeof p.effectName==='string'&&/^[a-zA-Z0-9_/-]{1,120}$/.test(p.effectName)&&Number.isInteger(p.technique)&&p.technique>=0&&p.technique<=31&&row.dependencies.length===0,'invalid imported material');
        return {table:[{__type__:kind}],factory:{kind:'material',effectName:p.effectName,technique:p.technique}};
    }
    requireAB4(Array.isArray(table)&&table.length>0&&table.length<=100000&&table[0]?.__type__===kind,'native table root type mismatch '+row.uuid);
    let visits=0;const deps=new Set();
    function visit(v,depth=0){
        requireAB4(depth<=64&&++visits<=1000000,'native table budget');
        if(!v||typeof v!=='object')return;
        if(Object.hasOwn(v,'__id__'))requireAB4(Number.isSafeInteger(v.__id__)&&v.__id__>=0&&v.__id__<table.length,'bad native object ref');
        if(Object.hasOwn(v,'__uuid__')){const target=byUuid.get(v.__uuid__);requireAB4(target&&nativeClass(target),'missing native dependency '+v.__uuid__);if(Object.hasOwn(v,'__expectedType__'))requireAB4(v.__expectedType__===nativeClass(target)||v.__expectedType__==='cc.Asset','native dependency type mismatch');deps.add(target.id);}
        // Native binary/image external URLs do not belong to the JSON-table ABI.
        if(Object.hasOwn(v,'_native'))requireAB4(v._native===''||v._native===null,'external native payload needs an explicit importer');
        for(const [k,x] of Object.entries(v)){requireAB4(k!=='__proto__'&&k!=='constructor'&&k!=='prototype','unsafe native key');visit(x,depth+1);}
    }
    for(const record of table){requireAB4(record&&typeof record==='object'&&!Array.isArray(record)&&typeof record.__type__==='string','native record type');visit(record);}
    requireAB4(JSON.stringify([...deps].sort())===JSON.stringify(row.dependencies),'native dependency inventory differs '+row.uuid);
    return {text,table};
}
