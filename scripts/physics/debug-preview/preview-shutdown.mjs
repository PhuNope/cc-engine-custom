// Synchronous teardown policy, independent of DOM, solver and transport.
// Caller owns resource references and invokes this only once, after the
// tick/exchange loop has exited. An error never prevents later releases.
export function disposePreviewResources(actions,verify){
    let failed=false;
    for(const release of actions){
        try{release();}
        catch{failed=true;}
    }
    if(failed)throw Error('Preview resource cleanup failed');
    if(verify){
        try{verify();}
        catch{throw Error('Preview cleanup verification failed');}
    }
}
