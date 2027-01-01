'use strict';
const {createHash} = require('node:crypto');
const catalog = require('./feature-catalog.json');
const mandatoryFeatures=Object.freeze(['core','serialization','content']);
const order = (a,b) => a < b ? -1 : a > b ? 1 : 0;
const sorted = values => [...new Set(values)].sort(order);
const own = (value,key) => Object.hasOwn(value,key);
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
function list(value,label) {
    if (!Array.isArray(value) || value.length > 4096 || value.some(s=>typeof s !== 'string' || !s || s.length > 128)) throw Error('Invalid '+label);
    return sorted(value);
}

// Planning only. Target capabilities are design ceilings, not qualified device evidence.
function planFeatures(request) {
    if (!request || typeof request !== 'object' || Array.isArray(request) ||
        Object.keys(request).some(k=>!['version','target','enable','required','preserve','disable'].includes(k)) ||
        request.version !== 1 || typeof request.target !== 'string' || !own(catalog.targets,request.target)) throw Error('Invalid feature plan request v1 or target');
    const groups = ['enable','required','preserve','disable'];
    const inputs = Object.fromEntries(groups.map(k=>[k,list(own(request,k)?request[k]:[],k)]));
    for (const values of Object.values(inputs)) for (const id of values) {
        if (!own(catalog.features,id)) throw Error('Unknown feature: '+id);
    }
    const capabilities = new Set(catalog.targets[request.target]);
    const disabled = new Set(inputs.disable);
    const included = new Set(), reasons = new Map();
    const roots = [...mandatoryFeatures.map(id=>[id,'mandatory']),
        ...groups.slice(0,3).flatMap(kind=>inputs[kind].map(id=>[id,kind]))];
    // Walk separately per root to retain a deterministic dependency witness for each source.
    for (const [root,kind] of roots) {
        const pending = [[root,[]]], seen = new Set();
        while (pending.length) {
            const [id,parents] = pending.shift();
            const chain = [...parents,id];
            if (parents.includes(id)) throw Error('Feature cycle: '+chain.join(' -> '));
            if (seen.has(id)) continue;
            seen.add(id);
            if (disabled.has(id)) throw Error('Disabled required feature ('+kind+'): '+chain.join(' -> '));
            const feature = catalog.features[id];
            if (!feature) throw Error('Missing catalog dependency: '+id);
            for (const cap of feature.capabilities ?? []) if (!capabilities.has(cap)) {
                throw Error('Unsupported target capability '+cap+' for '+request.target+': '+chain.join(' -> '));
            }
            included.add(id);
            if (!reasons.has(id)) reasons.set(id,[]);
            reasons.get(id).push({kind,root,chain});
            for (const dep of sorted(feature.requires ?? [])) pending.push([dep,chain]);
        }
    }
    const ids = sorted(included);
    const result = {version:1,status:'planning-only',buildQualified:false,target:request.target,
        catalogSha256:digest(catalog),inputs,included:ids,
        excluded:Object.keys(catalog.features).filter(id=>!included.has(id)).sort(order),
        reasons:Object.fromEntries(ids.map(id=>[id,reasons.get(id)]))};
    return {...result,fingerprint:digest(result)};
}
module.exports = {planFeatures,mandatoryFeatures};
