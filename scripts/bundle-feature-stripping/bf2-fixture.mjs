import {mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {fixture} from './bf1-fixture.mjs';
import {canonical} from './bf1-discovery.mjs';
import {validatePlan} from './bf2-split.mjs';
export function runSplitFixture(out,mode,opts={}){
 const {snapshot,request}=fixture(mode,opts),root=join(out,'project');mkdirSync(root,{recursive:true});
 for(const f of snapshot.files){const p=join(root,f.path);mkdirSync(dirname(p),{recursive:true});writeFileSync(p,f.bytes);}
 const input=join(out,'request.json');writeFileSync(input,canonical(request));
 const cli=fileURLToPath(new URL('../feature-clipping/plan-project-cli.mjs',import.meta.url));
 const run=()=>spawnSync(process.execPath,[cli,'--bundle-split',root,process.env.COCOS_FEATURE_TYPESCRIPT,input],{encoding:'utf8',maxBuffer:9*1024*1024,timeout:120000});
 const r=run();if(r.status!==0)throw Error(r.stderr||String(r.error));
 const result=validatePlan(JSON.parse(r.stdout));for(const f of snapshot.files)if(!readFileSync(join(root,f.path)).equals(f.bytes))throw Error('BF2 modified source');
 writeFileSync(join(out,'report.json'),r.stdout);return result;
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const out=resolve(process.argv[2]);for(const mode of ['per-bundle','pack-all','custom','unknown','conflict']){
  const r=runSplitFixture(join(out,mode),['unknown','conflict'].includes(mode)?'per-bundle':mode,{dynamic:mode==='unknown',disable:mode==='conflict'});
  console.log(mode,r.status,r.modes.map(m=>[m.mode,m.chunks.length,m.sizes.startupSourceBytes,m.sizes.totalSourceBytes]),r.fingerprint);
 }
}
