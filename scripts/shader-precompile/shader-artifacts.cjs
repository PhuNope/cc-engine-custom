'use strict';
const { createHash } = require('node:crypto');
const { planShaders } = require('./shader-plan.cjs');
const MAX_ARTIFACTS = 4096;
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL = 64 * 1024 * 1024;
const MAX_EDGES = 16384;
const MAX_CLOSURE_REFS = 65536;
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const digest = value => hash(JSON.stringify(value));
function record(value, keys, label) {
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        ![Object.prototype, null].includes(Object.getPrototypeOf(value)) ||
        Object.keys(value).some(k => !keys.includes(k)) || keys.some(k => !Object.hasOwn(value, k))) {
        throw Error('Invalid '+label);
    }
}
function sha(value) {
    if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw Error('Invalid artifact SHA-256');
    return value;
}
function readManifest(manifest) {
    record(manifest, ['version','artifacts'], 'artifact manifest');
    if (manifest.version !== 1 || !Array.isArray(manifest.artifacts) || manifest.artifacts.length > MAX_ARTIFACTS) throw Error('Invalid artifact manifest version or count');
    const artifacts = new Map();
    let edges = 0;
    for (const item of manifest.artifacts) {
        record(item, ['sha256','bytes','dependencies'], 'artifact record');
        const id = sha(item.sha256);
        if (artifacts.has(id)) throw Error('Duplicate artifact: '+id);
        if (!Number.isSafeInteger(item.bytes) || item.bytes < 1 || item.bytes > MAX_BYTES ||
            !Array.isArray(item.dependencies) || (edges += item.dependencies.length) > MAX_EDGES) throw Error('Invalid artifact size or dependency count: '+id);
        const dependencies = [...new Set(item.dependencies.map(sha))].sort();
        if (dependencies.length !== item.dependencies.length) throw Error('Duplicate artifact dependency: '+id);
        artifacts.set(id, {sha256:id, bytes:item.bytes, dependencies});
    }
    // Validate even unused records, without recursive stack growth.
    const counts = new Map(), dependents = new Map(), ready = [];
    for (const [id,item] of artifacts) {
        counts.set(id,item.dependencies.length);
        if (!item.dependencies.length) ready.push(id);
        for (const dep of item.dependencies) {
            if (!artifacts.has(dep)) throw Error('Missing artifact dependency: '+dep);
            if (!dependents.has(dep)) dependents.set(dep,[]);
            dependents.get(dep).push(id);
        }
    }
    for (let i=0; i<ready.length; i++) {
        for (const id of dependents.get(ready[i]) ?? []) {
            const count=counts.get(id)-1;counts.set(id,count);
            if (!count) ready.push(id);
        }
    }
    if (ready.length !== artifacts.size) throw Error('Artifact dependency cycle');
    return artifacts;
}
function closure(artifacts,root) {
    const pending=[root], seen=new Set();
    while (pending.length) {
        const id=pending.pop();if(seen.has(id))continue;
        const item=artifacts.get(id);
        if(!item)throw Error('Missing shader artifact: '+id);
        seen.add(id);pending.push(...item.dependencies);
    }
    return [...seen].sort();
}

// Reader is synchronous and supplied by a trusted host. It must enforce its own
// I/O bound before returning a Buffer. No URL/path resolution or compiler here.
function verifyShaderArtifacts(request, manifest, readArtifact, metadataRoots=[]) {
    if (typeof readArtifact !== 'function') throw Error('Expected artifact reader');
    const plan=planShaders(request), artifacts=readManifest(manifest);
    const closures=new Map(), required=new Set(), jobs=[];
    let refs=0;
    for(const job of plan.jobs) {
        const root=job.variant.artifactSha256;
        if(!closures.has(root)) closures.set(root,closure(artifacts,root));
        const ids=closures.get(root);
        if((refs+=ids.length)>MAX_CLOSURE_REFS)throw Error('Shader artifact closure limit exceeded');
        for(const id of ids)required.add(id);
        const closureSha256=digest(ids.map(id=>artifacts.get(id)));
        jobs.push({planKey:job.key,compileKey:digest({planKey:job.key,closureSha256}),closureSha256,artifacts:ids.slice(),phase:job.phase,packages:job.packages});
    }
    // Metadata-only roots are verified but never become compile jobs.
    // Count their closures against the same budget as stage closures.
    if(!Array.isArray(metadataRoots)||metadataRoots.length>256)throw Error('Invalid metadata root count');
    for(const root of [...new Set(metadataRoots.map(sha))].sort()) {
        if(!closures.has(root))closures.set(root,closure(artifacts,root));
        const ids=closures.get(root);
        if((refs+=ids.length)>MAX_CLOSURE_REFS)throw Error('Shader artifact closure limit exceeded');
        for(const id of ids)required.add(id);
    }
    const selected=[...required].sort();
    const totalBytes=selected.reduce((total,id)=>total+artifacts.get(id).bytes,0);
    if(totalBytes>MAX_TOTAL)throw Error('Selected shader artifact byte budget exceeded');
    const snapshots=new Map();
    for(const id of selected) {
        const item=artifacts.get(id), bytes=readArtifact(id,item.bytes);
        if(!Buffer.isBuffer(bytes)||bytes.length!==item.bytes)throw Error('Shader artifact size mismatch: '+id);
        const snapshot=Buffer.from(bytes);
        if(hash(snapshot)!==id)throw Error('Shader artifact SHA-256 mismatch: '+id);
        snapshots.set(id,snapshot);
    }
    const report={version:1,status:'artifacts-verified',buildQualified:false,target:plan.target,
        planFingerprint:plan.fingerprint,totalBytes,artifacts:selected.map(id=>artifacts.get(id)),jobs};
    return {report:{...report,fingerprint:digest(report)},readVerifiedArtifact(id){
        const bytes=snapshots.get(sha(id));
        if(!bytes)throw Error('Artifact not verified: '+id);
        return Buffer.from(bytes);
    }};
}
module.exports={verifyShaderArtifacts};
