export class Soundscape {
  constructor(profile) {this.profile=profile;this.lastNote=0;this.note=0;}
  start() {
    if (this.context) {if (this.context.state==='suspended') this.context.resume().catch(()=>{});return;}
    const Audio=globalThis.AudioContext||globalThis.webkitAudioContext;
    if (!Audio) return;
    this.context=new Audio();
    const c=this.context;
    this.master=c.createGain();this.master.gain.value=0;this.master.connect(c.destination);
    this.music=c.createGain();this.music.connect(this.master);
    this.effects=c.createGain();this.effects.connect(this.master);
    const buffer=c.createBuffer(1,c.sampleRate*3,c.sampleRate);
    const samples=buffer.getChannelData(0);
    let previous=0;
    for (let i=0;i<samples.length;i++) {
      previous=previous*0.93+(Math.random()*2-1)*0.07;
      samples[i]=previous;
    }
    this.wind=c.createBufferSource();this.wind.buffer=buffer;this.wind.loop=true;
    this.filter=c.createBiquadFilter();this.filter.type='lowpass';this.filter.frequency.value=600;
    this.windLevel=c.createGain();this.windLevel.gain.value=0.01;
    this.wind.connect(this.filter).connect(this.windLevel).connect(this.effects);this.wind.start();
    this.hum=c.createOscillator();this.hum.type='triangle';this.hum.frequency.value=54;
    this.humLevel=c.createGain();this.humLevel.gain.value=0;
    this.hum.connect(this.humLevel).connect(this.effects);this.hum.start();
  }
  tone(frequency,level,duration,output,type='sine') {
    const c=this.context;
    if (!c || c.state!=='running') return;
    const t=c.currentTime;
    const osc=c.createOscillator(),env=c.createGain();
    osc.type=type;osc.frequency.value=frequency;
    env.gain.setValueAtTime(0.0001,t);env.gain.exponentialRampToValueAtTime(level,t+Math.min(0.22,duration*0.3));
    env.gain.exponentialRampToValueAtTime(0.0001,t+duration);
    osc.connect(env).connect(output);osc.start();osc.stop(t+duration+0.02);
    osc.onended=()=>{osc.disconnect();env.disconnect();};
  }
  tick(state,weather,visible=true) {
    const c=this.context;
    if (!c) return;
    const time=c.currentTime;
    this.master.gain.setTargetAtTime(this.profile.muted||!visible?0:0.75,time,0.08);
    this.music.gain.setTargetAtTime(this.profile.music,time,0.08);
    this.effects.gain.setTargetAtTime(this.profile.effects,time,0.08);
    this.windLevel.gain.setTargetAtTime(0.045+weather.wind*0.21,time,0.32);
    this.filter.frequency.setTargetAtTime(300+weather.wind*660,time,0.3);
    const generator=state.buildings.some(b=>['generator','plant'].includes(b.kind)&&b.fuelRate>0);
    this.humLevel.gain.setTargetAtTime(generator?0.025:0,time,0.2);
    if (!visible || this.profile.muted) return;
    if (time>this.lastNote && this.profile.music) {
      const notes=[146.83,220,293.66,261.63,164.81,246.94,329.63,220];
      const pitch=notes[this.note%notes.length];
      this.tone(pitch,0.065,3.5,this.music);
      this.tone(pitch*1.5,0.018,2.6,this.music);
      if (this.note%4===0) this.tone(pitch/2,0.038,4.8,this.music);
      this.note++;this.lastNote=time+1.55;
    }
    if (Math.random()<0.07&&state.buildings.some(b=>b.kind==='fire'&&b.fuelRate>0)) this.tone(260+Math.random()*360,0.017,0.055,this.effects,'triangle');
  }
  build() {
    if (this.context) {
      this.tone(135,0.065,0.22,this.effects,'triangle');
      this.tone(312,0.025,0.16,this.effects,'triangle');
    }
  }
  close() {return this.context?.close();}
}
