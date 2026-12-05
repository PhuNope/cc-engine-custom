'use strict';
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const {scanIncludes}=require('./shader-sources.cjs');
const {createSpirvArtifactCache,validateSpirv}=require('./spirv-artifact-cache.cjs');
const hash=data=>createHash('sha256').update(data).digest('hex');
const MAX_BYTES=8*1024*1024,MAX_DEPTH=32,MAX_EXPANSIONS=4096;
const modes={vertex:'vert',fragment:'frag',compute:'comp'};
const types={float:'f32',vec2:'f32x2',vec3:'f32x3',vec4:'f32x4',
    int:'i32',ivec2:'i32x2',ivec3:'i32x3',ivec4:'i32x4',
    uint:'u32',uvec2:'u32x2',uvec3:'u32x3',uvec4:'u32x4'};
const supportedKeys=new Set(['entryPoints','types','inputs','outputs','ubos','ssbos','textures','separate_images','separate_samplers']);
function fileIdentity(file) {
    if(typeof file!=='string'||!path.isAbsolute(file))throw Error('Compiler executable must be an absolute path');
    const resolved=fs.realpathSync(file),stat=fs.statSync(resolved);
    if(!stat.isFile()||stat.size>128*1024*1024)throw Error('Invalid compiler executable');
    return {path:resolved,sha256:hash(fs.readFileSync(resolved))};
}
function invoke(executable,args,cwd,label) {
    const result=spawnSync(executable,args,{cwd,shell:false,windowsHide:true,encoding:'utf8',
        timeout:30000,maxBuffer:MAX_BYTES});
    if(result.error||result.status!==0)
        throw Error(label+' failed: '+(result.error?.message??[result.stdout,result.stderr].filter(Boolean).join('\n')).slice(0,16384));
    return result.stdout;
}

