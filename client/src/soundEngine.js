// Procedural Web Audio API SFX + Smoky Noir Jazz/Blues Pub Music Synthesizer

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.musicEnabled = true;
    this.sfxVolume = 0.85;
    this.musicVolume = 0.7;
    this.ambienceStarted = false;
    this.ambienceGain = null;
    this.musicGain = null;
    this.sfxMasterGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
  }

  ensureContext() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
      this.sfxMasterGain = this.ctx.createGain();
      this.sfxMasterGain.gain.value = this.enabled ? this.sfxVolume : 0;
      this.sfxMasterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  getSfxDest() {
    const ctx = this.ensureContext();
    return this.sfxMasterGain || ctx.destination;
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.sfxMasterGain && this.ctx) {
      this.sfxMasterGain.gain.setTargetAtTime(this.enabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.08);
    }
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(this.enabled ? 0.035 * this.sfxVolume : 0, this.ctx.currentTime, 0.15);
    }
  }

  setSfxVolume(vol) {
    this.sfxVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.sfxMasterGain && this.ctx) {
      this.sfxMasterGain.gain.setTargetAtTime(this.enabled ? this.sfxVolume : 0, this.ctx.currentTime, 0.06);
    }
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(this.enabled ? 0.035 * this.sfxVolume : 0, this.ctx.currentTime, 0.12);
    }
  }

  setMusicVolume(vol) {
    this.musicVolume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled ? 0.2 * this.musicVolume : 0, this.ctx.currentTime, 0.15);
    }
  }

  setMusicEnabled(flag) {
    this.musicEnabled = Boolean(flag);
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.musicEnabled ? 0.2 * this.musicVolume : 0, this.ctx.currentTime, 0.25);
    }
  }

  createNoiseBuffer(durationSec) {
    const ctx = this.ensureContext();
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  startAmbience() {
    if (this.ambienceStarted) return;
    const ctx = this.ensureContext();
    this.ambienceStarted = true;

    // 1. Subtle dark pub room air
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(3.0);
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 170;

    const gain = ctx.createGain();
    gain.gain.value = this.enabled ? 0.035 * this.sfxVolume : 0;
    this.ambienceGain = gain;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();

    // 2. Smoky Noir Jazz / Slow Blues Lounge Loop (D minor 12-bar walking bass + muffled Rhodes chords + soft brush)
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.musicEnabled ? 0.2 * this.musicVolume : 0;
    this.musicGain.connect(ctx.destination);
    this.startNoirJazzLoop();
  }

  startNoirJazzLoop() {
    if (this.musicTimer) return;
    // Slow noir tempo (~76 BPM -> beat = 780ms)
    const bassLine = [
      73.42, 87.31, 98.0, 103.83, // Dm: D2 F2 G2 Ab2
      110.0, 98.0, 87.31, 82.41,  // A2 G2 F2 E2
      98.0, 116.54, 130.81, 110.0, // Gm: G2 Bb2 C3 A2
      110.0, 103.83, 98.0, 82.41   // A7 turnaround
    ];
    const chords = [
      [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
      [146.83, 174.61, 220.0, 261.63, 329.63], // Dm9
      [196.0, 233.08, 293.66, 349.23],         // Gm7
      [110.0, 138.59, 196.0, 233.08]           // A7b9 (noir tension!)
    ];

    const playBeat = () => {
      if (!this.ctx || !this.musicEnabled || this.ctx.state !== 'running') return;
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const step = this.musicStep % bassLine.length;

      // Upright plucked acoustic bass
      const bassOsc = ctx.createOscillator();
      const bassFilt = ctx.createBiquadFilter();
      const bassEnv = ctx.createGain();
      bassOsc.type = 'triangle';
      bassOsc.frequency.setValueAtTime(bassLine[step], t);
      bassFilt.type = 'lowpass';
      bassFilt.frequency.setValueAtTime(260, t);
      bassEnv.gain.setValueAtTime(0.001, t);
      bassEnv.gain.linearRampToValueAtTime(0.42, t + 0.025);
      bassEnv.gain.exponentialRampToValueAtTime(0.001, t + 0.68);
      bassOsc.connect(bassFilt);
      bassFilt.connect(bassEnv);
      bassEnv.connect(this.musicGain);
      bassOsc.start(t);
      bassOsc.stop(t + 0.72);

      // Soft muffled noir Rhodes chord every 4 beats
      if (step % 4 === 0) {
        const chord = chords[Math.floor(step / 4) % chords.length];
        for (const freq of chord) {
          const o = ctx.createOscillator();
          const g = ctx.createGain();
          const lp = ctx.createBiquadFilter();
          o.type = 'sine';
          o.frequency.setValueAtTime(freq, t);
          lp.type = 'lowpass';
          lp.frequency.value = 620;
          g.gain.setValueAtTime(0.001, t);
          g.gain.linearRampToValueAtTime(0.075, t + 0.14);
          g.gain.exponentialRampToValueAtTime(0.001, t + 2.75);
          o.connect(lp);
          lp.connect(g);
          g.connect(this.musicGain);
          o.start(t);
          o.stop(t + 2.8);
        }
      }

      // Soft jazz snare brush shimmer on beats 1 & 3
      if (step % 2 === 1) {
        const br = ctx.createBufferSource();
        br.buffer = this.createNoiseBuffer(0.14);
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.value = 3400;
        hp.Q.value = 1.2;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.055, t);
        bg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
        br.connect(hp);
        hp.connect(bg);
        bg.connect(this.musicGain);
        br.start(t);
        br.stop(t + 0.14);
      }

      this.musicStep += 1;
    };

    this.musicTimer = setInterval(playBeat, 780);
  }

  playCardHover() {
    if (!this.enabled) return;
    const now = performance.now();
    if (this._lastHoverAt && now - this._lastHoverAt < 90) return;
    this._lastHoverAt = now;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(0.055);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2400, t);
    bp.Q.value = 2.2;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.042, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    src.connect(bp);
    bp.connect(gain);
    gain.connect(this.getSfxDest());
    src.start(t);
    src.stop(t + 0.055);
  }

  playCardDealRiffle(count = 5) {
    if (!this.enabled) return;
    const n = Math.max(1, Math.min(8, count));
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        if (!this.enabled) return;
        const ctx = this.ensureContext();
        const t = ctx.currentTime;
        const src = ctx.createBufferSource();
        src.buffer = this.createNoiseBuffer(0.07);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1500 + i * 110, t);
        bp.Q.value = 1.7;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.085, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(this.getSfxDest());
        src.start(t);
        src.stop(t + 0.07);
      }, i * 75);
    }
  }

  playCardSelect() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(540, t);
    osc.frequency.exponentialRampToValueAtTime(260, t + 0.045);
    gain.gain.setValueAtTime(0.07, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(gain);
    gain.connect(this.getSfxDest());
    osc.start(t);
    osc.stop(t + 0.055);

    // Subtle crisp cardstock snap layered on top of click
    const snap = ctx.createBufferSource();
    snap.buffer = this.createNoiseBuffer(0.045);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1900;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.065, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    snap.connect(hp);
    hp.connect(sg);
    sg.connect(this.getSfxDest());
    snap.start(t);
    snap.stop(t + 0.045);
  }

  playCardThrow() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(0.22);

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1600, t);
    filter.frequency.exponentialRampToValueAtTime(420, t + 0.18);
    filter.Q.value = 1.6;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getSfxDest());
    src.start(t);
    src.stop(t + 0.22);
  }

  playCardFlip() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(0.11);

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.setValueAtTime(1400, t);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.1);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.getSfxDest());
    src.start(t);
    src.stop(t + 0.11);
  }

  playDiceShake() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    for (let i = 0; i < 8; i++) {
      const off = i * 0.065 + Math.random() * 0.02;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(900 + Math.random() * 1400, t + off);
      osc.frequency.exponentialRampToValueAtTime(320, t + off + 0.03);
      g.gain.setValueAtTime(0.09, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.035);
      osc.connect(g);
      g.connect(this.getSfxDest());
      osc.start(t + off);
      osc.stop(t + off + 0.04);
    }
  }

  playTableSlam() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const thud = ctx.createOscillator();
    const g = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(120, t);
    thud.frequency.exponentialRampToValueAtTime(36, t + 0.24);
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    thud.connect(g);
    g.connect(this.getSfxDest());
    thud.start(t);
    thud.stop(t + 0.3);

    const slap = ctx.createBufferSource();
    slap.buffer = this.createNoiseBuffer(0.12);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 650;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.32, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    slap.connect(lp);
    lp.connect(sg);
    sg.connect(this.getSfxDest());
    slap.start(t);
    slap.stop(t + 0.12);
  }

  playPoisonDrink(fatal = false) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    // Bubbling toxic glugs
    for (let i = 0; i < 4; i++) {
      const off = i * 0.22;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(220 + i * 35, t + off);
      osc.frequency.exponentialRampToValueAtTime(480 + i * 40, t + off + 0.12);
      g.gain.setValueAtTime(0.14, t + off);
      g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.15);
      osc.connect(g);
      g.connect(this.getSfxDest());
      osc.start(t + off);
      osc.stop(t + off + 0.16);
    }
    if (fatal) {
      // Eerie descending toxic death drone
      const d = ctx.createOscillator();
      const dg = ctx.createGain();
      d.type = 'sawtooth';
      d.frequency.setValueAtTime(145, t + 0.9);
      d.frequency.exponentialRampToValueAtTime(42, t + 2.1);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      dg.gain.setValueAtTime(0.22, t + 0.9);
      dg.gain.exponentialRampToValueAtTime(0.001, t + 2.2);
      d.connect(lp);
      lp.connect(dg);
      dg.connect(this.getSfxDest());
      d.start(t + 0.9);
      d.stop(t + 2.25);
    }
  }

  playSpotOn() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    const notes = [293.66, 369.99, 440.0, 587.33];
    notes.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(f, t + i * 0.08);
      g.gain.setValueAtTime(0.15, t + i * 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.08 + 0.55);
      o.connect(g);
      g.connect(this.getSfxDest());
      o.start(t + i * 0.08);
      o.stop(t + i * 0.08 + 0.6);
    });
  }

  playEmoteSfx(emote) {
    if (!this.enabled) return;
    if (emote === 'SLAM') {
      this.playTableSlam();
    } else if (emote === 'LAUGH') {
      const ctx = this.ensureContext();
      const t = ctx.currentTime;
      for (let i = 0; i < 4; i++) {
        const off = i * 0.13;
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        o.frequency.setValueAtTime(240 - i * 18, t + off);
        o.frequency.exponentialRampToValueAtTime(160 - i * 12, t + off + 0.09);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 700;
        g.gain.setValueAtTime(0.09, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.1);
        o.connect(lp);
        lp.connect(g);
        g.connect(this.getSfxDest());
        o.start(t + off);
        o.stop(t + off + 0.11);
      }
    } else if (emote === 'SWEAT') {
      this.playHeartbeat();
    } else {
      this.playCardSelect();
    }
  }

  playLiarCall() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;

    const freqs = [110, 164.8, 220];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 0.88, t + 0.9);

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(900, t);
      filter.frequency.exponentialRampToValueAtTime(220, t + 0.9);

      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.95);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getSfxDest());
      osc.start(t);
      osc.stop(t + 1.0);
    }
  }

  playDevilStinger() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;

    const freqs = [92.5, 130.81, 185.0, 261.63];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.linearRampToValueAtTime(f * 0.94, t + 1.4);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(300, t + 1.4);

      gain.gain.setValueAtTime(0.09, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.45);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.getSfxDest());
      osc.start(t);
      osc.stop(t + 1.5);
    }
  }

  playCylinderSpin() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const offset = i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1800 + i * 70, t + offset);
      gain.gain.setValueAtTime(0.06, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.025);
      osc.connect(gain);
      gain.connect(this.getSfxDest());
      osc.start(t + offset);
      osc.stop(t + offset + 0.03);
    }
  }

  playHeartbeat() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;
    for (const offset of [0, 0.24]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(68, t + offset);
      osc.frequency.exponentialRampToValueAtTime(34, t + offset + 0.16);
      gain.gain.setValueAtTime(0.28, t + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, t + offset + 0.18);
      osc.connect(gain);
      gain.connect(this.getSfxDest());
      osc.start(t + offset);
      osc.stop(t + offset + 0.2);
    }
  }

  playDryClick() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(2400, t);
    osc.frequency.exponentialRampToValueAtTime(480, t + 0.035);
    gain.gain.setValueAtTime(0.22, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.045);

    osc.connect(gain);
    gain.connect(this.getSfxDest());
    osc.start(t);
    osc.stop(t + 0.05);
  }

  playGunshot() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const t = ctx.currentTime;

    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(160, t);
    punch.frequency.exponentialRampToValueAtTime(28, t + 0.32);
    punchGain.gain.setValueAtTime(0.65, t);
    punchGain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    punch.connect(punchGain);
    punchGain.connect(ctx.destination);
    punch.start(t);
    punch.stop(t + 0.36);

    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(1.1);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(4200, t);
    filter.frequency.exponentialRampToValueAtTime(260, t + 0.95);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.7, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 1.05);

    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(ctx.destination);
    noise.start(t);
    noise.stop(t + 1.1);
  }
}
