// Run from a verified FC3 output's types directory: node unpack.mjs <empty-dir>
// Does not run game code, overwrite files or follow paths outside the new folder.
import {readFile,mkdir,writeFile,readdir,lstat,realpath} from 'node:fs/promises';
import {resolve,join,dirname} from 'node:path';
import {createHash} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
const fail=(ok,m)=>{if(!ok)throw Error(m);};
const dest=process.argv[2]&&resolve(process.argv[2]);
fail(dest&&process.argv.length===3,'usage: node unpack.mjs <new or empty directory>');
await mkdir(dest,{recursive:true});
fail((await lstat(dest)).isDirectory()&&await realpath(dest)===dest&&(await readdir(dest)).length===0,'destination must be plain and empty');
const src=new URL('./engine-types.json',import.meta.url),info=await lstat(src);
fail(info.isFile()&&info.size<=32*1024*1024,'invalid declaration archive');
const doc=JSON.parse(await readFile(src,'utf8'));
fail(doc.version===1&&Array.isArray(doc.files)&&doc.files.length<=4096,'invalid archive');
const seen=new Set();let total=0;
for(const item of doc.files){
 fail(typeof item.path==='string'&&item.path.startsWith('engine-types/')&&item.path.length<=400&&item.path.endsWith('.d.ts')&&item.path.split('/').every(s=>/^[A-Za-z0-9_@.-]+$/.test(s)&&!s.startsWith('.')&&!s.endsWith('.')&&!/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(s)),'invalid archive path');
 fail(!seen.has(item.path.toLowerCase())&&typeof item.text==='string'&&hash(item.text)===item.sha256,'duplicate or corrupt declaration');
 seen.add(item.path.toLowerCase());total+=Buffer.byteLength(item.text);fail(total<=24*1024*1024,'archive budget');
}
for(const item of doc.files){const path=join(dest,item.path);await mkdir(dirname(path),{recursive:true});await writeFile(path,item.text,{flag:'wx'});}
await writeFile(join(dest,'cc.d.ts'),await readFile(new URL('./cc.d.ts',import.meta.url)),{flag:'wx'});
console.log('FC3 declarations unpacked: '+doc.files.length+' source files');
