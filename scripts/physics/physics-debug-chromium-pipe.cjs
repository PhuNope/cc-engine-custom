'use strict';
// Narrow CDP request/reply client over inherited private pipes. Not a
// network DevTools server, arbitrary command bridge or event queue.
const MAX_MESSAGE=1024*1024;
// The startup owner starts this deadline at launch, before the first CDP
// write. A late version reply cannot extend the DOM or clean-exit deadline.
const COLD_START_LIMIT_MS=25000;

class ChromiumDebugPipe {
    constructor(input,output){
        this.input=input;this.output=output;
        this.chunks=[];this.bytes=0;this.pending=null;this.nextId=1;this.closed=false;this.closeReason=null;
        output.on('data',chunk=>this.read(chunk));
        for(const [side,stream] of [['input',input],['output',output]]){
            stream.on('error',()=>this.close(side+'-error'));
            stream.on('close',()=>this.close(side+'-close'));
        }
        output.on('end',()=>this.close('output-eof'));
    }
    read(chunk){
        if(this.closed)return;
        if(!Buffer.isBuffer(chunk)){this.close('invalid-chunk');return;}
        let offset=0;
        while(offset<chunk.length&&!this.closed){
            const end=chunk.indexOf(0,offset);
            const part=chunk.subarray(offset,end===-1?chunk.length:end);
            if(part.length>MAX_MESSAGE-this.bytes){this.close('message-budget');return;}
            this.chunks.push(part);this.bytes+=part.length;
            if(end===-1)return;
            let message;
            try{message=JSON.parse(Buffer.concat(this.chunks,this.bytes).toString('utf8'));}
            catch{this.close('invalid-json');return;}
            this.chunks=[];this.bytes=0;offset=end+1;
            // Events have no request ID; do not retain or log them.
            if(!message||typeof message!=='object'){this.close('invalid-message');return;}
            if(!Object.hasOwn(message,'id'))continue;
            const pending=this.pending;
            if(!pending||message.id!==pending.id||message.sessionId!==pending.sessionId){
                this.close('reply-mismatch');return;
            }
            this.pending=null;clearTimeout(pending.timer);
            if(message.error||!message.result||typeof message.result!=='object'){
                pending.reject(new Error('Chromium debug command failed'));
            }else pending.resolve(message.result);
        }
    }
    // Only the cold-start probe can wait for process initialization.
    // This fixed, session-free command cannot extend a game command.
    firstBrowserVersion(){
        if(this.nextId!==1)return Promise.reject(new Error('Version probe requires first command'));
        return this.#send('Browser.getVersion',{},undefined,COLD_START_LIMIT_MS);
    }
    command(method,params={},sessionId,timeoutMs=2000){
        if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>8000)return Promise.reject(new Error('Invalid Chromium deadline'));
        return this.#send(method,params,sessionId,timeoutMs);
    }
    #send(method,params,sessionId,timeoutMs){
        if(this.closed||this.pending)return Promise.reject(new Error('Chromium debug pipe unavailable'));
        const id=this.nextId++;
        const data=JSON.stringify({id,method,params,...(sessionId?{sessionId}:{})});
        if(Buffer.byteLength(data)>MAX_MESSAGE)return Promise.reject(new Error('Chromium command exceeds budget'));
        return new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>this.close('command-deadline'),timeoutMs);
            this.pending={id,sessionId,resolve,reject,timer};
            try{this.input.write(data+'\0',error=>{if(error)this.close('write-error');});}
            catch{this.close('write-error');}
        });
    }
    close(reason='explicit-close'){
        if(this.closed)return;
        // First cause is sticky: destroy-induced stream events cannot replace it.
        this.closed=true;this.closeReason=reason;this.chunks=[];this.bytes=0;
        if(this.pending){
            const pending=this.pending;this.pending=null;clearTimeout(pending.timer);
            pending.reject(new Error('Chromium debug pipe closed: '+this.closeReason));
        }
        this.input.destroy();this.output.destroy();
    }
}
module.exports={ChromiumDebugPipe,COLD_START_LIMIT_MS};
