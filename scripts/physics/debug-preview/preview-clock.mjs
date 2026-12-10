// Physics-only preview clock; independent of DOM, solver and transport.
// Drop excess wall time after stalls rather than accumulating a backlog.
const STEP_MS=1000/60;
const MAX_STEPS=4;

export class PreviewClock {
    #last;
    #remainder=0;
    constructor(now){
        if(!Number.isFinite(now)||now<0)throw Error('Invalid preview clock time');
        this.#last=now;
    }
    // Reset at an explicit control boundary; paused time and fractional
    // running debt must not leak into a later Resume or single Step.
    reset(now){
        this.#validate(now);
        this.#last=now;
        this.#remainder=0;
    }
    #validate(now){
        if(!Number.isFinite(now)||now<this.#last)throw Error('Invalid preview clock time');
    }
    advance(now,step){
        this.#validate(now);
        const elapsed=now-this.#last;
        this.#last=now;
        this.#remainder=Math.min(this.#remainder+elapsed,MAX_STEPS*STEP_MS);
        let count=0;
        while(this.#remainder+1e-9>=STEP_MS&&count<MAX_STEPS){
            this.#remainder=Math.max(0,this.#remainder-STEP_MS);
            count++;
            step(1/60);
        }
        return count;
    }
}


// Local playback policy only: no DOM, transport, credentials, or public
// command sink. The caller serializes commands and ticks with sampling.
export class PreviewPlayback {
    #clock;
    #step;
    #state='running';
    #completedSteps=0;
    constructor(now,step){
        if(typeof step!=='function')throw Error('Invalid preview step callback');
        this.#clock=new PreviewClock(now);
        this.#step=step;
    }
    snapshot(){
        return Object.freeze({state:this.#state,completedSteps:this.#completedSteps});
    }
    #ensureActive(){
        if(this.#state==='failed')throw Error('Preview playback failed');
    }
    #execute(dt){
        try{
            this.#step(dt);
            this.#completedSteps++;
        }catch(error){
            // An ambiguous or partial solver step cannot safely be retried.
            this.#state='failed';
            throw error;
        }
    }
    tick(now){
        this.#ensureActive();
        if(this.#state==='paused'){
            this.#clock.reset(now);
            return 0;
        }
        return this.#clock.advance(now,dt=>this.#execute(dt));
    }
    // Strict transitions. Return a local execution result only after the
    // operation completes. This is not a remote acknowledgement protocol.
    apply(command,now){
        this.#ensureActive();
        if(command==='pause'&&this.#state==='running'){
            this.#clock.reset(now);
            this.#state='paused';
        }else if(command==='resume'&&this.#state==='paused'){
            this.#clock.reset(now);
            this.#state='running';
        }else if(command==='step'&&this.#state==='paused'){
            this.#clock.reset(now);
            this.#execute(1/60);
        }else{
            throw Error('Invalid preview playback transition');
        }
        return this.snapshot();
    }
}
