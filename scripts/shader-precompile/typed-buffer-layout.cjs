'use strict';
const scalarTypes=/^(?:f32|i32|u32)(?:x([234]))?$/;
const matrixTypes=/^f32m([234])x([234])$/;
const own=(o,k)=>Object.hasOwn(o,k);
function record(value,keys,label) {
    if(!value||typeof value!=='object'||![Object.prototype,null].includes(Object.getPrototypeOf(value))||
        Object.keys(value).length!==keys.length||keys.some(k=>!own(value,k)))throw Error('Invalid '+label);
}
function integer(value,min,max,label) {
    if(!Number.isSafeInteger(value)||value<min||value>max||value%4)throw Error('Invalid '+label);
    return value;
}
// Flat reflected block members only. Offsets and strides are compiler
// evidence; the host does not derive a std140/std430 layout from guesses.
function normalizeBufferLayout(value,kind,minBytes,runtimeArray) {
    if(!['uniform-buffer','storage-buffer','read-only-storage-buffer'].includes(kind))
        throw Error('Typed layout requires a buffer');
    if(!Array.isArray(value)||!value.length||value.length>1024)throw Error('Invalid buffer member count');
    const names=new Set();
    let end=0;
    const result=value.map((member,index)=>{
        record(member,['name','type','offset','arrayCount','arrayStride','matrixStride','rowMajor'],'buffer member');
        const {name,type,arrayCount,rowMajor}=member;
        if(typeof name!=='string'||!/^[A-Za-z_][A-Za-z0-9_]{0,127}$/.test(name)||names.has(name))
            throw Error('Invalid or duplicate buffer member name');
        names.add(name);
        if(typeof type!=='string')throw Error('Unsupported buffer member type');
        const scalar=scalarTypes.exec(type),matrix=matrixTypes.exec(type);
        if(!scalar&&!matrix)throw Error('Unsupported buffer member type: '+type);
        const offset=integer(member.offset,0,minBytes,'member offset');
        if(offset<end)throw Error('Overlapping or unordered buffer members');
        if(typeof rowMajor!=='boolean')throw Error('Invalid matrix order');
        let extent,matrixStride=null;
        if(matrix) {
            const columns=Number(matrix[1]),rows=Number(matrix[2]);
            const vectors=rowMajor?rows:columns,width=4*(rowMajor?columns:rows);
            matrixStride=integer(member.matrixStride,width,minBytes,'matrix stride');
            extent=matrixStride*(vectors-1)+width;
        } else {
            if(member.matrixStride!==null||rowMajor)throw Error('Unexpected scalar/vector matrix layout');
            extent=4*Number(scalar[1]??1);
        }
        let arrayStride=null;
        if(arrayCount===null) {
            if(member.arrayStride!==null)throw Error('Unexpected array stride');
        } else {
            if(!Number.isSafeInteger(arrayCount)||arrayCount<0||arrayCount>1048576)
                throw Error('Invalid member array count');
            arrayStride=integer(member.arrayStride,extent,minBytes,'array stride');
            if(arrayCount===0) {
                if(!runtimeArray||matrix||index!==value.length-1||
                    offset!==runtimeArray.offset||arrayStride!==runtimeArray.stride)
                    throw Error('Runtime member does not match storage tail');
                extent=arrayStride;
            } else extent=arrayStride*(arrayCount-1)+extent;
        }
        end=offset+extent;
        if(end>minBytes)throw Error('Buffer member exceeds minimum range');
        return {name,type,offset,arrayCount,arrayStride,matrixStride,rowMajor};
    });
    if(runtimeArray&&result.at(-1).arrayCount!==0)throw Error('Missing typed runtime storage tail');
    return result;
}
function sameBufferLayout(a,b) {
    return JSON.stringify(a)===JSON.stringify(b);
}
module.exports={normalizeBufferLayout,sameBufferLayout};
