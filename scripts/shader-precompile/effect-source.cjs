'use strict';
const {createHash}=require('node:crypto');
const {scanIncludes}=require('./shader-sources.cjs');
const MAX_BYTES=8*1024*1024;
const MAX_PROGRAMS=256;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const effectHeader=/^CCEffect[ \t]+%\{[ \t]*$/;
const programHeader=/^CCProgram[ \t]+([A-Za-z_][A-Za-z0-9_-]{0,127})[ \t]+%\{[ \t]*$/;
const close=/^}%[ \t]*$/;

// Track GLSL block comments across lines, respecting quoted tokens. At the
// container level only blank lines and comments are permitted between blocks.
function maskLine(line,state) {
    let visible='';
    for(let i=0;i<line.length;) {
        if(state.comment) {
            const end=line.indexOf('*/',i);
            if(end<0)return visible;
            state.comment=false;i=end+2;visible+=' ';continue;
        }
        if(line.startsWith('//',i))break;
        if(line.startsWith('/*',i)){state.comment=true;i+=2;visible+=' ';continue;}
        const ch=line[i++];visible+=ch;
        if(ch==='"'||ch==="'") {
            while(i<line.length) {
                const next=line[i++];visible+=next;
                if(next==='\\'&&i<line.length)visible+=line[i++];
                else if(next===ch)break;
            }
        }
    }
    return visible;
}

// Extract only the container. CCEffect is opaque YAML; stage references and
// entry points belong to a subsequent YAML/compiler adapter, not this scanner.
// Column-zero delimiters avoid interpreting indented YAML scalar text as a
// container marker. Preserve all original body whitespace and line endings.
function extractEffectSource(bytes,includeOptions) {
    if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)throw Error('Invalid effect source byte count or type');
    let source;
    try {source=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);}
    catch {throw Error('Invalid UTF-8 effect source');}
    if(source.includes('\0'))throw Error('NUL in effect source');
    const programs=[],names=new Set(),state={comment:false};
    let metadata=null,active=null,lineNo=0;
    const fail=message=>{throw Error('Effect line '+lineNo+': '+message);};
    for(const m of source.matchAll(/[^\r\n]*(?:\r\n|\r|\n|$)/g)) {
        if(!m[0].length)continue;
        lineNo++;
        let line=m[0].replace(/(?:\r\n|\r|\n)$/,'');
        if(lineNo===1&&line.charCodeAt(0)===0xfeff)line=line.slice(1);
        if(active) {
            if(!state.comment&&close.test(line)) {
                const body=source.slice(active.offset,m.index);
                const block={source:body,sha256:hash(Buffer.from(body,'utf8')),startLine:active.line+1,endLineExclusive:lineNo};
                if(active.kind==='effect')metadata=block;
                else {
                    let includes;
                    try {includes=scanIncludes(body,includeOptions);}
                    catch(error){fail('Program '+active.id+' (starts at line '+block.startLine+'): '+error.message);}
                    programs.push({id:active.id,...block,includes});
                }
                active=null;continue;
            }
            if(!state.comment&&(effectHeader.test(line)||programHeader.test(line)))fail('Nested effect block');
            if(active.kind==='program')maskLine(line,state);
            continue;
        }
        if(!state.comment) {
            const program=programHeader.exec(line);
            if(effectHeader.test(line)) {
                if(metadata)fail('Duplicate CCEffect');
                active={kind:'effect',offset:m.index+m[0].length,line:lineNo};continue;
            }
            if(program) {
                if(!metadata)fail('CCProgram requires preceding CCEffect');
                const id=program[1];
                if(names.has(id))fail('Duplicate CCProgram: '+id);
                if(names.size>=MAX_PROGRAMS)fail('CCProgram count limit exceeded');
                names.add(id);active={kind:'program',id,offset:m.index+m[0].length,line:lineNo};continue;
            }
        }
        if(maskLine(line,state).trim())fail('Unexpected content outside effect block');
    }
    if(active)fail('Unterminated '+(active.kind==='effect'?'CCEffect':'CCProgram '+active.id));
    if(state.comment)fail('Unterminated effect comment');
    if(!metadata)fail('Missing CCEffect');
    return {version:1,status:'effect-extracted',buildQualified:false,effectSha256:hash(bytes),metadata,programs};
}
module.exports={extractEffectSource};
