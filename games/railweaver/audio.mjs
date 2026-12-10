export class RailwayAudio {
  updateSettings(settings) {
    this.settings = settings;
    if (!this.context) return;
    this.music.gain.setTargetAtTime(settings.music, this.context.currentTime, .08);
    this.effects.gain.setTargetAtTime(settings.effects, this.context.currentTime, .08);
  }
  unlock() {
    if (!this.context && (this.settings.music || this.settings.effects)) {
      const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
      if (!Audio) return;
      this.context = new Audio();
      this.music = this.context.createGain();
      this.effects = this.context.createGain();
      this.music.connect(this.context.destination);
      this.effects.connect(this.context.destination);
      this.updateSettings(this.settings);
      this.nextMusic = 0;
      this.beat = 0;
      this.nextChuff = 0;
      this.nextWind = 0;
      const length = this.context.sampleRate * 2;
      this.noiseBuffer = this.context.createBuffer(1,length,this.context.sampleRate);
      const wave = this.noiseBuffer.getChannelData(0);
      for (let i=0;i<length;i++) wave[i]=Math.random()*2-1;
    }
    if (this.context?.state === 'suspended') this.context.resume().catch(()=>{});
  }
  tone(bus,freq,duration,volume,delay=0,shape='sine',drop=1) {
    const ctx=this.context;
    if (!ctx || ctx.state!=='running') return;
    const time=ctx.currentTime+delay;
    const o=ctx.createOscillator(),g=ctx.createGain();
    o.type=shape;
    o.frequency.setValueAtTime(freq,time);
    o.frequency.exponentialRampToValueAtTime(freq*drop,time+duration);
    g.gain.setValueAtTime(.0001,time);
    g.gain.exponentialRampToValueAtTime(volume,time+.035);
    g.gain.exponentialRampToValueAtTime(.0001,time+duration);
    o.connect(g).connect(bus);
    o.start(time); o.stop(time+duration+.01);
    o.onended=()=>{ o.disconnect(); g.disconnect(); };
  }
  noise(frequency,length,volume) {
    const ctx=this.context;
    if (!ctx || ctx.state!=='running') return;
    const time=ctx.currentTime;
    const source=ctx.createBufferSource(), filter=ctx.createBiquadFilter(), gain=ctx.createGain();
    source.buffer=this.noiseBuffer;
    filter.type='lowpass'; filter.frequency.value=frequency;
    gain.gain.setValueAtTime(.0001,time);
    gain.gain.linearRampToValueAtTime(volume,time+.035);
    gain.gain.exponentialRampToValueAtTime(.0001,time+length);
    source.connect(filter).connect(gain).connect(this.effects);
    source.start(time,Math.random()*.7,length);
    source.onended=()=>{ source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }
  whistle() {
    this.unlock();
    for (const [i,note] of [405,512,610].entries()) this.tone(this.effects,note,.85,.05,i*.045,'triangle',.91);
  }
  build() {
    this.unlock();
    this.tone(this.effects,204,.17,.15,0,'triangle',.62);
    this.tone(this.effects,410,.12,.08,.045,'sine',.66);
  }
  update(model, focused) {
    const ctx=this.context;
    if (!ctx || ctx.state!=='running' || document.hidden) return;
    const now=ctx.currentTime;
    if (this.settings.music && now>=this.nextMusic) {
      const chords=[[130.81,196,261.63,329.63],[110,164.81,261.63,329.63],[87.31,174.61,220,261.63],[98,146.83,196,293.66]];
      const c=chords[Math.floor(this.beat/8)%4];
      const i=this.beat%8;
      this.tone(this.music,c[[0,2,3,1,2,3,1,2][i]],1.7,i===0?.2:.11,0,i===0?'sine':'triangle');
      if (i===0) this.tone(this.music,c[1]*.5,3.7,.16,0);
      this.beat++;
      this.nextMusic=now+.63;
    }
    if (!this.settings.effects || !model.motion) return;
    if (now>this.nextWind) {
      const storm=model.weatherOn && !['Clear','Fog'].includes(model.weather);
      this.noise(storm?1020:520,1.1,storm?.045:.022);
      this.nextWind=now+.98;
    }
    if (focused?.speed>.15 && now>this.nextChuff) {
      const steam=['pioneer','highland','express','heritage'].includes(focused.loco);
      this.noise(steam?430:225,.17,steam?.15:.07);
      this.tone(this.effects,68+focused.speed*16,.13,.035,0,'triangle',.8);
      this.nextChuff=now+.5/(.65+focused.speed);
    }
    if (focused?.activity && focused.activity!==this.lastActivity) {
      this.noise(690,.12,.12);
      this.tone(this.effects,573,.28,.06,.1);
    }
    this.lastActivity=focused?.activity;
  }
  close() {
    this.context?.close().catch(()=>{});
    this.context=undefined;
  }
}
