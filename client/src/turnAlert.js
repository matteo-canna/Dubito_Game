const REMIND_MS = 15_000;

/** «Tocca a te» per chi ha il telefono in mano ma guarda altrove: suono, lampo, vibrazione e un secondo richiamo. */
export class TurnAlert {
  constructor(app) {
    this.app = app;
    this.on = false;
  }

  set(on, text) {
    if (on === this.on) return;
    this.on = on;
    clearTimeout(this.timer);
    document.title = on ? text : 'Dubito!';
    if (!on) return;
    this.ring();
    this.timer = setTimeout(() => this.ring(), REMIND_MS);
  }

  ring() {
    this.app.flash('is-turn', 1100);
    navigator.vibrate?.([90, 70, 160]);
    this.chime();
  }

  /** Due note di campanello, come quello sul bancone. */
  chime() {
    const { sound } = this.app;
    const ctx = sound.ensureContext();
    if (ctx.state !== 'running') return;
    [1174.7, 1568].forEach((frequency, i) => {
      const at = ctx.currentTime + i * 0.16;
      const tone = ctx.createOscillator();
      const gain = ctx.createGain();
      tone.type = 'triangle';
      tone.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.3, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.75);
      tone.connect(gain).connect(sound.getSfxDest());
      tone.start(at);
      tone.stop(at + 0.8);
    });
  }
}
