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

  _jitter(base, spread = 0.08) {
    return base * (1 + (Math.random() * 2 - 1) * spread);
  }

  playCardHover() {
    if (!this.enabled) return;
    const now = performance.now();
    if (this._lastHoverAt && now - this._lastHoverAt < 90) return;
    this._lastHoverAt = now;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;
    const dur = this._jitter(0.055, 0.14);

    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(dur + 0.01);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this._jitter(2350, 0.14), t);
    bp.frequency.exponentialRampToValueAtTime(this._jitter(1750, 0.12), t + dur);
    bp.Q.value = this._jitter(2.3, 0.12);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(this._jitter(0.044, 0.12), t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    src.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    src.start(t);
    src.stop(t + dur + 0.01);
  }

  playCardDealRiffle(count = 5) {
    if (!this.enabled) return;
    const n = Math.max(1, Math.min(8, count));
    let accMs = 0;
    for (let i = 0; i < n; i++) {
      const delayMs = accMs;
      accMs += this._jitter(72, 0.14);
      setTimeout(() => {
        if (!this.enabled) return;
        const ctx = this.ensureContext();
        const dest = this.getSfxDest();
        const t = ctx.currentTime;

        // Scivolata della carta sul panno
        const src = ctx.createBufferSource();
        src.buffer = this.createNoiseBuffer(0.085);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(this._jitter(1550 + i * 95, 0.1), t);
        bp.frequency.exponentialRampToValueAtTime(this._jitter(820, 0.1), t + 0.07);
        bp.Q.value = 1.8;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(this._jitter(0.085, 0.12), t + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(dest);
        src.start(t);
        src.stop(t + 0.082);

        // Piccolo scatto del cartoncino
        const tick = ctx.createOscillator();
        const tg = ctx.createGain();
        tick.type = 'triangle';
        tick.frequency.setValueAtTime(this._jitter(420 + i * 25, 0.1), t);
        tick.frequency.exponentialRampToValueAtTime(140, t + 0.025);
        tg.gain.setValueAtTime(0.032, t);
        tg.gain.exponentialRampToValueAtTime(0.001, t + 0.028);
        tick.connect(tg);
        tg.connect(dest);
        tick.start(t);
        tick.stop(t + 0.03);
      }, delayMs);
    }
  }

  playCardSelect() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(this._jitter(520, 0.1), t);
    osc.frequency.exponentialRampToValueAtTime(this._jitter(230, 0.1), t + 0.042);
    gain.gain.setValueAtTime(this._jitter(0.068, 0.12), t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.052);

    // Schiocco breve del cartoncino tra le dita
    const snap = ctx.createBufferSource();
    snap.buffer = this.createNoiseBuffer(0.05);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(this._jitter(2500, 0.15), t);
    bp.Q.value = 1.6;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(this._jitter(0.072, 0.12), t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.042);
    snap.connect(bp);
    bp.connect(sg);
    sg.connect(dest);
    snap.start(t);
    snap.stop(t + 0.048);
  }

  playCardThrow() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    // Fruscio della carta lanciata in aria
    const src = ctx.createBufferSource();
    src.buffer = this.createNoiseBuffer(0.24);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(this._jitter(1750, 0.12), t);
    filter.frequency.exponentialRampToValueAtTime(this._jitter(440, 0.12), t + 0.17);
    filter.Q.value = 1.5;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(this._jitter(0.21, 0.1), t + 0.028);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(t);
    src.stop(t + 0.21);

    // Atterraggio morbido sul panno del tavolo
    const landAt = t + this._jitter(0.11, 0.12);
    const thud = ctx.createOscillator();
    const tg = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(this._jitter(145, 0.12), landAt);
    thud.frequency.exponentialRampToValueAtTime(62, landAt + 0.06);
    tg.gain.setValueAtTime(0.085, landAt);
    tg.gain.exponentialRampToValueAtTime(0.001, landAt + 0.065);
    thud.connect(tg);
    tg.connect(dest);
    thud.start(landAt);
    thud.stop(landAt + 0.07);

    const slide = ctx.createBufferSource();
    slide.buffer = this.createNoiseBuffer(0.09);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(this._jitter(1150, 0.14), landAt);
    const slg = ctx.createGain();
    slg.gain.setValueAtTime(0.09, landAt);
    slg.gain.exponentialRampToValueAtTime(0.001, landAt + 0.08);
    slide.connect(lp);
    lp.connect(slg);
    slg.connect(dest);
    slide.start(landAt);
    slide.stop(landAt + 0.085);
  }

  playCardFlip() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    // Scatto netto del cartoncino che si gira
    const snap = ctx.createBufferSource();
    snap.buffer = this.createNoiseBuffer(0.13);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(this._jitter(2100, 0.14), t);
    hp.frequency.exponentialRampToValueAtTime(this._jitter(1100, 0.12), t + 0.11);
    hp.Q.value = 1.3;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(this._jitter(0.19, 0.1), t + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.115);

    snap.connect(hp);
    hp.connect(gain);
    gain.connect(dest);
    snap.start(t);
    snap.stop(t + 0.125);

    const flick = ctx.createOscillator();
    const fg = ctx.createGain();
    flick.type = 'triangle';
    flick.frequency.setValueAtTime(this._jitter(360, 0.12), t + 0.01);
    flick.frequency.exponentialRampToValueAtTime(160, t + 0.055);
    fg.gain.setValueAtTime(0.065, t + 0.01);
    fg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    flick.connect(fg);
    fg.connect(dest);
    flick.start(t + 0.01);
    flick.stop(t + 0.065);
  }

  playDiceShake() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;
    const hits = 9 + Math.floor(Math.random() * 4);
    let cursor = 0;

    // Rimbombo sordo del bicchiere di cuoio agitato
    const cup = ctx.createBufferSource();
    cup.buffer = this.createNoiseBuffer(0.65);
    const cupLp = ctx.createBiquadFilter();
    cupLp.type = 'bandpass';
    cupLp.frequency.setValueAtTime(this._jitter(420, 0.12), t);
    cupLp.Q.value = 1.4;
    const cupGain = ctx.createGain();
    cupGain.gain.setValueAtTime(0.001, t);
    cupGain.gain.linearRampToValueAtTime(0.075, t + 0.12);
    cupGain.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    cup.connect(cupLp);
    cupLp.connect(cupGain);
    cupGain.connect(dest);
    cup.start(t);
    cup.stop(t + 0.64);

    // Urto di dadi in osso/avorio con cadenza irregolare
    for (let i = 0; i < hits; i++) {
      const progress = i / hits;
      const stepGap = (0.042 + progress * 0.032) * this._jitter(1, 0.28);
      cursor += i === 0 ? 0.01 : stepGap;
      const hitT = t + cursor;

      const baseFreq = this._jitter(1350 + Math.random() * 950, 0.12);
      const o1 = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      o1.type = 'triangle';
      o2.type = 'sine';
      o1.frequency.setValueAtTime(baseFreq, hitT);
      o1.frequency.exponentialRampToValueAtTime(baseFreq * 0.42, hitT + 0.028);
      o2.frequency.setValueAtTime(baseFreq * 1.62, hitT);
      o2.frequency.exponentialRampToValueAtTime(baseFreq * 0.9, hitT + 0.02);

      const amp = (0.095 - progress * 0.035) * this._jitter(1, 0.18);
      g.gain.setValueAtTime(amp, hitT);
      g.gain.exponentialRampToValueAtTime(0.001, hitT + 0.032);
      o1.connect(g);
      o2.connect(g);
      g.connect(dest);
      o1.start(hitT);
      o2.start(hitT);
      o1.stop(hitT + 0.036);
      o2.stop(hitT + 0.036);

      // Piccolo transiente secco da impatto tra dadi
      const clk = ctx.createBufferSource();
      clk.buffer = this.createNoiseBuffer(0.025);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = this._jitter(3100, 0.16);
      bp.Q.value = 3.0;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(amp * 0.8, hitT);
      cg.gain.exponentialRampToValueAtTime(0.001, hitT + 0.02);
      clk.connect(bp);
      bp.connect(cg);
      cg.connect(dest);
      clk.start(hitT);
      clk.stop(hitT + 0.024);
    }
  }

  playTableSlam() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    // Colpo grave del tavolo in legno massello
    const thud = ctx.createOscillator();
    const g = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(this._jitter(122, 0.09), t);
    thud.frequency.exponentialRampToValueAtTime(this._jitter(36, 0.08), t + 0.25);
    g.gain.setValueAtTime(this._jitter(0.54, 0.08), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.29);
    thud.connect(g);
    g.connect(dest);
    thud.start(t);
    thud.stop(t + 0.31);

    // Risonanza cava del legno
    const wood = ctx.createOscillator();
    const wg = ctx.createGain();
    wood.type = 'triangle';
    wood.frequency.setValueAtTime(this._jitter(215, 0.1), t);
    wood.frequency.exponentialRampToValueAtTime(98, t + 0.11);
    wg.gain.setValueAtTime(0.18, t);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    wood.connect(wg);
    wg.connect(dest);
    wood.start(t);
    wood.stop(t + 0.13);

    // Schiaffo della mano sul panno
    const slap = ctx.createBufferSource();
    slap.buffer = this.createNoiseBuffer(0.13);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = this._jitter(720, 0.14);
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.32, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    slap.connect(lp);
    lp.connect(sg);
    sg.connect(dest);
    slap.start(t);
    slap.stop(t + 0.125);

    // Lieve tintinnio di bicchieri scossi sul tavolo
    const clink = ctx.createOscillator();
    const cg = ctx.createGain();
    clink.type = 'sine';
    clink.frequency.setValueAtTime(this._jitter(2860, 0.08), t + 0.03);
    cg.gain.setValueAtTime(0.025, t + 0.03);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    clink.connect(cg);
    cg.connect(dest);
    clink.start(t + 0.03);
    clink.stop(t + 0.19);
  }

  playPoisonDrink(fatal = false) {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    // Piccolo tintinnio della boccetta di vetro all'inizio
    const glass = ctx.createOscillator();
    const gg = ctx.createGain();
    glass.type = 'sine';
    glass.frequency.setValueAtTime(this._jitter(2450, 0.07), t);
    gg.gain.setValueAtTime(0.055, t);
    gg.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
    glass.connect(gg);
    gg.connect(dest);
    glass.start(t);
    glass.stop(t + 0.17);

    // Sorsi gorgoglianti con bolle naturali e variazioni
    let off = 0.09;
    for (let i = 0; i < 4; i++) {
      const start = t + off;
      const f0 = this._jitter(210 + i * 28, 0.1);
      const osc = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, start);
      osc.frequency.exponentialRampToValueAtTime(f0 * 2.15, start + 0.11);
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(f0 * 1.8, start);
      bp.Q.value = 2.0;
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(this._jitter(0.16, 0.12), start + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
      osc.connect(bp);
      bp.connect(g);
      g.connect(dest);
      osc.start(start);
      osc.stop(start + 0.165);

      // Bollicina liquida sul finale del sorso
      const bub = ctx.createBufferSource();
      bub.buffer = this.createNoiseBuffer(0.09);
      const bbp = ctx.createBiquadFilter();
      bbp.type = 'bandpass';
      bbp.frequency.setValueAtTime(this._jitter(950 + i * 140, 0.14), start + 0.03);
      bbp.Q.value = 3.8;
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.055, start + 0.03);
      bg.gain.exponentialRampToValueAtTime(0.001, start + 0.11);
      bub.connect(bbp);
      bbp.connect(bg);
      bg.connect(dest);
      bub.start(start + 0.03);
      bub.stop(start + 0.12);

      off += this._jitter(0.21, 0.12);
    }

    if (fatal) {
      // Boccetta posata di colpo e bordone tossico discendente
      const dropAt = t + off + 0.04;
      const clink = ctx.createOscillator();
      const cg = ctx.createGain();
      clink.type = 'triangle';
      clink.frequency.setValueAtTime(this._jitter(1920, 0.06), dropAt);
      cg.gain.setValueAtTime(0.08, dropAt);
      cg.gain.exponentialRampToValueAtTime(0.001, dropAt + 0.22);
      clink.connect(cg);
      cg.connect(dest);
      clink.start(dropAt);
      clink.stop(dropAt + 0.23);

      for (const ratio of [1, 1.03]) {
        const d = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const dg = ctx.createGain();
        d.type = 'sawtooth';
        d.frequency.setValueAtTime(this._jitter(142, 0.05) * ratio, dropAt);
        d.frequency.exponentialRampToValueAtTime(41 * ratio, dropAt + 1.25);
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(480, dropAt);
        lp.frequency.exponentialRampToValueAtTime(140, dropAt + 1.25);
        dg.gain.setValueAtTime(0.001, dropAt);
        dg.gain.linearRampToValueAtTime(0.14, dropAt + 0.12);
        dg.gain.exponentialRampToValueAtTime(0.001, dropAt + 1.35);
        d.connect(lp);
        lp.connect(dg);
        dg.connect(dest);
        d.start(dropAt);
        d.stop(dropAt + 1.4);
      }
    }
  }

  /** Colpo di scena: tre rintocchi storti che salgono, come un campanello d'ottone. */
  playTwist() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;
    [233.08, 329.63, 466.16].forEach((f, i) => {
      const start = t + i * 0.13;
      for (const [ratio, level] of [[1, 0.11], [2.76, 0.04], [5.4, 0.015]]) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.frequency.setValueAtTime(this._jitter(f, 0.006) * ratio, start);
        gain.gain.setValueAtTime(0.001, start);
        gain.gain.linearRampToValueAtTime(level, start + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, start + 1.1 / Math.sqrt(ratio));
        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 1.2);
      }
    });
  }

  playSpotOn() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;
    const notes = [293.66, 369.99, 440.0, 587.33];
    const step = this._jitter(0.075, 0.1);
    notes.forEach((f, i) => {
      const start = t + i * step;
      const o = ctx.createOscillator();
      const o2 = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'triangle';
      o2.type = 'sine';
      const pitch = this._jitter(f, 0.008);
      o.frequency.setValueAtTime(pitch, start);
      o2.frequency.setValueAtTime(pitch * 2, start);
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.14, start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.62);
      o.connect(g);
      o2.connect(g);
      g.connect(dest);
      o.start(start);
      o2.start(start);
      o.stop(start + 0.66);
      o2.stop(start + 0.66);
    });
  }

  playEmoteSfx(emote) {
    if (!this.enabled) return;
    if (emote === 'SLAM') {
      this.playTableSlam();
    } else if (emote === 'LAUGH') {
      const ctx = this.ensureContext();
      const dest = this.getSfxDest();
      const t = ctx.currentTime;
      for (let i = 0; i < 4; i++) {
        const off = i * this._jitter(0.125, 0.1);
        const o = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        const g = ctx.createGain();
        o.type = 'sawtooth';
        const base = this._jitter(245 - i * 18, 0.08);
        o.frequency.setValueAtTime(base, t + off);
        o.frequency.exponentialRampToValueAtTime(base * 0.68, t + off + 0.09);
        lp.type = 'bandpass';
        lp.frequency.value = this._jitter(680, 0.12);
        lp.Q.value = 1.6;
        g.gain.setValueAtTime(0.095, t + off);
        g.gain.exponentialRampToValueAtTime(0.001, t + off + 0.1);
        o.connect(lp);
        lp.connect(g);
        g.connect(dest);
        o.start(t + off);
        o.stop(t + off + 0.115);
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
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    // Colpo grave drammatico all'attacco di "Dubito!"
    const boom = ctx.createOscillator();
    const bg = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(this._jitter(98, 0.07), t);
    boom.frequency.exponentialRampToValueAtTime(34, t + 0.42);
    bg.gain.setValueAtTime(0.36, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.48);
    boom.connect(bg);
    bg.connect(dest);
    boom.start(t);
    boom.stop(t + 0.5);

    // Accordo noir di ottoni sordinati (con lieve variazione di timbro ogni volta)
    const variants = [
      [110.0, 155.56, 207.65, 246.94],
      [98.0, 146.83, 185.0, 233.08],
      [110.0, 164.81, 207.65, 261.63]
    ];
    const chord = variants[Math.floor(Math.random() * variants.length)];
    chord.forEach((f, idx) => {
      const start = t + idx * 0.012;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'sawtooth' : 'triangle';
      const pitch = this._jitter(f, 0.012);
      osc.frequency.setValueAtTime(pitch, start);
      osc.frequency.exponentialRampToValueAtTime(pitch * 0.91, start + 0.95);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(this._jitter(1050, 0.12), start);
      filter.frequency.exponentialRampToValueAtTime(210, start + 0.95);
      filter.Q.value = 1.6;

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.045);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 1.0);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 1.05);
    });

    // Soffio d'aria scuro per dare profondità alla sala
    const whoosh = ctx.createBufferSource();
    whoosh.buffer = this.createNoiseBuffer(0.45);
    const lp = ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.setValueAtTime(520, t);
    lp.frequency.exponentialRampToValueAtTime(180, t + 0.42);
    const wg = ctx.createGain();
    wg.gain.setValueAtTime(0.12, t);
    wg.gain.exponentialRampToValueAtTime(0.001, t + 0.44);
    whoosh.connect(lp);
    lp.connect(wg);
    wg.connect(dest);
    whoosh.start(t);
    whoosh.stop(t + 0.45);
  }

  playDevilStinger() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    const freqs = [92.5, 130.81, 185.0, 261.63];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const pitch = this._jitter(f, 0.01);
      osc.frequency.setValueAtTime(pitch, t);
      osc.frequency.linearRampToValueAtTime(pitch * 0.94, t + 1.4);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(280, t + 1.4);

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 1.45);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 1.5);
    }
  }

  playCylinderSpin() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;
    const clicks = 7 + Math.floor(Math.random() * 3);
    let offset = 0;

    // Tamburo del revolver che gira e rallenta fino al blocco finale
    for (let i = 0; i < clicks; i++) {
      const progress = i / Math.max(1, clicks - 1);
      const hitT = t + offset;
      const metal = ctx.createOscillator();
      const bp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      metal.type = 'square';
      metal.frequency.setValueAtTime(this._jitter(1750 + (1 - progress) * 480, 0.08), hitT);
      metal.frequency.exponentialRampToValueAtTime(620, hitT + 0.02);
      bp.type = 'bandpass';
      bp.frequency.value = this._jitter(2600, 0.1);
      bp.Q.value = 3.2;
      gain.gain.setValueAtTime(0.075, hitT);
      gain.gain.exponentialRampToValueAtTime(0.001, hitT + 0.026);
      metal.connect(bp);
      bp.connect(gain);
      gain.connect(dest);
      metal.start(hitT);
      metal.stop(hitT + 0.03);

      // Scatto meccanico della molla
      const clk = ctx.createBufferSource();
      clk.buffer = this.createNoiseBuffer(0.02);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 2800;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.06, hitT);
      cg.gain.exponentialRampToValueAtTime(0.001, hitT + 0.016);
      clk.connect(hp);
      hp.connect(cg);
      cg.connect(dest);
      clk.start(hitT);
      clk.stop(hitT + 0.019);

      offset += (0.036 + progress * progress * 0.075) * this._jitter(1, 0.1);
    }

    // Scatto di chiusura del tamburo in sede
    const lockT = t + offset + 0.04;
    const lock = ctx.createOscillator();
    const lg = ctx.createGain();
    lock.type = 'triangle';
    lock.frequency.setValueAtTime(this._jitter(920, 0.08), lockT);
    lock.frequency.exponentialRampToValueAtTime(240, lockT + 0.045);
    lg.gain.setValueAtTime(0.11, lockT);
    lg.gain.exponentialRampToValueAtTime(0.001, lockT + 0.05);
    lock.connect(lg);
    lg.connect(dest);
    lock.start(lockT);
    lock.stop(lockT + 0.055);
  }

  playHeartbeat() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;
    const secondGap = this._jitter(0.24, 0.08);
    const beats = [
      { offset: 0, startF: this._jitter(66, 0.06), amp: 0.3 },
      { offset: secondGap, startF: this._jitter(74, 0.06), amp: 0.22 }
    ];
    for (const beat of beats) {
      const osc = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(beat.startF, t + beat.offset);
      osc.frequency.exponentialRampToValueAtTime(32, t + beat.offset + 0.16);
      lp.type = 'lowpass';
      lp.frequency.value = 140;
      gain.gain.setValueAtTime(0.001, t + beat.offset);
      gain.gain.linearRampToValueAtTime(beat.amp, t + beat.offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + beat.offset + 0.19);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(dest);
      osc.start(t + beat.offset);
      osc.stop(t + beat.offset + 0.21);
    }
  }

  playDryClick() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    // 1. Scatto del grilletto
    const sear = ctx.createBufferSource();
    sear.buffer = this.createNoiseBuffer(0.02);
    const sbp = ctx.createBiquadFilter();
    sbp.type = 'bandpass';
    sbp.frequency.value = this._jitter(3400, 0.12);
    sbp.Q.value = 3.0;
    const sg = ctx.createGain();
    sg.gain.setValueAtTime(0.11, t);
    sg.gain.exponentialRampToValueAtTime(0.001, t + 0.015);
    sear.connect(sbp);
    sbp.connect(sg);
    sg.connect(dest);
    sear.start(t);
    sear.stop(t + 0.018);

    // 2. Percussore a vuoto sul tamburo d'acciaio
    const pinT = t + this._jitter(0.016, 0.15);
    const osc = ctx.createOscillator();
    const bp = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(this._jitter(2350, 0.09), pinT);
    osc.frequency.exponentialRampToValueAtTime(this._jitter(440, 0.09), pinT + 0.038);
    bp.type = 'bandpass';
    bp.frequency.value = this._jitter(2100, 0.1);
    bp.Q.value = 1.8;
    gain.gain.setValueAtTime(0.24, pinT);
    gain.gain.exponentialRampToValueAtTime(0.001, pinT + 0.048);
    osc.connect(bp);
    bp.connect(gain);
    gain.connect(dest);
    osc.start(pinT);
    osc.stop(pinT + 0.052);

    // 3. Breve risonanza metallica della camera vuota
    const ring = ctx.createOscillator();
    const rg = ctx.createGain();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(this._jitter(3120, 0.06), pinT);
    rg.gain.setValueAtTime(0.045, pinT);
    rg.gain.exponentialRampToValueAtTime(0.001, pinT + 0.09);
    ring.connect(rg);
    rg.connect(dest);
    ring.start(pinT);
    ring.stop(pinT + 0.095);
  }

  playGunshot() {
    if (!this.enabled) return;
    const ctx = this.ensureContext();
    const dest = this.getSfxDest();
    const t = ctx.currentTime;

    // 1. Schiocco secco immediato allo sparo
    const crack = ctx.createBufferSource();
    crack.buffer = this.createNoiseBuffer(0.045);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(this._jitter(1900, 0.12), t);
    const cg = ctx.createGain();
    cg.gain.setValueAtTime(0.75, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    crack.connect(hp);
    hp.connect(cg);
    cg.connect(dest);
    crack.start(t);
    crack.stop(t + 0.045);

    // 2. Spinta grave del colpo
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = 'sine';
    punch.frequency.setValueAtTime(this._jitter(175, 0.08), t);
    punch.frequency.exponentialRampToValueAtTime(28, t + 0.32);
    punchGain.gain.setValueAtTime(0.68, t);
    punchGain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
    punch.connect(punchGain);
    punchGain.connect(dest);
    punch.start(t);
    punch.stop(t + 0.38);

    // 3. Corpo esplosivo e coda riverberata nella sala
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(1.25);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(this._jitter(4400, 0.1), t);
    filter.frequency.exponentialRampToValueAtTime(this._jitter(240, 0.1), t + 1.05);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.72, t);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, t + 1.18);
    noise.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(dest);
    noise.start(t);
    noise.stop(t + 1.24);

    // 4. Leggero eco delle pareti del locale
    const echoAt = t + this._jitter(0.11, 0.12);
    const echo = ctx.createBufferSource();
    echo.buffer = this.createNoiseBuffer(0.55);
    const ebp = ctx.createBiquadFilter();
    ebp.type = 'bandpass';
    ebp.frequency.setValueAtTime(this._jitter(760, 0.14), echoAt);
    ebp.Q.value = 1.1;
    const eg = ctx.createGain();
    eg.gain.setValueAtTime(0.18, echoAt);
    eg.gain.exponentialRampToValueAtTime(0.001, echoAt + 0.5);
    echo.connect(ebp);
    ebp.connect(eg);
    eg.connect(dest);
    echo.start(echoAt);
    echo.stop(echoAt + 0.54);
  }
}
