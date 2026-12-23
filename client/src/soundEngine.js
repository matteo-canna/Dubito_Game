// Sintetizzatore procedurale Web Audio per effetti sonori e jazz noir anni '20

const MUSIC_PIECES = [
  {
    // Brano 1: Re minore, lento noir da speakeasy (4/4, 32 battiti)
    name: 'fumo_mezzanotte',
    beatsPerBar: 4,
    calmBeatMs: 790,
    tenseBeatMs: 620,
    repeatsBeforeSwitch: 2,
    bass: [
      73.42, 87.31, 98.0, 103.83,
      110.0, 98.0, 87.31, 82.41,
      98.0, 116.54, 130.81, 110.0,
      110.0, 103.83, 98.0, 82.41,
      116.54, 110.0, 98.0, 87.31,
      82.41, 98.0, 116.54, 103.83,
      110.0, 123.47, 138.59, 110.0,
      73.42, 82.41, 87.31, 92.5
    ],
    chords: [
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [146.83, 174.61, 220.0, 246.94, 329.63],
      [196.0, 233.08, 293.66, 349.23],
      [110.0, 138.59, 196.0, 233.08],
      [116.54, 146.83, 174.61, 220.0, 261.63],
      [164.81, 196.0, 233.08, 293.66],
      [110.0, 138.59, 196.0, 233.08, 261.63],
      [146.83, 174.61, 220.0, 246.94]
    ],
    tenseChords: [
      [146.83, 174.61, 220.0, 277.18],
      [146.83, 174.61, 207.65, 246.94],
      [196.0, 233.08, 277.18, 329.63],
      [110.0, 138.59, 185.0, 233.08],
      [116.54, 146.83, 185.0, 233.08],
      [164.81, 196.0, 233.08, 277.18],
      [110.0, 138.59, 196.0, 233.08],
      [146.83, 174.61, 207.65, 277.18]
    ],
    lead: [
      0, 0, 587.33, 523.25,
      440.0, 0, 0, 392.0,
      0, 466.16, 523.25, 0,
      493.88, 440.0, 0, 0,
      0, 587.33, 523.25, 466.16,
      440.0, 0, 392.0, 0,
      349.23, 0, 329.63, 293.66,
      0, 0, 0, 0
    ]
  },
  {
    // Brano 2: Sol minore, valzer fumoso anni '20 (3/4, 24 battiti)
    name: 'valzer_bisbiglio',
    beatsPerBar: 3,
    calmBeatMs: 650,
    tenseBeatMs: 515,
    repeatsBeforeSwitch: 2,
    bass: [
      98.0, 116.54, 146.83,
      130.81, 116.54, 98.0,
      87.31, 110.0, 130.81,
      116.54, 110.0, 98.0,
      77.78, 98.0, 116.54,
      110.0, 103.83, 98.0,
      73.42, 92.5, 110.0,
      98.0, 103.83, 110.0
    ],
    chords: [
      [196.0, 233.08, 293.66, 349.23],
      [130.81, 155.56, 196.0, 233.08, 293.66],
      [174.61, 220.0, 261.63, 311.13],
      [116.54, 146.83, 174.61, 220.0, 261.63],
      [155.56, 196.0, 233.08, 293.66],
      [110.0, 130.81, 155.56, 196.0],
      [146.83, 185.0, 220.0, 261.63, 311.13],
      [196.0, 233.08, 293.66, 329.63]
    ],
    tenseChords: [
      [196.0, 233.08, 277.18, 369.99],
      [130.81, 155.56, 185.0, 246.94],
      [174.61, 207.65, 246.94, 311.13],
      [116.54, 146.83, 185.0, 233.08],
      [155.56, 185.0, 220.0, 293.66],
      [110.0, 130.81, 155.56, 185.0],
      [146.83, 185.0, 233.08, 261.63],
      [196.0, 233.08, 277.18, 349.23]
    ],
    lead: [
      0, 587.33, 622.25,
      523.25, 0, 466.16,
      0, 440.0, 466.16,
      392.0, 0, 0,
      0, 466.16, 523.25,
      466.16, 440.0, 392.0,
      369.99, 0, 392.0,
      0, 0, 0
    ]
  },
  {
    // Brano 3: La minore, ballata notturna da locale (4/4, 32 battiti)
    name: 'velluto_cenere',
    beatsPerBar: 4,
    calmBeatMs: 840,
    tenseBeatMs: 650,
    repeatsBeforeSwitch: 2,
    bass: [
      110.0, 130.81, 146.83, 155.56,
      87.31, 110.0, 130.81, 123.47,
      73.42, 87.31, 110.0, 98.0,
      82.41, 103.83, 123.47, 110.0,
      110.0, 98.0, 87.31, 82.41,
      73.42, 92.5, 110.0, 123.47,
      123.47, 110.0, 98.0, 87.31,
      82.41, 98.0, 103.83, 110.0
    ],
    chords: [
      [110.0, 130.81, 164.81, 196.0, 246.94],
      [174.61, 220.0, 261.63, 329.63],
      [146.83, 174.61, 220.0, 261.63, 329.63],
      [164.81, 207.65, 246.94, 293.66, 349.23],
      [110.0, 130.81, 164.81, 185.0, 246.94],
      [146.83, 185.0, 220.0, 261.63, 329.63],
      [123.47, 146.83, 174.61, 220.0],
      [164.81, 207.65, 246.94, 293.66]
    ],
    tenseChords: [
      [110.0, 130.81, 164.81, 207.65],
      [174.61, 207.65, 246.94, 311.13],
      [146.83, 174.61, 207.65, 277.18],
      [164.81, 207.65, 233.08, 349.23],
      [110.0, 130.81, 155.56, 207.65],
      [146.83, 185.0, 207.65, 261.63],
      [123.47, 146.83, 174.61, 207.65],
      [164.81, 207.65, 233.08, 293.66]
    ],
    lead: [
      0, 0, 493.88, 523.25,
      659.25, 0, 587.33, 0,
      523.25, 493.88, 440.0, 0,
      415.3, 0, 0, 0,
      0, 440.0, 493.88, 523.25,
      587.33, 0, 523.25, 493.88,
      440.0, 0, 415.3, 392.0,
      329.63, 0, 0, 0
    ]
  }
];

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
    this.musicFilter = null;
    this.sfxMasterGain = null;
    this.musicTimer = null;
    this.musicStep = 0;
    this.musicPieceIndex = 0;
    this.musicPieceLoop = 0;
    this.musicMood = 'calm';
    this.moodLevel = 0;
    this.targetMoodLevel = 0;
    this._brushBuffer = null;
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

  // Passaggio graduale tra atmosfera calma e tesa
  setMusicMood(mood) {
    const next = mood === 'tense' ? 'tense' : 'calm';
    this.musicMood = next;
    this.targetMoodLevel = next === 'tense' ? 1 : 0;
    if (this.musicFilter && this.ctx) {
      const targetFreq = next === 'tense' ? 980 : 2800;
      this.musicFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 2.2);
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

    // 1. Fondo soffuso del locale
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

    // 2. Bus musicale filtrato per variare il colore tra calmo e teso
    this.musicGain = ctx.createGain();
    this.musicGain.gain.value = this.musicEnabled ? 0.2 * this.musicVolume : 0;
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = this.musicMood === 'tense' ? 980 : 2800;
    this.musicFilter.Q.value = 0.7;
    this.musicFilter.connect(this.musicGain);
    this.musicGain.connect(ctx.destination);
    this._brushBuffer = this.createNoiseBuffer(0.18);
    this.startNoirJazzLoop();
  }

  startNoirJazzLoop() {
    if (this.musicTimer) return;

    const scheduleNext = () => {
      const piece = MUSIC_PIECES[this.musicPieceIndex];
      // Avanza lentamente moodLevel per transizioni morbide di tempo e armonia
      const diff = this.targetMoodLevel - this.moodLevel;
      if (Math.abs(diff) > 0.005) {
        this.moodLevel += Math.sign(diff) * Math.min(Math.abs(diff), 0.08);
      } else {
        this.moodLevel = this.targetMoodLevel;
      }

      const beatMs = piece.calmBeatMs + (piece.tenseBeatMs - piece.calmBeatMs) * this.moodLevel;
      const beatSec = beatMs / 1000;

      if (this.ctx && this.musicEnabled && this.ctx.state === 'running' && this.musicFilter) {
        this.playMusicBeat(piece, this.musicStep, beatSec, this.moodLevel);
      }

      this.musicStep += 1;
      if (this.musicStep >= piece.bass.length) {
        this.musicStep = 0;
        this.musicPieceLoop += 1;
        if (this.musicPieceLoop >= piece.repeatsBeforeSwitch) {
          this.musicPieceLoop = 0;
          this.musicPieceIndex = (this.musicPieceIndex + 1) % MUSIC_PIECES.length;
        }
      }

      this.musicTimer = setTimeout(scheduleNext, beatMs);
    };

    scheduleNext();
  }

  playMusicBeat(piece, step, beatSec, tension) {
    const ctx = this.ctx;
    const t = ctx.currentTime;
    const dest = this.musicFilter;
    const bpb = piece.beatsPerBar;
    const beatInBar = step % bpb;
    const barIndex = Math.floor(step / bpb);
    // Leggero respiro sulla fine del brano prima di passare al successivo
    const isOutroBar = this.musicPieceLoop >= piece.repeatsBeforeSwitch - 1 && step >= piece.bass.length - bpb;
    const segueScale = isOutroBar ? 0.84 : 1.0;

    // Contrabbasso pizzicato (più cupo e marcato in tensione)
    const bassFreq = piece.bass[step];
    const bassOsc = ctx.createOscillator();
    const bassFilt = ctx.createBiquadFilter();
    const bassEnv = ctx.createGain();
    bassOsc.type = 'triangle';
    bassOsc.frequency.setValueAtTime(bassFreq, t);
    bassFilt.type = 'lowpass';
    bassFilt.frequency.setValueAtTime(290 - tension * 75, t);
    const bassPeak = (beatInBar === 0 ? 0.44 : 0.36) * segueScale;
    bassEnv.gain.setValueAtTime(0.001, t);
    bassEnv.gain.linearRampToValueAtTime(bassPeak, t + 0.022);
    bassEnv.gain.exponentialRampToValueAtTime(0.001, t + Math.min(0.75, beatSec * 0.92));
    bassOsc.connect(bassFilt);
    bassFilt.connect(bassEnv);
    bassEnv.connect(dest);
    bassOsc.start(t);
    bassOsc.stop(t + Math.min(0.8, beatSec * 0.96));

    // Accordi di piano / Rhodes (in tensione passano a voicing più scuri)
    const shouldPlayChord = bpb === 3
      ? (beatInBar === 1 || beatInBar === 2)
      : (beatInBar === 0 || (tension > 0.45 && beatInBar === 2));
    if (shouldPlayChord) {
      const chordSet = tension > 0.42 ? piece.tenseChords : piece.chords;
      const chord = chordSet[barIndex % chordSet.length];
      const dur = bpb === 3 ? beatSec * 1.15 : (tension > 0.45 ? beatSec * 1.8 : beatSec * 3.4);
      const chordVol = (bpb === 3 ? 0.052 : 0.068) * segueScale;
      chord.forEach((freq, idx) => {
        const start = t + idx * 0.014;
        const o = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        o.type = idx === 0 ? 'triangle' : 'sine';
        o.frequency.setValueAtTime(freq, start);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(700 - tension * 220, start);
        g.gain.setValueAtTime(0.001, start);
        g.gain.linearRampToValueAtTime(chordVol, start + 0.1);
        g.gain.exponentialRampToValueAtTime(0.001, start + dur);
        o.connect(lp);
        lp.connect(g);
        g.connect(dest);
        o.start(start);
        o.stop(start + dur + 0.05);
      });
    }

    // Melodia soffusa (tromba sordinata / clarinetto), si ritira in tensione
    const leadFreq = piece.lead[step];
    if (leadFreq > 0 && tension < 0.72 && !isOutroBar) {
      const leadVol = 0.058 * (1 - tension * 0.85);
      const o = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(leadFreq, t + 0.03);
      lfo.frequency.setValueAtTime(4.8, t);
      lfoGain.gain.setValueAtTime(3.2, t);
      lfo.connect(lfoGain);
      lfoGain.connect(o.frequency);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(leadFreq * 1.6, t);
      bp.Q.value = 1.4;
      const leadDur = beatSec * 1.35;
      g.gain.setValueAtTime(0.001, t + 0.03);
      g.gain.linearRampToValueAtTime(leadVol, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.001, t + leadDur);
      o.connect(bp);
      bp.connect(g);
      g.connect(dest);
      o.start(t + 0.03);
      lfo.start(t + 0.03);
      o.stop(t + leadDur + 0.05);
      lfo.stop(t + leadDur + 0.05);
    }

    // Spazzole batteria jazz (più fitte e secche quando sale la tensione)
    const brushBeat = bpb === 3 ? (beatInBar !== 0) : (beatInBar % 2 === 1);
    if ((brushBeat || tension > 0.55) && this._brushBuffer) {
      const br = ctx.createBufferSource();
      br.buffer = this._brushBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = brushBeat ? 3400 - tension * 600 : 4600;
      bp.Q.value = brushBeat ? 1.2 : 2.4;
      const bg = ctx.createGain();
      const brushVol = (brushBeat ? 0.05 : 0.025 * tension) * segueScale;
      bg.gain.setValueAtTime(brushVol, t);
      bg.gain.exponentialRampToValueAtTime(0.001, t + (brushBeat ? 0.14 : 0.065));
      br.connect(bp);
      bp.connect(bg);
      bg.connect(dest);
      br.start(t);
      br.stop(t + 0.16);
    }

    // Pedale grave e pulsazione cupa che emerge gradualmente in modalità 'tense'
    if (tension > 0.18 && beatInBar === 0) {
      const drone = ctx.createOscillator();
      const dFilt = ctx.createBiquadFilter();
      const dGain = ctx.createGain();
      drone.type = 'sawtooth';
      drone.frequency.setValueAtTime(bassFreq * 0.5, t);
      dFilt.type = 'lowpass';
      dFilt.frequency.setValueAtTime(140, t);
      dGain.gain.setValueAtTime(0.001, t);
      dGain.gain.linearRampToValueAtTime(0.085 * tension, t + 0.18);
      dGain.gain.exponentialRampToValueAtTime(0.001, t + beatSec * bpb * 0.95);
      drone.connect(dFilt);
      dFilt.connect(dGain);
      dGain.connect(dest);
      drone.start(t);
      drone.stop(t + beatSec * bpb);
    }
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
