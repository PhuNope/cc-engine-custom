'use strict';
const {createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const YAML=require('yaml');
const {bindEffectPasses}=require('./effect-passes.cjs');
const lock=require('./package-lock.json');
const pin=lock.packages['node_modules/yaml'];
if(require('yaml/package.json').version!==pin.version)throw Error('Unexpected effect YAML parser version; run npm ci');
const MAX_BYTES=512*1024,MAX_NODES=32768,MAX_DEPTH=32,MAX_ALIASES=256;
const blocked=new Set(['__proto__','prototype','constructor']);
const own=(obj,key)=>Object.hasOwn(obj,key);
const sha256=createHash('sha256')
    .update(readFileSync(__filename))
    .update(readFileSync(join(__dirname,'package-lock.json'))).digest('hex');

function keyOf(node) {
    if(!YAML.isScalar(node)||typeof node.value!=='string'||blocked.has(node.value))
        throw Error('Invalid or unsafe YAML mapping key');
    return node.value;
}
function isMerge(node) {
    return node.value==='<<'&&node.type===YAML.Scalar.PLAIN;
}

// Validate the real parser's AST before converting any aliases or merges.
// Keep only backwards references, disallow duplicate anchors, explicit tags,
// complex keys and cyclic/oversized expansion. No unrestricted doc.toJS().
function inspectTree(root) {
    const anchors=new Map(),targets=new Map();
    let nodes=0,aliases=0;
    function visit(node,depth) {
        if(++nodes>MAX_NODES||depth>MAX_DEPTH)throw Error('YAML AST limit exceeded');
        if(node===null)return;
        if(!YAML.isNode(node)||node.tag)throw Error('Unsupported explicit YAML tag or node');
        if(YAML.isAlias(node)) {
            if(++aliases>MAX_ALIASES)throw Error('YAML alias count limit exceeded');
            if(!anchors.has(node.source))throw Error('Unknown or forward YAML alias: '+node.source);
            targets.set(node,anchors.get(node.source));return;
        }
        if(node.anchor) {
            if(anchors.has(node.anchor))throw Error('Duplicate YAML anchor: '+node.anchor);
            anchors.set(node.anchor,node);
        }
        if(YAML.isMap(node)) {
            const keys=new Set();
            for(const pair of node.items) {
                const key=keyOf(pair.key);
                if(keys.has(key))throw Error('Duplicate YAML mapping key: '+key);
                keys.add(key);
                visit(pair.key,depth+1);visit(pair.value,depth+1);
            }
        } else if(YAML.isSeq(node)) {
            for(const item of node.items)visit(item,depth+1);
        } else if(!YAML.isScalar(node))throw Error('Unsupported YAML node');
    }
    visit(root,0);return targets;
}

function expandTree(root,targets) {
    let nodes=0,chars=0;
    const active=new Set();
    function charge(text) {
        chars+=text.length;
        if(chars>MAX_BYTES*4)throw Error('YAML expanded text limit exceeded');
    }
    function expand(node,depth) {
        if(++nodes>MAX_NODES||depth>MAX_DEPTH)throw Error('YAML expansion limit exceeded');
        if(node===null)return null;
        if(active.has(node))throw Error('Cyclic YAML alias');
        active.add(node);
        let value;
        if(YAML.isAlias(node)) {
            value=expand(targets.get(node),depth+1);
        } else if(YAML.isScalar(node)) {
            value=node.value;
            if(typeof value==='string')charge(value);
            else if(value!==null&&typeof value!=='boolean'&&
                !(typeof value==='number'&&Number.isFinite(value)))throw Error('Non-JSON YAML scalar');
        } else if(YAML.isSeq(node)) {
            value=node.items.map(item=>expand(item,depth+1));
        } else {
            value=Object.create(null);
            // YAML merge sequence: earlier mapping wins; explicit keys always win.
            for(const pair of node.items) {
                if(!isMerge(pair.key))continue;
                const merge=pair.value;
                const sources=YAML.isSeq(merge)?merge.items:[merge];
                if(!sources.length||sources.some(item=>!YAML.isAlias(item)))
                    throw Error('YAML merge requires mapping aliases');
                for(const alias of sources) {
                    const mapping=expand(alias,depth+1);
                    if(!mapping||Object.getPrototypeOf(mapping)!==null)throw Error('YAML merge requires mapping aliases');
                    for(const key of Object.keys(mapping)) {
                        charge(key);
                        if(!own(value,key))value[key]=mapping[key];
                    }
                }
            }
            for(const pair of node.items) {
                if(isMerge(pair.key))continue;
                const key=keyOf(pair.key);charge(key);
                value[key]=expand(pair.value,depth+1);
            }
        }
        active.delete(node);return value;
    }
    return expand(root,0);
}

function parseEffectMetadata(source) {
    if(typeof source!=='string'||Buffer.byteLength(source,'utf8')>MAX_BYTES||source.includes('\0'))
        throw Error('Invalid YAML metadata byte count or type');
    // Cocos metadata uses the YAML 1.2 core schema plus the bounded merge
    // semantics above. A directive must not switch schemas or define tags.
    if(/^[ \t]*%/m.test(source))throw Error('YAML directives are not supported');
    const doc=YAML.parseDocument(source,{version:'1.2',schema:'core',merge:false,
        strict:true,uniqueKeys:true,prettyErrors:false});
    if(doc.errors.length||doc.warnings.length)
        throw Error((doc.errors[0]||doc.warnings[0]).message);
    if(!YAML.isMap(doc.contents))throw Error('Effect YAML root must be a mapping');
    return expandTree(doc.contents,inspectTree(doc.contents));
}

const parser=Object.freeze({sha256,parse:parseEffectMetadata});
function bindYamlEffectPasses(request,descriptor,bytes,readExternal) {
    return bindEffectPasses(request,descriptor,bytes,parser,readExternal);
}
module.exports={parseEffectMetadata,bindYamlEffectPasses};
