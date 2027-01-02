import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {resolve,isAbsolute} from 'node:path';
const require=createRequire(import.meta.url);
const [root,out,request]=process.argv.slice(2);if(![root,out,request].every(isAbsolute))throw Error('BF3 worker needs absolute trusted paths');
const packageJson=JSON.parse(readFileSync(resolve(root,'node_modules/@cocos/ccbuild/package.json'),'utf8'));
if(packageJson.version!=='2.3.16')throw Error('BF3 pinned ccbuild required');
const {buildEngine}=require('@cocos/ccbuild'),o=JSON.parse(readFileSync(request,'utf8'));
const expect=JSON.stringify(o.flags),flags={...o.flags};
let warningCount=0;const original={...console};
console.debug=console.log=console.info=()=>{};console.warn=(...args)=>{warningCount++;if(warningCount<=12)original.error(...args.map(v=>String(v).slice(0,500)));};
try{
 const result=await buildEngine({engine:root,out,platform:'HTML5',mode:'BUILD',moduleFormat:'esm',features:[...o.features],flags,nativeCodeBundleMode:'both',split:o.split,compress:false,sourceMap:true});
 if(JSON.stringify(flags)!==expect)throw Error('BF3 compiler flags drift');
 process.stdout.write(JSON.stringify({result,warningCount,flags})+'\n');
}finally{console.debug=original.debug;console.log=original.log;console.info=original.info;console.warn=original.warn;}
