/** Um relógio de simulação compartilhado; velocidade de reprodução não muda o modelo. */
export class SimulationClock {
  constructor(horizon) { this.horizon=horizon;this.time=0;this.rate=1;this.playing=false;this.lastWall=null; }
  seek(time) { if(!Number.isFinite(time)) throw new Error('Tempo inválido');this.time=Math.max(0,Math.min(this.horizon,time));this.lastWall=null; }
  play(){this.playing=true;this.lastWall=null;}
  pause(){this.playing=false;this.lastWall=null;}
  tick(wallMs){
    if(!this.playing) return this.time;
    if(this.lastWall!==null) this.time=Math.min(this.horizon,this.time+Math.max(0,wallMs-this.lastWall)/1000*this.rate);
    this.lastWall=wallMs;
    if(this.time>=this.horizon) this.pause();
    return this.time;
  }
}
