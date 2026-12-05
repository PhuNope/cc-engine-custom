'use strict';
const scalarTypes=/^(?:f32|i32|u32)(?:x([234]))?$/;
const matrixTypes=/^f32m([234])x([234])$/;
const MAX_DEPTH=16,MAX_MEMBERS=4096,MAX_BYTES=16777216;
const own=(o,k)=>Object.hasOwn(o,k);
function record(value,keys,label) {
    if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
        Object.keys(value).length!==keys.length||keys.some(k=>!own(value,k)))throw Error('Invalid '+label);
}
function integer(value,min,max,label) {
    if(!Number.isSafeInteger(value)||value<min||value>max||value%4)throw Error('Invalid '+label);
    return value;
}
// Offsets are relative to the immediately enclosing struct. A struct's
// occupied extent is the end of its last reflected member, not an inferred
// padded sizeof. Array stride is compiler evidence and bounds each element.
// This validates occupied ranges, not the entire std140/std430 ABI.
function normalizeBufferLayout(value,kind,minBytes,runtimeArray) {
    if(!['uniform-buffer','storage-buffer','read-only-storage-buffer'].includes(kind))
        throw Error('Typed layout requires a buffer');
    integer(minBytes,4,MAX_BYTES,'typed buffer range');
    if(runtimeArray&&!['storage-buffer','read-only-storage-buffer'].includes(kind))
        throw Error('Runtime member requires storage buffer');
    const active=new Set();
    let count=0;
    function normalizeMembers(members,limit,depth,tail) {
        if(depth>MAX_DEPTH||active.has(members))throw Error('Cyclic or excessively nested buffer layout');
        if(!Array.isArray(members)||!members.length||members.length>1024)
            throw Error('Invalid buffer member count');
        active.add(members);
        const names=new Set(),result=[];
        let end=0;
        for(const [index,member] of members.entries()) {
            if(++count>MAX_MEMBERS)throw Error('Buffer layout member limit exceeded');
            const struct=member?.type==='struct';
            record(member,['name','type','offset','arrayCount','arrayStride','matrixStride','rowMajor',
                ...(struct?['members']:[])],'buffer member');
            const {name,type,arrayCount,rowMajor}=member;
            if(typeof name!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name)||names.has(name))
                throw Error('Invalid or duplicate buffer member name');
            names.add(name);
            if(typeof type!=='string')throw Error('Unsupported buffer member type');
            const scalar=scalarTypes.exec(type),matrix=matrixTypes.exec(type);
            if(!scalar&&!matrix&&!struct)throw Error('Unsupported buffer member type: '+type);
            const offset=integer(member.offset,0,limit,'member offset');
            if(offset<end)throw Error('Overlapping or unordered buffer members');
            if(typeof rowMajor!=='boolean')throw Error('Invalid matrix order');
            let arrayStride=null;
            if(arrayCount===null) {
                if(member.arrayStride!==null)throw Error('Unexpected array stride');
            } else {
                if(!Number.isSafeInteger(arrayCount)||arrayCount<0||arrayCount>1048576)
                    throw Error('Invalid member array count');
                arrayStride=integer(member.arrayStride,4,limit,'array stride');
                if(arrayCount===0&&(!tail||matrix||index!==members.length-1||
                    offset!==tail.offset||arrayStride!==tail.stride))
                    throw Error('Runtime member does not match storage tail');
            }
            let extent,matrixStride=null,nested;
            if(matrix) {
                const columns=Number(matrix[1]),rows=Number(matrix[2]);
                const vectors=rowMajor?rows:columns,width=4*(rowMajor?columns:rows);
                matrixStride=integer(member.matrixStride,width,limit,'matrix stride');
                extent=matrixStride*(vectors-1)+width;
            } else {
                if(member.matrixStride!==null||rowMajor)throw Error('Unexpected non-matrix layout');
                if(struct) {
                    const child=normalizeMembers(member.members,
                        Math.min(limit-offset,arrayStride??limit),depth+1,undefined);
                    nested=child.members;extent=child.extent;
                } else extent=4*Number(scalar[1]??1);
            }
            if(arrayStride!==null) {
                if(arrayStride<extent)throw Error('Invalid array stride for member extent');
                extent=arrayCount===0?arrayStride:arrayStride*(arrayCount-1)+extent;
            }
            end=offset+extent;
            if(end>limit)throw Error('Buffer member exceeds minimum range');
            result.push({name,type,offset,arrayCount,arrayStride,matrixStride,rowMajor,
                ...(struct?{members:nested}:{})});
        }
        active.delete(members);
        if(tail&&result.at(-1).arrayCount!==0)throw Error('Missing typed runtime storage tail');
        return {members:result,extent:end};
    }
    return normalizeMembers(value,minBytes,0,runtimeArray).members;
}
function sameBufferLayout(a,b) {
    return JSON.stringify(a)===JSON.stringify(b);
}
module.exports={normalizeBufferLayout,sameBufferLayout};
