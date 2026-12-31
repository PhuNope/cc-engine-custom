'use strict';
const {planFeatures}=require('./feature-plan.cjs');
/** An explicit inventory, not a claim that all engine built-ins are stripped. */
function planNativeEvents({target,authoredRoots,remoteBundleRoots,preserveRemoteEvents,disable=[]}){
    for(const v of [authoredRoots,remoteBundleRoots])if(!Array.isArray(v)||v.length>4096||v.some(x=>typeof x!=='string'||!x||x.length>128))throw Error('Explicit bounded event roots required');
    if(typeof preserveRemoteEvents!=='boolean')throw Error('Explicit remote preservation policy required');
    const required=authoredRoots.length?['serialized-events']:[];
    if(remoteBundleRoots.length)required.push('serialized-event-content');
    return planFeatures({version:1,target,required,preserve:preserveRemoteEvents?['serialized-event-content']:[],disable});
}
module.exports={planNativeEvents};
