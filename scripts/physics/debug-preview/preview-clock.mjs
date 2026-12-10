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
    advance(now,step){
        if(!Number.isFinite(now)||now<this.#last)throw Error('Invalid preview clock time');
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
