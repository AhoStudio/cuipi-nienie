// Pressure controls the soft clay sound. Individual shell failures add short, staggered transients.
class OsmanthusAudio {
  constructor(context,output){
    this.ctx=context;this.output=output;this.bus=null;this.bed=null;
    this.nextGrain=0;this.lastLoad=0;
    this.pendingSnaps=0;this.pendingGrit=0;this.nextSnap=0;
    const noise=context.createBuffer(1,Math.ceil(context.sampleRate*2.17),context.sampleRate);
    const samples=noise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
    this.noise=noise;
  }
  voice(){
    if(this.bus)return;
    const c=this.ctx,t=c.currentTime;
    this.bus=c.createGain();this.bus.gain.value=.84;this.bus.connect(this.output);
    const source=c.createBufferSource(),filter=c.createBiquadFilter(),gain=c.createGain();
    source.buffer=this.noise;source.loop=true;filter.type='bandpass';filter.Q.value=.73;
    gain.gain.value=0;source.connect(filter);filter.connect(gain);gain.connect(this.bus);
    source.start(t,Math.random());this.bed={source,filter,gain};
    this.nextGrain=t;this.nextSnap=t;
  }
  fleck(at,hz,q,amplitude,length){
    const c=this.ctx,s=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain();
    s.buffer=this.noise;s.playbackRate.value=.86+Math.random()*.38;
    f.type='bandpass';f.frequency.setValueAtTime(hz,at);f.frequency.exponentialRampToValueAtTime(hz*.6,at+length);f.Q.value=q;
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(amplitude,at+.003);
    g.gain.exponentialRampToValueAtTime(.0001,at+length);
    s.connect(f);f.connect(g);g.connect(this.bus);s.start(at,Math.random()*1.6);s.stop(at+length+.012);
    s.onended=()=>{s.disconnect();f.disconnect();g.disconnect();};
  }
  squish(at,level,wet){
    const c=this.ctx,osc=c.createOscillator(),g=c.createGain();
    const hz=145+Math.random()*95+wet*48;
    osc.type='sine';osc.frequency.setValueAtTime(hz,at);osc.frequency.exponentialRampToValueAtTime(54+Math.random()*31,at+.095);
    g.gain.setValueAtTime(.0001,at);g.gain.exponentialRampToValueAtTime(.065*level+.004,at+.014);
    g.gain.exponentialRampToValueAtTime(.0001,at+.145);
    osc.connect(g);g.connect(this.bus);osc.start(at);osc.stop(at+.16);
    osc.onended=()=>{osc.disconnect();g.disconnect();};
  }
  update(load,shear,wet,snaps,grit){
    if(load<.018||this.ctx.state!=='running'){this.stop();return;}
    this.voice();
    const t=this.ctx.currentTime,bed=this.bed;
    const undulate=.75+.15*Math.sin(t*14.2)+.10*Math.sin(t*23.5+.7);
    bed.gain.gain.setTargetAtTime((.060+.105*wet+.13*shear)*load*undulate,t,.048);
    bed.filter.frequency.setTargetAtTime(480+320*load+880*shear+90*Math.sin(t*4.7),t,.055);
    bed.source.playbackRate.setTargetAtTime(.62+.38*load+.55*shear+.10*Math.sin(t*3.7),t,.09);
    this.pendingSnaps=Math.min(18,this.pendingSnaps+snaps);
    this.pendingGrit=Math.min(16,this.pendingGrit+grit);
    if(t>=this.nextSnap&&(this.pendingSnaps||this.pendingGrit)){
      const sharp=this.pendingSnaps>0,count=Math.min(sharp?4:3,sharp?this.pendingSnaps:this.pendingGrit);
      for(let i=0;i<count;i++){
        const at=t+.009+i*(.016+Math.random()*.023);
        this.fleck(at,sharp?1850+Math.random()*2800:900+Math.random()*1700,.65+Math.random()*.9,
          (sharp?.45:.22)*(.65+.35*load),sharp?.043+Math.random()*.045:.075+Math.random()*.06);
        if(sharp&&i===0)this.fleck(at+.020,1200+Math.random()*700,.8,.21,.078);
      }
      if(sharp)this.pendingSnaps-=count;else this.pendingGrit-=count;
      this.nextSnap=t+.082;
    }
    if(t>=this.nextGrain||load-this.lastLoad>.28){
      this.squish(t+.005,load*(.46+wet*.38+shear*.5),wet);
      this.fleck(t+.032,580+Math.random()*660,.87,.16*load+.008,.12+Math.random()*.09);
      this.nextGrain=t+(.21+Math.random()*.19)/(1+.82*shear);
    }
    this.lastLoad=load;
  }
  stop(immediate=false){
    this.lastLoad=0;this.pendingSnaps=0;this.pendingGrit=0;
    if(!this.bus)return;
    const t=this.ctx.currentTime,bus=this.bus,bed=this.bed,tail=immediate?.014:.17;
    bus.gain.cancelScheduledValues(t);bus.gain.setTargetAtTime(0,t,tail/5);
    bed.source.stop(t+tail);
    bed.source.onended=()=>{bed.source.disconnect();bed.filter.disconnect();bed.gain.disconnect();bus.disconnect();};
    this.bed=null;this.bus=null;
  }
}
