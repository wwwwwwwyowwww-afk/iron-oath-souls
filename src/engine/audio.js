// Procedural Web Audio API Synthesizer for Souls-like Combat & Dynamic Boss Ambience

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.bgmGain = null;
    this.bgmTimer = null;
    this.bgmActive = false;
    this.bgmPhase2 = false;
    this.muted = false;
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.45;
      this.master.connect(this.ctx.destination);

      this.bgmGain = this.ctx.createGain();
      this.bgmGain.gain.value = 0;
      this.bgmGain.connect(this.master);
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.05);
    }
  }

  _noiseBuffer(duration = 0.4) {
    const sr = this.ctx.sampleRate;
    const len = Math.floor(sr * duration);
    const buf = this.ctx.createBuffer(1, len, sr);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      ch[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  playSwing(heavy = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const dur = heavy ? 0.34 : 0.22;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(dur);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = heavy ? 2.2 : 2.8;
    filter.frequency.setValueAtTime(heavy ? 480 : 680, t);
    filter.frequency.exponentialRampToValueAtTime(heavy ? 120 : 190, t + dur);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(heavy ? 0.55 : 0.38, t + 0.04);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + dur);
  }

  playHit(heavy = false, stagger = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;

    // Low impact punch
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 140 : 175, t);
    osc.frequency.exponentialRampToValueAtTime(36, t + (heavy ? 0.22 : 0.14));
    g.gain.setValueAtTime(heavy ? 0.75 : 0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (heavy ? 0.24 : 0.15));
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + 0.26);

    // Metallic armor clang
    const osc2 = this.ctx.createOscillator();
    const g2 = this.ctx.createGain();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(stagger ? 220 : (heavy ? 520 : 680), t);
    osc2.frequency.exponentialRampToValueAtTime(stagger ? 95 : 290, t + 0.18);
    g2.gain.setValueAtTime(0.18, t);
    g2.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc2.connect(g2);
    g2.connect(this.master);
    osc2.start(t);
    osc2.stop(t + 0.20);

    if (stagger) {
      this.playPoiseBreak();
    }
  }

  playPoiseBreak() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const freqs = [110, 165, 330];
    for (const f of freqs) {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.75, t + 0.85);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 0.88);
    }
  }

  playPlayerHit() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(125, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.24);
    g.gain.setValueAtTime(0.65, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.27);
  }

  playDodge(perfect = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.22);
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(520, t);
    flt.frequency.exponentialRampToValueAtTime(180, t + 0.20);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.22);

    if (perfect) {
      const o = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(660, t);
      o.frequency.exponentialRampToValueAtTime(990, t + 0.16);
      og.gain.setValueAtTime(0.22, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      o.connect(og);
      og.connect(this.master);
      o.start(t);
      o.stop(t + 0.24);
    }
  }

  playHeal() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t + idx * 0.06);
      g.gain.setValueAtTime(0.001, t + idx * 0.06);
      g.gain.linearRampToValueAtTime(0.20, t + idx * 0.06 + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, t + idx * 0.06 + 0.55);
      o.connect(g);
      g.connect(this.master);
      o.start(t + idx * 0.06);
      o.stop(t + idx * 0.06 + 0.6);
    });
  }

  playBonfire() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(0.7);
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(220, t);
    flt.frequency.exponentialRampToValueAtTime(640, t + 0.25);
    flt.frequency.exponentialRampToValueAtTime(140, t + 0.7);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.45, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.7);
    src.connect(flt);
    flt.connect(g);
    g.connect(this.master);
    src.start(t);
    src.stop(t + 0.72);
  }

  playFogWall() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(196, t);
    o.frequency.exponentialRampToValueAtTime(294, t + 0.75);
    g.gain.setValueAtTime(0.01, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.92);
  }

  playAnvil() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    [880, 1320, 2110].forEach((f, idx) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.22 / (idx + 1), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.55);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 0.58);
    });
  }

  playSlam() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(28, t + 0.45);
    g.gain.setValueAtTime(0.85, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    o.connect(g);
    g.connect(this.master);
    o.start(t);
    o.stop(t + 0.5);
  }

  playYouDied() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // Classic Souls deep toll + dissonant low drone
    const freqs = [65.41, 77.78, 98.0];
    freqs.forEach((f) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(f, t);
      o.frequency.exponentialRampToValueAtTime(f * 0.88, t + 2.6);
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(340, t);
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.26, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.7);
      o.connect(flt);
      flt.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 2.75);
    });
  }

  playBossFelled() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const chord = [130.81, 196.0, 261.63, 329.63, 392.0];
    chord.forEach((f, i) => {
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = i < 2 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, t + 2.5);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 2.6);
    });
  }

  startBossMusic(phase2 = false) {
    if (!this.ctx) return;
    this.bgmActive = true;
    this.bgmPhase2 = phase2;
    this.bgmGain.gain.setTargetAtTime(0.26, this.ctx.currentTime, 0.8);
    if (this.bgmTimer) return;

    let step = 0;
    const pattern1 = [98, 98, 116.54, 98, 130.81, 116.54, 98, 87.31];
    const pattern2 = [110, 130.81, 146.83, 130.81, 164.81, 146.83, 130.81, 116.54];
    this.bgmTimer = setInterval(() => {
      if (!this.bgmActive || !this.ctx) return;
      const t = this.ctx.currentTime;
      const seq = this.bgmPhase2 ? pattern2 : pattern1;
      const freq = seq[step % seq.length];

      // War drum beat on steps 0, 2, 4, 6
      if (step % 2 === 0) {
        const dOsc = this.ctx.createOscillator();
        const dg = this.ctx.createGain();
        dOsc.type = 'sine';
        dOsc.frequency.setValueAtTime(this.bgmPhase2 ? 95 : 80, t);
        dOsc.frequency.exponentialRampToValueAtTime(34, t + 0.24);
        dg.gain.setValueAtTime(0.45, t);
        dg.gain.exponentialRampToValueAtTime(0.001, t + 0.26);
        dOsc.connect(dg);
        dg.connect(this.bgmGain);
        dOsc.start(t);
        dOsc.stop(t + 0.27);
      }

      // Low gothic brass/cello drone note
      const o = this.ctx.createOscillator();
      const flt = this.ctx.createBiquadFilter();
      const g = this.ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(freq, t);
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(this.bgmPhase2 ? 620 : 380, t);
      g.gain.setValueAtTime(0.01, t);
      g.gain.linearRampToValueAtTime(0.18, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, t + (this.bgmPhase2 ? 0.36 : 0.48));
      o.connect(flt);
      flt.connect(g);
      g.connect(this.bgmGain);
      o.start(t);
      o.stop(t + 0.5);

      step++;
    }, this.bgmPhase2 ? 320 : 450);
  }

  setBossPhase2(phase2) {
    if (this.bgmPhase2 === phase2) return;
    this.bgmPhase2 = phase2;
    if (this.bgmActive) {
      this.stopBossMusic(0.1);
      setTimeout(() => this.startBossMusic(true), 120);
    }
  }

  stopBossMusic(fadeSec = 1.2) {
    this.bgmActive = false;
    if (this.bgmTimer) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, fadeSec * 0.35);
    }
  }
}