// Conservative include expansion. Only standalone literal directives are
// accepted; comments are masked for detection, never treated as directives.
// Preserve conditional branches for glslang's actual macro preprocessor.
// Lower only explicitly mapped, single-line scalar/vector declarations.
// Layout policy is provided by the host and hashed into adapter identity;
// never infer Vulkan locations from per-stage declaration order.
function readLayouts(value) {
    if(!Array.isArray(value)||value.length>256)throw Error('Invalid Cocos location layouts');
    const seen=new Set();
    return value.map(item=>{
        if(!item||typeof item.root!=='string'||!/^[a-f0-9]{64}$/.test(item.root)||
            !Object.hasOwn(modes,item.role)||item.role==='compute'||!Array.isArray(item.locations)||item.locations.length>64)
            throw Error('Invalid Cocos location layout');
        const key=item.root+':'+item.role;
        if(seen.has(key))throw Error('Duplicate Cocos location layout');seen.add(key);
        const names=new Set(),slots=new Set();
        const locations=item.locations.map(loc=>{
            if(!loc||!['in','out'].includes(loc.direction)||typeof loc.name!=='string'||
                !/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(loc.name)||!Number.isInteger(loc.location)||loc.location<0||loc.location>31)
                throw Error('Invalid Cocos interface location');
            const name=loc.direction+':'+loc.name,slot=loc.direction+':'+loc.location;
            if(names.has(name)||slots.has(slot))throw Error('Duplicate Cocos interface location');
            names.add(name);slots.add(slot);
            return {direction:loc.direction,name:loc.name,location:loc.location};
        }).sort((a,b)=>a.direction.localeCompare(b.direction)||a.location-b.location);
        return {root:item.root,role:item.role,locations};
    }).sort((a,b)=>a.root.localeCompare(b.root)||a.role.localeCompare(b.role));
}
// Explicit host-owned pass-rate bindings. Not a generated Cocos runtime ABI.
function readComputeBindings(value) {
    if(!Array.isArray(value)||value.length>256)throw Error('Invalid Cocos compute layouts');
    const roots=new Set();
    return value.map(item=>{
        if(!item||typeof item.root!=='string'||!/^[a-f0-9]{64}$/.test(item.root)||roots.has(item.root)||
            !Array.isArray(item.bindings)||!item.bindings.length||item.bindings.length>64)
            throw Error('Invalid Cocos compute layout');
        roots.add(item.root);
        const names=new Set(),slots=new Set();
        const bindings=item.bindings.map(b=>{
            if(!b||typeof b.name!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(b.name)||
                b.rate!=='pass'||!['uniform','buffer'].includes(b.storage)||
                !Number.isInteger(b.group)||b.group<0||b.group>3||
                !Number.isInteger(b.binding)||b.binding<0||b.binding>31)
                throw Error('Invalid Cocos compute binding');
            const slot=b.group+':'+b.binding;
            if(names.has(b.name)||slots.has(slot))throw Error('Duplicate Cocos compute binding');
            names.add(b.name);slots.add(slot);
            return {name:b.name,rate:b.rate,storage:b.storage,group:b.group,binding:b.binding};
        }).sort((a,b)=>a.group-b.group||a.binding-b.binding);
        return {root:item.root,bindings};
    }).sort((a,b)=>a.root.localeCompare(b.root));
}
function expandSource(input,context,layout,computeLayout) {
    const ids=new Map(),active=new Set(),output=[];
    let bytes=0,expansions=0;
    const used=new Set(),locations=new Map((layout?.locations??[]).map(loc=>[loc.direction+':'+loc.name,loc.location]));
    const named=input.entryPoint!==null&&input.entryPoint!=='main';
    const cocos=named||!!computeLayout;
    const rateBindings=new Map((computeLayout?.bindings??[]).map(b=>[b.name,b])),usedRates=new Set();
    function append(line) {
        bytes+=Buffer.byteLength(line,'utf8')+1;
        if(bytes>MAX_BYTES)throw Error('Expanded shader source limit exceeded');
        output.push(line);
    }
    function sourceNumber(id) {
        if(!ids.has(id))ids.set(id,ids.size);
        return ids.get(id);
    }
    function expand(id,depth) {
        if(depth>MAX_DEPTH||++expansions>MAX_EXPANSIONS)throw Error('Shader include expansion limit exceeded');
        if(active.has(id))throw Error('Shader include cycle');
        active.add(id);
        const source=context.readSource(id);
        if(typeof source!=='string'||hash(Buffer.from(source,'utf8'))!==id)throw Error('Shader source identity mismatch');
        scanIncludes(source);
        const raw=source.split(/\r\n|\n|\r/);
        const masked=source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*|"(?:\\[^\r\n]|[^"\\\r\n])*"|'(?:\\[^\r\n]|[^'\\\r\n])*'/g,
            token=>token.startsWith('/')?token.replace(/[^\r\n]/g,' '):token).split(/\r\n|\n|\r/);
        if(depth===0&&!/^\s*#\s*version\s+450(?:\s+core)?\s*$/m.test(masked.join('\n'))) {
            if(!cocos||/^\s*#\s*version\b/m.test(masked.join('\n')))
                throw Error('Vulkan adapter requires explicit GLSL #version 450');
            append('#version 450');append('#line 1 0');
        }
        for(let i=0;i<raw.length;i++) {
            const directive=/^\s*#\s*([A-Za-z_][A-Za-z0-9_]*)/.exec(masked[i])?.[1];
            if(directive==='include') {
                const match=/^[ \t]*#[ \t]*include[ \t]*<([^<>]+)>[ \t]*(?:\/\/.*)?$/.exec(raw[i]);
                if(!match)throw Error('Unsupported compiler include syntax at line '+(i+1));
                const child=context.resolveInclude(id,match[1]);
                if(typeof child?.sha256!=='string')throw Error('Invalid verified include');
                append('#line 1 '+sourceNumber(child.sha256));
                expand(child.sha256,depth+1);
                append('#line '+(i+2)+' '+sourceNumber(id));
                continue;
            }
            if(directive==='version'&&depth!==0)throw Error('Included shader cannot declare #version');
            if(directive==='pragma'&&cocos) {
                const line=masked[i].trim();
                const rate=/^#\s*pragma\s+rate\s+([A-Za-z_][A-Za-z0-9_]*)\s+pass$/.exec(line);
                if(rate) {
                    const name=rate[1],binding=rateBindings.get(name);
                    if(!binding||usedRates.has(name))throw Error('Missing or duplicate Cocos rate binding: '+name);
                    // Require the declaration immediately following the pragma.
                    // Preserve the original block and its explicit memory layout.
                    const decl=/^\s*layout\s*\(\s*(std140|std430)\s*\)\s+(uniform|buffer)\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/.exec(masked[i+1]??'');
                    if(!decl||decl[3]!==name||decl[2]!==binding.storage||
                        (decl[2]==='uniform'?decl[1]!=='std140':decl[1]!=='std430'))
                        throw Error('Cocos rate declaration mismatch: '+name);
                    const rewritten=raw[i+1].replace(/layout\s*\(/,'layout(set='+binding.group+', binding='+binding.binding+', ');
                    usedRates.add(name);append('');append(rewritten);i++;continue;
                }
                if(/^#\s*pragma\s+builtin\((global|local)\)$/.test(line)) {
                    // The descriptor is already explicit; the annotation alone
                    // must not allocate or alter any descriptor set/binding.
                    const next=masked.slice(i+1).find(x=>x.trim());
                    if(!next||!/\blayout\s*\([^)]*\bset\s*=\s*\d+[^)]*\bbinding\s*=\s*\d+[^)]*\)\s*uniform\b/.test(next))
                        throw Error('Cocos builtin annotation requires explicit set/binding');
                    append('');continue;
                }
                const define=/^#\s*pragma\s+define\s+([A-Za-z_][A-Za-z0-9_]*(?:\([A-Za-z0-9_, \t]*\))?)\s+(.+)$/.exec(line);
                if(define){append('#define '+define[1]+' '+define[2]);continue;}
                const meta=/^#\s*pragma\s+define-meta\s+([A-Za-z_][A-Za-z0-9_]*)\s+default\(-?\d+\)$/.exec(line);
                if(meta) {
                    // Do not guess device defaults: active variants must
                    // explicitly supply each referenced metadata macro.
                    append('#ifndef '+meta[1]);append('#error Missing Cocos macro '+meta[1]);append('#endif');
                    append('#line '+(i+2)+' '+sourceNumber(id));continue;
                }
                throw Error('Unsupported Cocos pragma: '+line);
            }
            if(directive&&!['version','define','undef','if','ifdef','ifndef','elif','else','endif','error'].includes(directive))
                throw Error('Unsupported GLSL directive: '+directive);
            const declaration=/^\s*(in|out)\s+([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_]*)\s*;\s*$/.exec(masked[i]);
            if(named&&declaration) {
                const key=declaration[1]+':'+declaration[3];
                if(!Object.hasOwn(types,declaration[2])||!locations.has(key)||used.has(key))
                    throw Error('Missing or unsupported explicit Cocos location: '+key);
                used.add(key);append('layout(location='+locations.get(key)+') '+raw[i]);continue;
            }
            append(raw[i]);
        }
        active.delete(id);
    }
    sourceNumber(input.root);expand(input.root,0);
    if(usedRates.size!==rateBindings.size)throw Error('Unused Cocos rate binding');
    if(named) {
        if(used.size!==locations.size)throw Error('Unused Cocos interface location');
        // glslang validates the named function signature and duplicate main.
        // The real SPIR-V entry remains main; the source entry is reported
        // separately by the existing reflection contract.
        append('#line 1 '+sourceNumber(input.root));
        if(input.role==='vertex')append('void main() { gl_Position = '+input.entryPoint+'(); }');
        else if(input.role==='fragment') {
            if([...locations].some(([key,loc])=>key.startsWith('out:')&&loc===0))
                throw Error('Cocos generated fragment output location conflict');
            append('layout(location=0) out vec4 cocos_generated_fragment_color;');
            append('void main() { cocos_generated_fragment_color = '+input.entryPoint+'(); }');
        } else throw Error('Named compute entry is not supported');
    }
    return {source:output.join('\n'),sourceMap:[...ids].map(([sha256,number])=>({number,sha256}))};
}
function list(value,label) {
    if(value===undefined)return [];
    if(!Array.isArray(value)||value.length>1024)throw Error('Invalid SPIRV-Cross '+label);
    return value;
}
function noArray(item) {
    if(item.array?.length||item.physical_pointer)throw Error('Unsupported reflected array or physical pointer');
}
function interfaceLocations(items) {
    return list(items,'interface').map(item=>{
        noArray(item);
        if(!Object.hasOwn(types,item.type)||!Number.isInteger(item.location)||item.component!==undefined||
            item.index!==undefined)throw Error('Unsupported reflected stage interface');
        return {location:item.location,type:types[item.type]};
    });
}
function reflectedBlock(typeId,definitions,allowRuntime) {
    const active=new Set();
    let runtimeArray,count=0;
    function readMembers(id,depth) {
        if(depth>16||active.has(id))throw Error('Cyclic or excessively nested reflected block');
        const definition=definitions?.[id];
        if(!definition||!Array.isArray(definition.members)||!definition.members.length||definition.members.length>1024)
            throw Error('Unsupported reflected block type');
        active.add(id);
        const result=definition.members.map((member,index)=>{
            if(++count>4096)throw Error('Reflected block member limit exceeded');
            if(member.physical_pointer||member.array_size_is_literal?.some(x=>x!==true))
                throw Error('Unsupported specialized block array or pointer');
            const matrix=typeof member.type==='string'&&/^mat([234])(?:x([234]))?$/.exec(member.type);
            const struct=typeof member.type==='string'&&/^_\d+$/.test(member.type)&&
                Object.hasOwn(definitions??{},member.type);
            const type=Object.hasOwn(types,member.type)?types[member.type]:
                matrix?'f32m'+matrix[1]+'x'+(matrix[2]??matrix[1]):struct?'struct':null;
            if(!type)throw Error('Unsupported reflected buffer member type: '+member.type);
            const array=member.array??[];
            if(!Array.isArray(array)||array.length>1||array.some(n=>!Number.isSafeInteger(n)||n<0))
                throw Error('Unsupported reflected block array');
            const arrayCount=array.length?array[0]:null;
            if(arrayCount===0) {
                if(!allowRuntime||depth!==0||matrix||index!==definition.members.length-1||
                    !Number.isSafeInteger(member.offset)||member.offset<0||
                    !Number.isSafeInteger(member.array_stride)||member.array_stride<4)
                    throw Error('Unsupported runtime block array');
                runtimeArray={offset:member.offset,stride:member.array_stride};
            }
            return {name:member.name,type,offset:member.offset,arrayCount,
                arrayStride:arrayCount===null?null:member.array_stride,matrixStride:matrix?member.matrix_stride:null,
                rowMajor:member.row_major===true,...(struct?{members:readMembers(member.type,depth+1)}:{})};
        });
        active.delete(id);return result;
    }
    const bufferLayout=readMembers(typeId,0);
    return {runtimeArray,bufferLayout};
}
function normalizeCross(input,json) {
    if(!json||typeof json!=='object'||Array.isArray(json))throw Error('Invalid SPIRV-Cross report');
    for(const key of Object.keys(json))if(!supportedKeys.has(key))throw Error('Unsupported reflected category: '+key);
    const entries=list(json.entryPoints,'entry points'),entry=entries[0];
    if(entries.length!==1||entry.name!=='main'||entry.mode!==modes[input.role])throw Error('Compiled shader stage/entry point mismatch');
    const resources=[];
    for(const [key,kind] of [['ubos','uniform-buffer'],['ssbos','storage-buffer']]) {
        for(const item of list(json[key],key)) {
            noArray(item);
            const {runtimeArray,bufferLayout}=reflectedBlock(item.type,json.types,key==='ssbos');
            if(!Number.isSafeInteger(item.block_size)||item.block_size<0||
                !Number.isInteger(item.set)||!Number.isInteger(item.binding))throw Error('Unsupported reflected buffer layout');
            if(runtimeArray?item.block_size!==runtimeArray.offset:item.block_size===0)
                throw Error('Unsupported reflected buffer size');
            const minBytes=runtimeArray?runtimeArray.offset+runtimeArray.stride:item.block_size;
            resources.push({group:item.set,binding:item.binding,kind:key==='ssbos'&&item.readonly?'read-only-storage-buffer':kind,
                minBytes,bufferLayout,...(runtimeArray?{runtimeArray}:{})});
        }
    }
    for(const item of list(json.textures,'combined textures')) {
        noArray(item);
        if(item.type!=='sampler2D'||!Number.isInteger(item.set)||!Number.isInteger(item.binding))
            throw Error('Unsupported combined texture/sampler type');
        resources.push({group:item.set,binding:item.binding,kind:'combined-texture-2d-float',minBytes:0});
    }
    for(const [category,type,kind] of [
        ['separate_images','texture2D','separate-texture-2d-float'],
        ['separate_samplers','sampler','separate-sampler']
    ])for(const item of list(json[category],category)) {
        noArray(item);
        if(item.type!==type||!Number.isInteger(item.set)||!Number.isInteger(item.binding))
            throw Error('Unsupported separate texture/sampler type');
        resources.push({group:item.set,binding:item.binding,kind,minBytes:0});
    }
    let workgroupSize=null;
    if(input.role==='compute') {
        if(!Array.isArray(entry.workgroup_size)||entry.workgroup_size.length!==3||
            !Array.isArray(entry.workgroup_size_is_spec_constant_id)||entry.workgroup_size_is_spec_constant_id.length!==3||
            entry.workgroup_size_is_spec_constant_id.some(v=>v!==false))
            throw Error('Unsupported compute workgroup specialization');
        workgroupSize=entry.workgroup_size;
    }
    return {inputKey:input.inputKey,role:input.role,entryPoint:input.entryPoint??entry.name,
        inputs:interfaceLocations(json.inputs),outputs:interfaceLocations(json.outputs),resources,workgroupSize};
}

// Actual compiler adapter for GLSL 450 and a restricted Cocos named raster subset.
// No implicit descriptor bindings or full Cocos effect lowering.
// No claim of hardware/backend qualification or persistent compiled artifact.
function createVulkanReflectionAdapter({glslangValidator,spirvCross,cocosLayouts=[],cocosComputeLayouts=[],cacheDirectory,onCompiledStage}) {
    if(onCompiledStage!==undefined&&typeof onCompiledStage!=='function')throw Error('Invalid compiled stage observer');
    const cache=cacheDirectory===undefined?null:createSpirvArtifactCache(cacheDirectory);
    const computeLayouts=readComputeBindings(cocosComputeLayouts),byCompute=new Map(computeLayouts.map(x=>[x.root,x]));
    const layouts=readLayouts(cocosLayouts),byStage=new Map(layouts.map(x=>[x.root+':'+x.role,x]));
    const compiler=fileIdentity(glslangValidator),cross=fileIdentity(spirvCross);
    const sha256=hash(JSON.stringify({version:7,adapter:hash(fs.readFileSync(__filename)),
        artifactCache:hash(fs.readFileSync(require.resolve('./spirv-artifact-cache.cjs'))),layouts,computeLayouts,
        compiler:compiler.sha256,cross:cross.sha256,target:'vulkan1.1'}));
    function reflect(input,context) {
        const started=process.hrtime.bigint();
        if(input.adapterSha256!==sha256||input.target!=='linux-vulkan'||
            !Object.hasOwn(modes,input.role)||(input.entryPoint!==null&&
                (typeof input.entryPoint!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(input.entryPoint))))
            throw Error('Unsupported Vulkan compiler input or entry point');
        if(fileIdentity(compiler.path).sha256!==compiler.sha256||fileIdentity(cross.path).sha256!==cross.sha256)
            throw Error('Compiler executable changed');
        const expanded=expandSource(input,context,byStage.get(input.root+':'+input.role),
            input.role==='compute'?byCompute.get(input.root):undefined),macros=[];
        for(const [name,value] of Object.entries(input.defines??{})) {
            if(!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name)||
                !(typeof value==='boolean'||Number.isSafeInteger(value)||(typeof value==='string'&&/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(value))))
                throw Error('Invalid compiler macro');
            macros.push('-D'+name+'='+(typeof value==='boolean'?Number(value):value));
        }
        const {inputKey,...identity}=input;
        if(hash(JSON.stringify(identity))!==inputKey)throw Error('Compiler stage input identity mismatch');
        const compileIdentity=hash(JSON.stringify({version:1,inputKey,adapterSha256:sha256,
            expandedSha256:hash(Buffer.from(expanded.source,'utf8')),macros,target:'vulkan1.1'}));
        const cached=cache?.read(inputKey,compileIdentity);
        const temp=fs.mkdtempSync(path.join(os.tmpdir(),'cocos-shader-'));
        try {
            const src=path.join(temp,'stage.'+modes[input.role]),out=path.join(temp,'stage.spv');
            let spv;
            if(cached) {
                spv=cached.bytes;
                fs.writeFileSync(out,spv);
            } else {
                fs.writeFileSync(src,expanded.source,'utf8');
                try {invoke(compiler.path,['-V','--target-env','vulkan1.1','-S',modes[input.role],...macros,'-o',out,src],temp,'glslang');}
                catch(error){throw Error(error.message+'\nSource map (generated source number -> SHA-256): '+JSON.stringify(expanded.sourceMap));}
                const size=fs.statSync(out).size;
                if(size<20||size>MAX_BYTES||size%4)throw Error('Invalid compiled SPIR-V size');
                spv=fs.readFileSync(out);validateSpirv(spv);
            }
            // Never trust cached reflection metadata: derive it again from
            // the verified binary, then let the existing host validator run.
            const reflection=invoke(cross.path,[out,'--reflect'],temp,'SPIRV-Cross');
            const result=normalizeCross(input,JSON.parse(reflection));
            if(cache&&!cached)cache.publish(inputKey,compileIdentity,spv);
            if(onCompiledStage)onCompiledStage({inputKey,compileIdentity,role:input.role,sourceEntryPoint:result.entryPoint,
                binaryEntryPoint:'main',sourceKey:input.sourceKey,artifactSha256:hash(spv),bytes:spv.length,
                cacheHit:!!cached,elapsedMs:Number(process.hrtime.bigint()-started)/1e6},Buffer.from(spv));
            return result;
        } finally {fs.rmSync(temp,{recursive:true,force:true});}
    }
    return Object.freeze({sha256,reflect});
}
module.exports={createVulkanReflectionAdapter};
