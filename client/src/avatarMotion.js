import * as THREE from 'three';
import { aim, smooth } from './rig.js';

/**
 * La recitazione dei personaggi. Ogni fotogramma si parte da una posa di riposo, l'azione in corso la
 * modifica e lo scheletro la insegue con un po' di inerzia. Le mani hanno una meta nello spazio della
 * sedia (tavolo compreso): restano appoggiate anche se il busto si muove.
 *
 * Coordinate delle mani: x verso l'esterno del proprio lato, y altezza, z verso il centro del tavolo.
 */

export const ACT = -1; // mano che agisce: la destra di chi è seduto
export const HOLD = 1; // mano che tiene le carte

const FLAT = [0.1, 0.08, 0.1, 0.14, 0.1];
const RELAX = [0.2, 0.26, 0.3, 0.34, 0.2];
const FIST = [0.95, 1, 1, 1, 0.85];
const INDEX = [0, 0.95, 1, 1, 0.75];
const TRIGGER = [0.42, 0.82, 0.88, 0.9, 0.55];
const PINCH = [0.42, 0.42, 0.6, 0.7, 0.6];
const FAN = [0.34, 0.4, 0.46, 0.5, 0.42];
const GLASS = [0.5, 0.52, 0.55, 0.6, 0.5];
const LIMP = [0.3, 0.34, 0.38, 0.42, 0.3];

const DOWN = [0, -1, 0];
const POLE = [0.55, -0.7, -0.5];

const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const rand = (a, b) => a + Math.random() * (b - a);
/** Va da 0 a 1, resta, e torna a 0. */
const bump = (t, a, b, c, d) => smooth(a, b, t) * (1 - smooth(c, d, t));

class Spring {
  constructor(stiffness, value = 0) {
    this.k = stiffness;
    this.c = 2 * Math.sqrt(stiffness) * 0.86;
    this.reset(value);
  }

  reset(value) {
    this.value = value;
    this.velocity = 0;
  }

  step(target, dt) {
    // passi brevi: la molla resta stabile anche quando il gioco va piano
    for (let left = dt; left > 1e-5; left -= 0.012) {
      const h = Math.min(left, 0.012);
      this.velocity += ((target - this.value) * this.k - this.velocity * this.c) * h;
      this.value += this.velocity * h;
    }
    return this.value;
  }
}

const CHANNELS = {
  lean: 90, twist: 80, sway: 60, slide: 70, yaw: 120, pitch: 130, roll: 100, shrug: 90,
  jaw: 260, lid: 320, squint: 200, brow: 220, frown: 220, cheek: 200, ears: 110
};

function hand(x, y, z, fingers = [-0.2, -0.05, 1], palm = DOWN, curl = RELAX, extra = {}) {
  return { p: [x, y, z], fingers, palm, curl, pole: extra.pole || POLE, spread: extra.spread || 0, lift: extra.lift || 0 };
}

/** Meta e stato di una mano. */
class Hand {
  constructor(side) {
    this.side = side;
    this.p = new THREE.Vector3();
    this.q = new THREE.Quaternion();
    this.pole = new THREE.Vector3();
    this.curl = [...RELAX];
    this.spread = 0;
    this.goal = { p: new THREE.Vector3(), q: new THREE.Quaternion(), pole: new THREE.Vector3(), curl: [...RELAX], spread: 0 };
    this.fresh = true;
  }

  resolve(pose) {
    if (pose.resolved) return pose.resolved;
    const s = this.side;
    pose.resolved = {
      p: new THREE.Vector3(pose.p[0] * s, pose.p[1], pose.p[2]),
      q: aim([pose.fingers[0] * s, pose.fingers[1], pose.fingers[2]], [pose.palm[0] * s, pose.palm[1], pose.palm[2]]),
      pole: new THREE.Vector3(pose.pole[0] * s, pose.pole[1], pose.pole[2]),
      curl: pose.curl,
      spread: pose.spread
    };
    return pose.resolved;
  }

  set(pose) {
    const r = this.resolve(pose);
    const g = this.goal;
    g.p.copy(r.p);
    g.q.copy(r.q);
    g.pole.copy(r.pole);
    g.curl = [...r.curl];
    g.spread = r.spread;
  }

  /** keys: [[tempo, posa | null], ...]; null = la posa di riposo del momento. */
  follow(keys, t) {
    let i = 0;
    while (i < keys.length - 1 && t >= keys[i + 1][0]) i++;
    const from = keys[i];
    const to = keys[Math.min(i + 1, keys.length - 1)];
    const rest = { p: this.goal.p.clone(), q: this.goal.q.clone(), pole: this.goal.pole.clone(), curl: this.goal.curl, spread: this.goal.spread };
    const a = from[1] ? this.resolve(from[1]) : rest;
    const b = to[1] ? this.resolve(to[1]) : rest;
    const k = to === from ? 1 : smooth(from[0], to[0], t);
    const g = this.goal;
    g.p.lerpVectors(a.p, b.p, k);
    g.p.y += Math.sin(k * Math.PI) * (to[1]?.lift || 0);
    g.q.slerpQuaternions(a.q, b.q, k);
    g.pole.lerpVectors(a.pole, b.pole, k);
    g.curl = a.curl.map((v, n) => lerp(v, b.curl[n], k));
    g.spread = lerp(a.spread, b.spread, k);
  }

  chase(dt, speed) {
    const g = this.goal;
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * speed);
    this.fresh = false;
    this.p.lerp(g.p, k);
    this.q.slerp(g.q, k);
    this.pole.lerp(g.pole, k);
    for (let i = 0; i < 5; i++) this.curl[i] = lerp(this.curl[i], g.curl[i], k);
    this.spread = lerp(this.spread, g.spread, k);
  }
}

// Il carattere di ognuno: quali piccoli gesti fa mentre aspetta e quanto è irrequieto.
const TEMPER = {
  scubby: { idles: ['smoke', 'drum', 'neck', 'drink', 'growl'], pace: 1, breath: 1.1 },
  foxy: { idles: ['nails', 'drink', 'chin', 'drum', 'hat'], pace: 0.85, breath: 0.85 },
  bristle: { idles: ['smoke', 'wipe', 'drink', 'neck', 'hat'], pace: 1.1, breath: 1.35 },
  toar: { idles: ['snort', 'neck', 'knuckles', 'drink', 'drum'], pace: 1.25, breath: 1.4 },
  corvo: { idles: ['cock', 'cock', 'chin', 'drum', 'drink'], pace: 0.6, breath: 0.9 },
  velvet: { idles: ['nails', 'chin', 'drink', 'neck', 'drum'], pace: 0.9, breath: 0.85 },
  nilo: { idles: ['smoke', 'knuckles', 'drum', 'drink', 'hat'], pace: 0.7, breath: 1.25 },
  presto: { idles: ['hat', 'chin', 'drum', 'drink', 'nails'], pace: 1.3, breath: 0.95 }
};

export const LENGTH = {
  throw: 1.25, accuse: 2.3, bid: 1.15, deal: 1.5, shake: 1.7, unveil: 1.4, SLAM: 1.5, POINT: 1.7, LAUGH: 2.2, SWEAT: 2.4, flinch: 1.3, gloat: 2.4,
  caught: 1.9, cheers: 3.4, hello: 1.9, drink: 3, drum: 1.9, chin: 3.4, nails: 3, smoke: 2.8, neck: 2.2, growl: 1.6, wipe: 2.1, snort: 1.5, knuckles: 2.4,
  cock: 1.8, hat: 2, sort: 2, roulette: 3.3, poison: 3.1
};
const IDLES = new Set(['drink', 'drum', 'chin', 'nails', 'smoke', 'neck', 'growl', 'wipe', 'snort', 'knuckles', 'cock', 'hat', 'sort']);

const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q1 = new THREE.Quaternion();
const m1 = new THREE.Matrix4();
const e1 = new THREE.Euler();

export class Motion {
  constructor(avatar) {
    this.a = avatar;
    this.temper = TEMPER[avatar.characterId] || TEMPER.scubby;
    this.phase = Math.random() * 6.28;
    this.springs = Object.fromEntries(Object.entries(CHANNELS).map(([name, k]) => [name, new Spring(k)]));
    this.springs.lean.reset(0.06);
    this.act = new Hand(ACT);
    this.hold = new Hand(HOLD);
    this.clip = null;
    this.idle = null;
    this.nextIdle = rand(1.5, 6);
    this.blink = { at: rand(1, 3), t: -1, again: false };
    this.gaze = { yaw: 0, pitch: 0, at: rand(0.6, 2) };
    this.focus = null;
    this.earFlick = { side: 0, t: 9, at: rand(2, 7) };
    this.tailPhase = Math.random() * 6;
    this.death = null;
    this.headPoint = new THREE.Vector3(0, 1.3, 0.05);
    this.lastYaw = 0;
    this.lastPitch = 0;
    this.earSwing = new Spring(150);
    this.earBob = new Spring(150);
    this.time = 0;
  }

  /** Un gesto interrotto lascia le carte dove sarebbero finite: in mano o sul mucchio. */
  cut() {
    const clip = this.clip;
    this.clip = null;
    if (clip?.name === 'deal') this.a.releaseHeldCards();
    if (clip?.name === 'throw' && !clip.done) {
      clip.done = true;
      clip.onRelease?.();
      this.a.layFan();
    }
  }

  play(name, data = {}) {
    this.idle = null;
    this.cut();
    this.clip = { name, t: 0, length: LENGTH[name], ...data };
    if (name !== 'roulette') this.a.stow();
    return this.clip;
  }

  busy() { return Boolean(this.clip); }

  /** Guarda un punto della scena (coordinate del mondo) per un po'. */
  lookAt(point, seconds, delay = 0) {
    this.focus = { point: point.clone(), left: seconds, delay };
  }

  die(kind) {
    if (this.death) return;
    this.cut();
    this.idle = null;
    this.death = { kind, t: 0, side: Math.random() > 0.5 ? 1 : -1 };
  }

  reset() {
    this.clip = null;
    this.idle = null;
    this.death = null;
    this.focus = null;
    for (const s of Object.values(this.springs)) s.reset(0);
    this.springs.lean.reset(0.06);
    this.act.fresh = this.hold.fresh = true;
  }

  // ── pose di riposo ────────────────────────────────────────────────────────

  rest(P) {
    const a = this.a;
    const T = a.tableY;
    const think = P.think;
    const breath = P.breath;
    this.act.set(hand(0.225 - think * 0.02, T + 0.046, 0.49 + think * 0.015, [-0.32, -0.1, 1], DOWN, think ? RELAX.map((c, i) => c + Math.max(0, Math.sin(this.time * 7 - i * 0.9)) * 0.16) : RELAX));
    if (a.self) {
      if (a.gameMode === 'DECK' && a.selfCards) {
        // le proprie carte sono larghe: si reggono dai due lati
        const y = T + 0.235 + breath * 0.004 - a.handDip;
        const grip = hand(0.1 + a.selfCards * 0.03, y, 0.69, [-0.5, 0.62, 0.3], [-0.35, 0.1, -1], FAN);
        this.hold.set(grip);
        this.act.set({ ...grip, resolved: null });
      } else {
        this.act.set(hand(0.2, T + 0.046, 0.86, [-0.32, -0.1, 1], DOWN, RELAX));
        if (a.hasCup) this.hold.set(hand((a.cupLifted ? a.cupAside : 0) + 0.075, T + 0.1, a.cupZ - 0.05, [-0.75, -0.1, 0.8], [-0.75, -0.25, 0.5], GLASS));
        else this.hold.set(hand(0.2, T + 0.046, 0.86, [-0.32, -0.1, 1]));
      }
      return;
    }
    if (a.gameMode === 'DECK' && a.opponentCardCount > 0) {
      const up = Math.max(think, P.peek);
      this.hold.set(hand(0.115 - up * 0.03, T + 0.2 + up * 0.075 + breath * 0.004, 0.46 - up * 0.06, [-0.62, 0.7, 0.3], [-0.2, 0.25, -1], FAN));
    } else if (a.hasCup && !a.cupLifted) {
      this.hold.set(hand(0.075, T + 0.1, a.cupZ - 0.03, [-0.75, -0.15, 0.7], [-0.75, -0.25, 0.5], GLASS));
    } else {
      this.hold.set(hand(0.19, T + 0.046, 0.5, [-0.55, -0.1, 1]));
    }
  }

  // ── gesti ─────────────────────────────────────────────────────────────────

  perform(clip, P) {
    const a = this.a;
    const T = a.tableY;
    const t = clip.t;
    const { act, hold } = this;
    const H = this.headPoint;
    const self = a.self;
    switch (clip.name) {
      case 'throw': {
        // sfila le carte dal ventaglio e le butta sul mucchio
        const quick = self ? 0.12 : 0;
        const pick = self ? hand(-0.02, T + 0.36, 0.66, [-0.2, 0.35, 0.9], [-0.7, -0.5, 0.2], PINCH) : hand(-0.1, T + 0.29, 0.46, [-0.6, 0.35, 0.35], [-0.35, -0.2, 0.9], PINCH);
        const cock = hand(0.12, T + 0.27, 0.46, [-0.35, 0.35, 0.8], [-0.4, -0.9, 0.1], PINCH, { lift: 0.02 });
        const toss = hand(0.03, T + 0.1, 0.94, [-0.12, -0.15, 1], [0, -1, 0.1], FLAT, { spread: 0.7 });
        act.follow([[0, null], [0.26 - quick, pick], [0.4 - quick, cock], [0.58 - quick, toss], [0.78, toss], [1.2, null]], t);
        if (t > 0.27 - quick && !clip.grabbed) {
          clip.grabbed = true;
          a.carryCards(clip.count);
        }
        if (t > 0.55 - quick && !clip.done) {
          clip.done = true;
          a.carryCards(0);
          clip.onRelease?.();
        }
        const go = bump(t, 0.34, 0.6, 0.72, 1.15);
        P.lean += go * 0.3 - bump(t, 0.2, 0.36, 0.38, 0.5) * 0.07;
        P.twist += (bump(t, 0.2, 0.36, 0.38, 0.52) * 0.16 - go * 0.2) * ACT;
        P.pitch += bump(t, 0.05, 0.2, 0.3, 0.45) * 0.22 + go * 0.08;
        P.brow += bump(t, 0.6, 0.75, 1, 1.25) * 0.8;
        P.cheek += bump(t, 0.6, 0.75, 1, 1.25) * 0.5;
        break;
      }
      case 'accuse': {
        // manata sul tavolo, poi il dito puntato contro chi ha giocato
        const dir = clip.dir ? [clip.dir[0] * ACT, 0, clip.dir[2]] : [0, 0, 1];
        const up = hand(0.2, T + 0.42, 0.42, [-0.1, 0.7, 0.7], [0, -0.5, 1], FLAT, { spread: 0.8 });
        const slam = hand(0.16, T + 0.012, 0.72, [-0.12, 0.02, 1], DOWN, FLAT, { spread: 1 });
        const shoulder = [0.19, T + 0.42, 0.2];
        const point = hand(shoulder[0] + dir[0] * 0.5, shoulder[1] - 0.1, shoulder[2] + dir[2] * (self ? 0.75 : 0.5), [dir[0], 0.02, dir[2]], [-dir[2] * 0.4, -0.9, 0.2], INDEX, { pole: [0.8, -0.5, -0.2] });
        act.follow([[0, null], [0.17, up], [0.29, slam], [0.46, slam], [0.72, point], [1.75, point], [2.25, null]], t);
        const push = bump(t, 0.12, 0.3, 1.6, 2.2);
        P.lean += push * 0.34 - bump(t, 0, 0.14, 0.16, 0.28) * 0.12;
        P.twist += dir[0] * ACT * push * 0.45;
        P.yaw = lerp(P.yaw, Math.atan2(dir[0] * ACT, dir[2]), push);
        P.pitch = lerp(P.pitch, -0.05, push) + Math.sin(t * 17) * 0.035 * bump(t, 0.7, 0.8, 1.2, 1.5);
        P.jaw = Math.max(P.jaw, bump(t, 0.6, 0.7, 1, 1.2) * (0.42 + 0.18 * Math.sin(t * 21)));
        P.frown += push;
        P.ears += push;
        P.lid += push * 0.2;
        P.snap = 1.7;
        if (t > 0.29 && !clip.hit) {
          clip.hit = true;
          a.onImpact?.(0.8);
        }
        break;
      }
      case 'bid': {
        const over = hand(0.12, T + 0.13, 0.68, [-0.2, -0.35, 1], [0, -1, -0.3], FIST);
        const knock = hand(0.12, T + 0.035, 0.7, [-0.2, -0.45, 1], [0, -1, -0.3], FIST);
        act.follow([[0, null], [0.2, over], [0.3, knock], [0.42, over], [0.52, knock], [0.72, knock], [1.1, null]], t);
        P.lean += bump(t, 0, 0.25, 0.7, 1.1) * 0.13;
        P.pitch += bump(t, 0.1, 0.3, 0.5, 0.8) * 0.08;
        P.brow += bump(t, 0.4, 0.55, 0.8, 1.1);
        break;
      }
      case 'deal': {
        // raccoglie le carte davanti a sé, le pareggia sul tavolo e apre il ventaglio
        const w = clip.wait || 0;
        const u = t - w;
        const near = (y) => hand(0.055, T + y, 0.64, [-0.45, -0.35, 0.8], [-1, -0.35, 0], PINCH);
        const open = self ? null : hand(-0.02, T + 0.29, 0.46, [-0.7, 0.3, 0.5], [-0.3, -0.3, 0.9], PINCH);
        const keys = [[0, null], [0.28, near(0.04)], [0.44, near(0.13)], [0.54, near(0.06)], [0.7, near(0.13)]];
        act.follow([...keys, [0.95, open || near(0.16)], [1.12, open || near(0.16)], [1.45, null]], u);
        hold.follow([...keys, [0.98, null], [2, null]], u);
        if (u > 0.3 && !clip.up) {
          clip.up = true;
          a.releaseHeldCards();
        }
        P.pitch += bump(u, 0, 0.25, 1, 1.4) * 0.3;
        P.lean += bump(u, 0, 0.25, 0.6, 1) * 0.12;
        break;
      }
      case 'shake': {
        // bicchiere fra due mani, tre scrollate e giù
        const lift = bump(t, 0.12, 0.34, 1.02, 1.14);
        const s = lift * Math.sin(t * 27);
        const y = T + lift * 0.24 + s * 0.035;
        const x = s * 0.02;
        a.moveCup(x, y, a.cupZ - lift * 0.1, s * 0.3);
        const cupHand = (side) => hand(0.062 + side * x, y + 0.09, a.cupZ - lift * 0.1 - 0.02, [-0.35, 0.1, 1], [-1, 0, 0.1], GLASS);
        act.follow([[0, null], [0.13, cupHand(ACT)], [1.3, cupHand(ACT)], [1.65, null]], t);
        hold.follow([[0, null], [0.13, cupHand(HOLD)], [1.4, cupHand(HOLD)], [1.65, null]], t);
        P.snap = 2;
        P.lean += bump(t, 0.95, 1.12, 1.2, 1.5) * 0.16;
        P.sway += s * 0.02;
        P.pitch += bump(t, 1.2, 1.35, 1.5, 1.7) * 0.25;
        if (t > 1.13 && !clip.hit) {
          clip.hit = true;
          a.onImpact?.(0.35);
        }
        break;
      }
      case 'unveil': {
        const k = clip.cover ? 1 - smooth(0.25, 0.7, t) : smooth(0.25, 0.7, t);
        const x = a.cupAside * k * HOLD;
        const y = T + Math.sin(k * Math.PI) * (self ? 0.14 : 0.2);
        a.moveCup(x, y, a.cupZ, -k * 0.2 * Math.sin(k * Math.PI));
        const on = hand(0.05 + x * HOLD, y + 0.1, a.cupZ - 0.03, [-0.6, 0, 0.8], [-1, -0.1, 0.4], GLASS);
        hold.follow([[0, null], [0.24, on], [0.8, on], [1.25, null]], t);
        P.lean += bump(t, 0.1, 0.4, 0.9, 1.3) * 0.12;
        P.pitch += bump(t, 0.2, 0.5, 1, 1.4) * 0.2;
        if (clip.cover && t > 0.7 && !clip.hit) {
          clip.hit = true;
          a.onImpact?.(0.15);
        }
        break;
      }
      case 'SLAM': {
        const up = hand(0.2, T + 0.44, 0.38, [-0.1, 0.75, 0.6], [0, -0.4, 1], FIST);
        const down = hand(0.17, T + 0.05, 0.64, [-0.15, -0.1, 1], [-0.35, -1, 0], FIST);
        const keys = [[0, null], [0.24, up], [0.35, down], [0.75, down], [1.35, null]];
        act.follow(keys, t);
        if (!a.opponentCardCount && !self) hold.follow(keys, t);
        P.lean += bump(t, 0.2, 0.36, 0.7, 1.3) * 0.34 - bump(t, 0, 0.2, 0.22, 0.34) * 0.16;
        P.jaw = Math.max(P.jaw, bump(t, 0.28, 0.36, 0.7, 1) * 0.42);
        P.frown += bump(t, 0.05, 0.2, 1, 1.4);
        P.ears += bump(t, 0.05, 0.2, 1, 1.4);
        P.pitch -= bump(t, 0.3, 0.4, 0.8, 1.2) * 0.12;
        P.snap = 2;
        if (t > 0.34 && !clip.hit) {
          clip.hit = true;
          a.onImpact?.(1);
        }
        break;
      }
      case 'POINT': {
        const yaw = clamp(P.yaw, -0.9, 0.9);
        const dir = [Math.sin(yaw) * ACT, 0, Math.cos(yaw)];
        const jab = 0.43 + 0.05 * Math.sin(t * 15) * bump(t, 0.4, 0.5, 1, 1.2);
        act.follow([[0, null], [0.36, hand(0.19 + dir[0] * jab, T + 0.36, 0.17 + dir[2] * jab, [dir[0], 0.02, dir[2]], [-0.4, -0.9, 0.1], INDEX, { pole: [0.8, -0.5, -0.2] })], [1.2, hand(0.19 + dir[0] * jab, T + 0.36, 0.17 + dir[2] * jab, [dir[0], 0.02, dir[2]], [-0.4, -0.9, 0.1], INDEX, { pole: [0.8, -0.5, -0.2] })], [1.65, null]], t);
        const k = bump(t, 0.05, 0.35, 1.1, 1.6);
        P.lean += k * 0.2;
        P.twist -= k * 0.18 * ACT;
        P.frown += k * 0.7;
        P.brow -= k * 0.2;
        P.jaw = Math.max(P.jaw, k * 0.16 * Math.abs(Math.sin(t * 9)));
        break;
      }
      case 'LAUGH':
      case 'gloat': {
        const big = clip.name === 'LAUGH' ? 1 : 0.55;
        const k = bump(t, 0, 0.3, clip.length - 0.7, clip.length) * big;
        const ha = Math.sin(t * 20);
        // una mano sulla pancia, l'altra batte sul tavolo
        act.follow([[0, null], [0.35, hand(0.03, 0.86, 0.27, [-1, 0.1, 0.25], [0, -0.1, -1], RELAX)], [clip.length - 0.6, hand(0.03, 0.86 + ha * 0.008, 0.27, [-1, 0.1, 0.25], [0, -0.1, -1], RELAX)], [clip.length, null]], t);
        P.lean += k * (-0.16 + ha * 0.028);
        P.pitch -= k * (0.3 - ha * 0.07);
        P.roll += Math.sin(t * 6) * 0.09 * k;
        P.shrug += k * (0.5 + ha * 0.4);
        P.jaw = Math.max(P.jaw, k * (0.36 + 0.2 * ha));
        P.cheek += k * 1.2;
        P.squint += k;
        P.brow += k * 0.6;
        break;
      }
      case 'SWEAT': {
        const k = bump(t, 0, 0.3, 1.9, 2.4);
        act.follow([[0, null], [0.5, hand(0.075, H.y + 0.09, H.z + 0.17, [-1, 0.25, 0.1], [0, -0.2, -1], RELAX)], [1.3, hand(-0.08, H.y + 0.1, H.z + 0.17, [-1, 0.25, 0.1], [0, -0.2, -1], RELAX)], [2, null]], t);
        P.sway += Math.sin(t * 31) * 0.008 * k;
        P.shrug += k * 0.8;
        P.lean -= k * 0.06;
        P.yaw += Math.sin(t * 4.4) * 0.35 * k * (1 - bump(t, 0.4, 0.55, 1.3, 1.5));
        P.brow += k * 1.4;
        P.frown -= k * 0.8;
        P.lid -= k * 0.35;
        P.ears += k * 0.7;
        P.fear = k;
        break;
      }
      case 'flinch': {
        // lo sparo di un altro: ci si ripara
        const k = bump(t, 0, 0.07, 0.35, 1.2);
        const cover = hand(0.1, H.y - 0.02, H.z + 0.26, [-0.35, 0.9, 0.1], [-0.2, 0.1, 1], RELAX, { spread: 0.8 });
        act.follow([[0, null], [0.12, cover], [0.42, cover], [1.2, null]], t);
        P.lean -= k * 0.24;
        P.shrug += k * 1.6;
        P.yaw += k * (clip.away || 0.4);
        P.pitch += k * 0.1;
        P.squint += bump(t, 0, 0.05, 0.3, 0.6) * 1.4;
        P.lid += bump(t, 0, 0.05, 0.25, 0.5) * 0.8;
        P.brow += bump(t, 0.3, 0.55, 0.9, 1.3) * 1.5;
        P.ears += k * 1.2;
        P.snap = 2.2;
        break;
      }
      case 'caught': {
        const k = bump(t, 0, 0.12, 1.2, 1.9);
        P.lean -= k * 0.14;
        P.jaw = Math.max(P.jaw, k * 0.3);
        P.lid -= k * 0.4;
        P.brow += k * 1.6;
        P.frown -= k * 0.5;
        P.ears += k * 0.8;
        P.pitch -= bump(t, 0, 0.15, 0.5, 0.9) * 0.12;
        P.pitch += bump(t, 0.8, 1.2, 1.4, 1.9) * 0.28;
        break;
      }
      case 'cheers':
      case 'drink': {
        const toast = clip.name === 'cheers';
        const g = a.glassHome;
        const mouth = v1.copy(a.mouthOffset);
        const at = hand(g.x * ACT + 0.035, T + 0.055, g.z - 0.035, [-0.3, -0.05, 1], [-1, 0, 0.1], GLASS);
        const high = hand(0.12, H.y + 0.2, 0.44, [-0.25, 0.25, 1], [-1, 0, 0.1], GLASS);
        const sipA = hand(0.045, H.y + mouth.y - 0.05, H.z + mouth.z + 0.02, [-0.35, 0.2, 0.9], [-1, 0.1, 0], GLASS);
        const sipB = hand(0.045, H.y + mouth.y - 0.01, H.z + mouth.z + 0.045, [-0.35, 0.72, 0.6], [-1, 0.1, 0], GLASS);
        const keys = toast
          ? [[0, null], [0.4, at], [0.5, at], [0.95, high], [1.6, high], [1.95, sipA], [2.2, sipB], [2.6, sipB], [3.1, at], [3.35, null]]
          : [[0, null], [0.42, at], [0.52, at], [1.02, sipA], [1.25, sipB], [1.7, sipB], [2.35, at], [2.45, at], [2.95, null]];
        act.follow(keys, t);
        const pick = toast ? 0.46 : 0.48;
        const put = toast ? 3.12 : 2.4;
        a.carry(a.glass, t > pick && t < put ? ACT : 0);
        const sip = toast ? bump(t, 1.9, 2.2, 2.6, 2.9) : bump(t, 0.95, 1.25, 1.7, 2.1);
        P.pitch += sip * -0.3 + bump(t, 0.1, 0.4, 0.5, 0.8) * 0.2;
        P.lean += (bump(t, 0.1, 0.4, 0.6, 1) + bump(t, toast ? 2.7 : 1.9, put - 0.05, put + 0.05, put + 0.4)) * 0.22 - sip * 0.06;
        P.jaw = Math.max(P.jaw, sip * 0.12);
        P.lid += sip * 0.35;
        if (toast) {
          const joy = bump(t, 0.7, 1, 1.6, 1.9);
          P.lean -= joy * 0.08;
          P.jaw = Math.max(P.jaw, joy * (0.3 + 0.14 * Math.sin(t * 19)));
          P.cheek += joy * 1.2;
          P.brow += joy;
          P.pitch -= joy * 0.16;
        }
        break;
      }
      case 'hello': {
        const wave = Math.sin(t * 13) * 0.3 * bump(t, 0.35, 0.5, 1.2, 1.4);
        const up = hand(0.3, H.y - 0.02, 0.26, [0.12 + wave, 1, 0.1], [0, 0, 1], FLAT, { spread: 1, pole: [0.8, -1, 0] });
        act.follow([[0, null], [0.4, up], [1.35, up], [1.85, null]], t);
        const k = bump(t, 0.1, 0.4, 1.3, 1.8);
        P.roll += k * 0.1;
        P.brow += k;
        P.cheek += k;
        P.pitch += bump(t, 0.1, 0.3, 0.4, 0.7) * 0.14;
        break;
      }
      case 'drum': {
        const tap = (i) => Math.max(0, Math.sin(t * 16 - i * 0.95)) * 0.34;
        const k = bump(t, 0, 0.25, 1.5, 1.9);
        act.goal.curl = act.goal.curl.map((c, i) => (i < 4 ? lerp(c, 0.12 + tap(3 - i), k) : c));
        P.roll += k * 0.05;
        break;
      }
      case 'chin': {
        const at = hand(0.035, H.y - 0.135, H.z + a.mouthOffset.z * 0.62, [-0.55, 0.75, -0.05], [0, 0.55, -0.8], [0.15, 0.6, 0.75, 0.85, 0.1]);
        act.follow([[0, null], [0.6, at], [2.7, at], [3.35, null]], t);
        const k = bump(t, 0.3, 0.7, 2.6, 3.2);
        P.lean += k * 0.06;
        P.roll -= k * 0.08;
        P.squint += k * 0.5;
        P.frown += k * 0.25;
        break;
      }
      case 'nails': {
        const at = hand(0.075, T + 0.36, 0.36, [-0.35, 0.95, 0.12], [0.1, 0.25, 1], [0.4, 0.45, 0.5, 0.55, 0.2]);
        const turn = hand(0.085, T + 0.37, 0.36, [-0.1, 1, 0.1], [0.5, 0.2, 1], FLAT, { spread: 0.9 });
        act.follow([[0, null], [0.55, at], [1.2, at], [1.6, turn], [2.2, turn], [2.9, null]], t);
        const k = bump(t, 0.3, 0.7, 2.2, 2.8);
        P.pitch += k * 0.24;
        P.yaw += k * 0.14 * ACT;
        P.roll += k * 0.1;
        P.brow += k * 0.5;
        P.lid += k * 0.12;
        break;
      }
      case 'smoke': {
        const cig = a.rig.cigarette || [0.03, -0.05, 0.15];
        const at = hand(cig[0] * ACT + 0.02, H.y + cig[1] - 0.045, H.z + cig[2] + 0.075, [-0.55, 0.8, -0.1], [0.1, 0.2, -1], [0.1, 0.12, 0.7, 0.8, 0.5], { spread: 0.4 });
        act.follow([[0, null], [0.55, at], [1.25, at], [1.8, null]], t);
        a.dragOnCigarette?.(bump(t, 0.55, 0.8, 1.2, 1.35), t > 1.5 && t < 2.4);
        P.pitch += bump(t, 0.4, 0.7, 1.2, 1.4) * 0.06 - bump(t, 1.4, 1.65, 2.2, 2.7) * 0.22;
        P.jaw = Math.max(P.jaw, bump(t, 1.45, 1.6, 2.1, 2.4) * 0.14);
        P.lid += bump(t, 0.5, 0.8, 1.3, 1.6) * 0.2;
        P.shrug += bump(t, 0.6, 1.2, 1.3, 1.9) * 0.5;
        break;
      }
      case 'neck':
        P.roll += Math.sin(smooth(0.1, 2.1, t) * Math.PI * 2) * 0.3;
        P.pitch += Math.sin(smooth(0.1, 2.1, t) * Math.PI) * 0.14;
        P.shrug += bump(t, 0.2, 0.7, 1.2, 1.9) * 0.6;
        P.lid += bump(t, 0.3, 0.6, 1.5, 1.9) * 0.4;
        break;
      case 'growl': {
        const k = bump(t, 0, 0.3, 1.1, 1.6);
        P.lean += k * 0.1;
        P.pitch += k * 0.12;
        P.frown += k * 1.2;
        P.jaw = Math.max(P.jaw, k * (0.1 + Math.sin(t * 40) * 0.015));
        P.ears += k;
        break;
      }
      case 'wipe': {
        const y = H.y + 0.085;
        act.follow([[0, null], [0.5, hand(0.09, y, H.z + 0.175, [-1, 0.25, 0.1], [0, -0.2, -1], FLAT)], [1.2, hand(-0.09, y, H.z + 0.175, [-1, 0.25, 0.1], [0, -0.2, -1], FLAT)], [2, null]], t);
        P.pitch -= bump(t, 0.4, 0.7, 1.2, 1.6) * 0.1;
        P.lid += bump(t, 0.4, 0.6, 1.1, 1.3) * 0.4;
        break;
      }
      case 'snort': {
        const k = bump(t, 0.35, 0.45, 0.6, 1);
        P.pitch += k * 0.22 - bump(t, 0, 0.3, 0.32, 0.45) * 0.14;
        P.shrug += bump(t, 0, 0.3, 0.4, 0.8);
        P.frown += k;
        P.ears += k * 0.8;
        if (t > 0.4 && !clip.hit) {
          clip.hit = true;
          a.puff?.();
        }
        break;
      }
      case 'knuckles': {
        if (a.opponentCardCount > 0 || self) break;
        const f = (s) => hand(0.03 + s * 0.012, T + 0.2, 0.46, [-1, -0.05, 0.35], [0, s > 0 ? -0.3 : 0.1, -1], s > 0 ? FIST : [0.6, 0.6, 0.6, 0.6, 0.4]);
        act.follow([[0, null], [0.5, f(1)], [1.7, f(1)], [2.3, null]], t);
        hold.follow([[0, null], [0.5, f(0)], [1.7, f(0)], [2.3, null]], t);
        P.shrug += bump(t, 0.6, 0.9, 1.3, 1.7) * 0.8;
        break;
      }
      case 'cock': {
        // il corvo inclina la testa a scatti
        const step = Math.floor(t / 0.45);
        P.roll += [0.34, 0.34, -0.26, 0][Math.min(3, step)] * bump(t, 0, 0.08, 1.5, 1.8);
        P.yaw += [0.2, -0.15, -0.3, 0][Math.min(3, step)];
        P.snap = 2.4;
        break;
      }
      case 'hat': {
        const at = hand(0.125, H.y + 0.135, H.z + 0.1, [-0.45, 0.35, 0.3], [-0.75, 0.2, -0.6], PINCH);
        act.follow([[0, null], [0.55, at], [1.2, at], [1.9, null]], t);
        a.tiltHat = bump(t, 0.6, 0.8, 1, 1.25) * 0.16;
        P.pitch += bump(t, 0.6, 0.8, 1, 1.4) * 0.14;
        break;
      }
      case 'sort': {
        if (!(a.opponentCardCount > 1)) break;
        const at = hand(-0.1, T + 0.32, 0.42, [-0.7, 0.35, 0.3], [-0.35, -0.2, 0.9], PINCH);
        const over = hand(-0.03, T + 0.34, 0.41, [-0.7, 0.3, 0.3], [-0.35, -0.2, 0.9], PINCH);
        act.follow([[0, null], [0.45, at], [0.85, over], [1.15, at], [1.35, at], [1.95, null]], t);
        P.peek = Math.max(P.peek, bump(t, 0.1, 0.4, 1.4, 1.9));
        P.pitch += bump(t, 0.1, 0.4, 1.4, 1.9) * 0.24;
        break;
      }
      case 'roulette': this.roulette(clip, P); break;
      case 'poison': this.poison(clip, P); break;
      default:
    }
  }

  /** Prende il revolver, fa girare il tamburo, lo porta alla tempia, preme. Lo sparo è a 1,95 s. */
  roulette(clip, P) {
    const a = this.a;
    const T = a.tableY;
    const t = clip.t;
    const H = this.headPoint;
    const { act, hold } = this;
    const home = a.revolverHome;
    const grab = hand(home.x * ACT + 0.01, T + 0.03, home.z - 0.03, [-0.35, -0.15, 1], DOWN, RELAX, { spread: 0.4 });
    const front = hand(a.self ? 0.13 : 0.08, T + (a.self ? 0.42 : 0.3), a.self ? 0.42 : 0.4, [-0.55, 0.75, 0.35], [-0.75, -0.6, 0.1], TRIGGER);
    const shake = smooth(1.3, 1.95, t) * (t < 1.95 ? 1 : 0);
    const jx = (Math.sin(t * 43) * 0.004 + Math.sin(t * 71) * 0.003) * shake;
    const jy = (Math.sin(t * 53) * 0.004 + Math.cos(t * 37) * 0.003) * shake;
    const temple = a.self
      ? hand(0.2 + jx, 1.4 + jy, 0.44, [-0.42, 0.2, -1], [1, 0, -0.42], TRIGGER, { pole: [1, -0.8, 0.3] })
      : hand(H.x * ACT + 0.27 + a.headHalf + jx, H.y + a.templeY + jy, H.z + 0.03, [-1, 0.06, 0], [0, 0.05, -1], TRIGGER, { pole: [0.9, -0.8, -0.35] });
    const squeeze = { ...temple, resolved: null, curl: [0.42 + 0.3 * smooth(1.6, 1.95, t), ...TRIGGER.slice(1)] };
    const low = hand(0.16, T + 0.16, 0.42, [-0.4, -0.2, 0.9], [-0.7, -0.7, 0], TRIGGER);
    act.follow([[0, null], [0.34, grab], [0.42, grab], [0.8, front], [0.94, front], [1.36, temple], [1.95, squeeze], [2.25, temple], [2.62, low], [2.95, grab], [3.02, grab], [3.3, null]], t);
    a.carry(a.revolver.group, t > 0.38 && t < 2.98 ? ACT : 0);
    if (t > 0.55 && t < 1.3) a.revolver.cylinder.rotation.z += P.dt * lerp(30, 6, smooth(0.55, 1.3, t));
    // le carte vengono abbassate: ora non contano più
    if (!a.self) hold.follow([[0, null], [0.5, a.opponentCardCount > 0 ? hand(0.15, T + 0.1, 0.52, [-0.75, 0.35, 0.6], [-0.1, -0.6, -0.8], FAN) : null], [2.7, a.opponentCardCount > 0 ? hand(0.15, T + 0.1, 0.52, [-0.75, 0.35, 0.6], [-0.1, -0.6, -0.8], FAN) : null], [3.2, null]], t);

    const reach = bump(t, 0, 0.32, 0.42, 0.8);
    const aimed = bump(t, 0.95, 1.36, 1.95, 2.3);
    P.lean += reach * 0.3 - aimed * 0.05;
    P.twist -= reach * 0.14 * ACT;
    P.pitch += reach * 0.26 + bump(t, 0.5, 0.75, 0.9, 1.1) * 0.24;
    P.yaw = lerp(P.yaw, 0, smooth(0, 0.3, t) * (1 - smooth(2.6, 3.2, t)));
    P.yaw += reach * 0.3 * ACT + aimed * 0.12 * HOLD;
    P.roll += aimed * 0.13 * ACT;
    P.shrug += aimed * 1.1;
    P.brow += bump(t, 0.6, 1.1, 1.95, 2.2) * 1.6;
    P.frown -= aimed * 0.6;
    P.lid -= bump(t, 0.8, 1.1, 1.45, 1.6) * 0.35;
    const shut = bump(t, 1.5, 1.7, 2.02, 2.2); // stringe gli occhi un attimo prima
    P.lid += shut * 1.2;
    P.squint += shut * 1.4;
    P.cheek += shut * 0.8;
    P.ears += aimed;
    P.jaw = Math.max(P.jaw, bump(t, 1.35, 1.55, 1.9, 1.97) * 0.07);
    P.sway += (Math.sin(t * 47) * 0.004 + Math.sin(t * 31) * 0.004) * shake;
    P.fear = Math.max(P.fear, aimed);
    P.snap = 1.6;

    if (t >= 1.95 && !clip.pulled) {
      clip.pulled = true;
      if (clip.fired) {
        a.fireRevolver();
        this.die('shot');
        clip.onOutcome?.(true);
        return;
      }
      clip.onOutcome?.(false);
    }
    if (clip.pulled) {
      const jolt = bump(t, 1.95, 1.99, 2.03, 2.25);
      P.roll += jolt * 0.2 * ACT;
      P.shrug += jolt * 0.8;
      // sospiro
      const relief = bump(t, 2.15, 2.45, 2.7, 3.3);
      P.lean += relief * 0.12;
      P.pitch += relief * 0.3;
      P.shrug -= relief * 0.8;
      P.jaw = Math.max(P.jaw, bump(t, 2.1, 2.3, 2.6, 2.9) * 0.22);
      P.lid += bump(t, 2.2, 2.4, 2.65, 2.9) * 0.6;
    }
  }

  /** Stappa la fiala, la beve d'un fiato e aspetta. L'effetto arriva a 1,2 s. */
  poison(clip, P) {
    const a = this.a;
    const T = a.tableY;
    const t = clip.t;
    const H = this.headPoint;
    const { act } = this;
    const home = a.vialHome;
    const mouth = a.mouthOffset;
    const grab = hand(home.x * ACT + 0.03, T + 0.06, home.z - 0.035, [-0.35, -0.05, 1], [-1, 0, 0.1], GLASS);
    const look = hand(0.06, T + 0.3, 0.42, [-0.45, 0.2, 0.9], [-1, 0, 0], GLASS);
    const up = a.self
      ? hand(0.06, 1.36, 0.3, [-0.35, 0.75, 0.45], [-1, 0.1, 0], GLASS)
      : hand(0.045, H.y + mouth.y - 0.01, H.z + mouth.z + 0.05, [-0.35, 0.78, 0.5], [-1, 0.1, 0], GLASS);
    const cough = hand(0.03, H.y + mouth.y - 0.02, H.z + mouth.z + 0.07, [-0.8, 0.5, -0.1], [0, 0.1, -1], FIST);
    act.follow([[0, null], [0.24, grab], [0.3, grab], [0.62, look], [0.68, look], [0.95, up], [1.3, up], [1.6, clip.fatal || a.self ? look : cough], [2.2, clip.fatal || a.self ? look : cough], [2.8, null]], t);
    a.carry(a.handVial, t > 0.27 && t < 1.42 ? ACT : 0);
    a.handVial.visible = t > 0.27 && t < 1.42;
    P.lean += bump(t, 0, 0.22, 0.3, 0.6) * 0.18;
    P.pitch += bump(t, 0, 0.2, 0.3, 0.55) * 0.2 - bump(t, 0.75, 1, 1.25, 1.5) * 0.42;
    P.jaw = Math.max(P.jaw, bump(t, 0.75, 0.95, 1.2, 1.4) * 0.2 + bump(t, 0.95, 1, 1.25, 1.3) * 0.05 * Math.sin(t * 30));
    P.frown += bump(t, 0.35, 0.6, 1.2, 1.4) * 0.6;
    P.squint += bump(t, 0.9, 1.1, 1.9, 2.3) * 1.2;
    P.lid += bump(t, 0.9, 1.1, 1.6, 2) * 0.7;
    P.snap = 1.7;
    if (t >= 1.2 && !clip.drank) {
      clip.drank = true;
      if (clip.fatal) {
        a.carry(a.handVial, 0);
        a.handVial.visible = false;
        this.die('poison');
        clip.onOutcome?.(true);
        return;
      }
      clip.onOutcome?.(false);
    }
    if (clip.drank) {
      const k = bump(t, 1.4, 1.55, 2.1, 2.6);
      const fit = Math.sin((t - 1.4) * 19);
      P.lean += k * (0.16 + 0.05 * fit);
      P.pitch += k * (0.2 + 0.09 * fit);
      P.shrug += k * (0.7 + 0.4 * fit);
      P.jaw = Math.max(P.jaw, k * (0.18 + 0.12 * fit));
      P.brow += k;
    }
  }

  /** Dopo lo sparo ci si accascia sul tavolo; il veleno invece rovescia all'indietro. */
  dying(P) {
    const a = this.a;
    const d = this.death;
    const T = a.tableY;
    const t = d.t;
    const s = d.side;
    P.breath = 0;
    P.think = 0;
    P.speed = 9;
    if (d.kind === 'poison') {
      const throat = (side) => hand(0.02 + (side > 0 ? 0.02 : 0), this.headPoint.y - 0.18, this.headPoint.z + 0.1, [-0.85, 0.45, -0.3], [0, 0, -1], [0.5, 0.55, 0.6, 0.6, 0.5]);
      const hang = (side) => hand(0.36, 0.5, 0.06 + side * 0.03, [0.05, -1, 0.15], [-1, 0, 0], LIMP, { pole: [0.3, 0, -1] });
      this.act.follow([[0, null], [0.22, throat(1)], [0.85, throat(1)], [1.5, hang(1)]], t);
      this.hold.follow([[0, null], [0.28, throat(-1)], [0.8, throat(-1)], [1.45, hang(-1)]], t);
      const choke = bump(t, 0, 0.15, 0.7, 0.95);
      const fall = smooth(0.75, 1.35, t);
      P.lean = 0.06 + choke * (0.22 + 0.05 * Math.sin(t * 24)) - fall * 0.36;
      P.sway = Math.sin(t * 21) * 0.03 * choke + fall * 0.14 * s;
      P.pitch = choke * -0.2 - fall * (0.72 - 0.08 * Math.sin(smooth(1.2, 1.7, t) * Math.PI));
      P.roll = fall * 0.36 * s;
      P.yaw = fall * 0.25 * s;
      P.jaw = 0.12 + choke * 0.3 + fall * 0.22;
      P.lid = lerp(choke * -0.4, 0.55, fall);
      P.brow = choke * 1.5;
      P.slide = fall * -0.03;
      P.ears = choke;
    } else {
      const jolt = bump(t, 0, 0.05, 0.1, 0.3);
      const fall = smooth(0.12, 0.72, t);
      const settle = Math.sin(smooth(0.7, 1.1, t) * Math.PI) * 0.05;
      const flung = hand(0.42, 1.12, 0.12, [0.6, 0.4, 0.3], [0, -1, 0.2], LIMP);
      const down = hand(0.33, T + 0.022, 0.74, [0.25, -0.02, 1], DOWN, LIMP);
      const down2 = hand(0.29, T + 0.022, 0.66, [-0.45, -0.02, 1], DOWN, LIMP);
      this.act.follow([[0, null], [0.12, flung], [0.66, down], [9, down]], t);
      this.hold.follow([[0, null], [0.2, null], [0.7, down2], [9, down2]], t);
      a.carry(a.revolver.group, 0);
      P.lean = 0.06 + fall * 1.0 - jolt * 0.1 - settle;
      P.slide = fall * -0.02;
      P.sway = (jolt * 0.12 + fall * 0.08) * ACT;
      P.roll = (jolt * 0.75 + fall * 0.42) * ACT;
      P.pitch = fall * 0.12 - settle;
      P.yaw = fall * 0.55 * -ACT;
      P.jaw = 0.08 + fall * 0.12;
      P.lid = 0.6;
      P.snap = 2.4;
      P.speed = 14;
    }
  }

  // ── fotogramma ────────────────────────────────────────────────────────────

  update(dt, time) {
    const a = this.a;
    this.time = time;
    const P = {
      dt, lean: 0.06, twist: 0, sway: 0, slide: 0, yaw: 0, pitch: 0, roll: 0, shrug: 0, jaw: 0, lid: 0, squint: 0, brow: 0, frown: 0, cheek: 0, ears: 0,
      breath: 0, think: 0, peek: 0, fear: 0, snap: 1, speed: 16
    };
    a.tiltHat = 0;
    this.lively(P, dt, time);

    if (this.death) {
      this.death.t += dt;
      this.rest(P);
      this.dying(P);
    } else {
      this.rest(P);
      if (!this.clip) this.pickIdle(dt);
      const clip = this.clip || this.idle;
      if (clip) {
        clip.t += dt;
        this.perform(clip, P);
        if (clip.name !== 'drum' && !IDLES.has(clip.name)) P.speed = 30;
        // la fine arriva dopo l'esito: chi muore passa da die(), che azzera già il gesto
        if (clip.t >= clip.length + (clip.wait || 0)) {
          if (this.clip === clip) this.clip = null;
          if (this.idle === clip) this.idle = null;
          a.stow();
          clip.onEnd?.();
        }
      }
    }
    this.apply(P, dt, time);
  }

  /** Respiro, sguardo, peso che si sposta. */
  lively(P, dt, time) {
    const a = this.a;
    const calm = this.death ? 0 : 1;
    const rate = (this.clip?.name === 'roulette' || this.clip?.name === 'SWEAT' ? 4.4 : 1.7) / Math.sqrt(this.temper.breath);
    this.breathPhase = (this.breathPhase || this.phase) + dt * rate;
    P.breath = Math.sin(this.breathPhase) * calm;
    P.think = a.isActiveTurn && !this.clip && calm ? 1 : 0;
    const shift = Math.sin(time * 0.43 + this.phase) + Math.sin(time * 0.27 + this.phase * 2.3) * 0.6;
    P.lean += P.breath * 0.007 + P.think * 0.07;
    P.sway += shift * 0.016 * calm;
    P.twist += Math.sin(time * 0.33 + this.phase * 1.7) * 0.03 * calm;
    P.shrug += Math.max(0, P.breath) * 0.12;

    if (time >= this.gaze.at) {
      const r = Math.random();
      const cards = a.gameMode === 'DECK' && a.opponentCardCount > 0;
      if (cards && r < (P.think ? 0.6 : 0.3)) this.gaze = { yaw: rand(-0.05, 0.12), pitch: 0.34, peek: true, at: time + rand(0.9, 2) };
      else if (r < 0.75) this.gaze = { yaw: rand(-0.5, 0.5), pitch: rand(-0.06, 0.08), at: time + rand(0.9, 3) };
      else this.gaze = { yaw: 0, pitch: 0, at: time + rand(1, 2.6) };
    }
    P.peek = this.gaze.peek && calm ? 1 : 0;
    P.yaw = a.targetYaw + this.gaze.yaw * 0.6;
    P.pitch = a.targetPitch * 0.8 + this.gaze.pitch * (this.gaze.peek ? 1 : 0.6) + 0.02;
    if (this.focus) {
      const f = this.focus;
      if (f.delay > 0) f.delay -= dt;
      else {
        f.left -= dt;
        v1.copy(f.point);
        a.root.worldToLocal(v1).sub(this.headPoint);
        P.yaw = clamp(Math.atan2(v1.x, v1.z), -1.5, 1.5);
        P.pitch = clamp(-Math.atan2(v1.y, Math.hypot(v1.x, v1.z)), -0.4, 0.62);
        P.peek = 0;
        if (f.left <= 0) this.focus = null;
      }
    }
    P.yaw = clamp(P.yaw, -1.5, 1.5);
    P.roll += -P.yaw * 0.08 + shift * 0.02;
    P.twist += P.yaw * 0.22;
    P.frown += P.think * 0.35;
    // chi parla muove anche la testa
    P.jaw = a.mouthLevel * 0.42;
    P.pitch -= a.mouthLevel * 0.05;
    P.brow += a.mouthLevel * 0.5;
  }

  pickIdle(dt) {
    if (this.idle || this.a.self) return;
    this.nextIdle -= dt;
    if (this.nextIdle > 0) return;
    this.nextIdle = rand(3, 8.5) * this.temper.pace;
    let options = this.temper.idles;
    if (this.a.isActiveTurn) options = ['chin', 'drum', 'sort'];
    else if (this.a.opponentCardCount > 1) options = [...options, 'sort'];
    let name = options[Math.floor(Math.random() * options.length)];
    if (name === 'drink' && !this.a.glass.visible) name = 'drum';
    if (name === 'smoke' && !this.a.rig.cigarette) name = 'chin';
    if (name === 'hat' && !this.a.head?.hat) name = 'neck';
    this.idle = { name, t: 0, length: LENGTH[name] };
  }

  apply(P, dt, time) {
    const a = this.a;
    const v = {};
    for (const [name, spring] of Object.entries(this.springs)) {
      const base = CHANNELS[name];
      spring.k = base * P.snap * P.snap;
      spring.c = 2 * Math.sqrt(spring.k) * 0.86;
      v[name] = spring.step(P[name], dt);
    }
    if (a.self) {
      // in prima persona il busto resta quasi fermo: a muoversi sono le mani
      v.lean = Math.min(v.lean, 0.06) * 0.6 + Math.max(0, v.lean - 0.06) * 0.35;
      v.sway *= 0.4;
      v.twist *= 0.5;
    }

    const torso = a.torso;
    if (a.self) a.bodyPivot.position.set(0, 0.4, 0.26);
    else a.bodyPivot.position.set(0, 0.5, -0.02 + v.slide);
    a.bodyPivot.rotation.set(v.lean * 0.34, v.twist * 0.25, v.sway * 0.5);
    torso.spine.rotation.set(v.lean * 0.36, v.twist * 0.35, v.sway * 0.3);
    torso.chest.rotation.set(v.lean * 0.3 - P.breath * 0.006, v.twist * 0.4, v.sway * 0.2);
    const air = 1 + P.breath * 0.022 * this.temper.breath;
    torso.ribs.scale.set(1 + (air - 1) * 0.5, 1, air);

    const yaw = v.yaw - v.twist * 0.9;
    const pitch = v.pitch - (v.lean - 0.06) * 0.55 * (this.death ? 0.15 : 1); // la testa resta dritta quando ci si sporge
    torso.neck.rotation.set(pitch * 0.38, yaw * 0.42, v.roll * 0.3);
    a.headGroup.rotation.set(pitch * 0.62, yaw * 0.58, v.roll * 0.7);
    a.jawPivot.rotation.x = v.jaw;

    for (const [side, pivot] of [[-1, a.leftArmPivot], [1, a.rightArmPivot]]) {
      pivot.position.set(side * (a.rig.shoulderX - v.shrug * 0.006), a.rig.shoulderY - 0.36 + v.shrug * 0.022, v.shrug * 0.008);
    }

    this.face(v, P, dt, time);
    this.tailAndEars(v, P, dt, time);

    a.root.updateWorldMatrix(true, false);
    a.bodyPivot.updateWorldMatrix(false, true);
    m1.copy(torso.chest.matrixWorld).invert().multiply(a.root.matrixWorld);
    q1.setFromRotationMatrix(m1.extractRotation(m1));
    m1.copy(torso.chest.matrixWorld).invert().multiply(a.root.matrixWorld);
    for (const [handState, arm] of [[this.act, a.leftArm], [this.hold, a.rightArm]]) {
      handState.chase(dt, P.speed);
      v1.copy(handState.p).applyMatrix4(m1);
      v2.copy(handState.pole).applyQuaternion(q1).normalize();
      if (a.self) {
        // le spalle non si vedono: seguono la mano, così il braccio arriva sempre
        v3.subVectors(v1, arm.pivot.position);
        const over = v3.length() - (arm.upperLength + arm.foreLength) * 0.9;
        if (over > 0) arm.pivot.position.addScaledVector(v3.normalize(), over);
      }
      arm.reach(v1, handState.q.clone().premultiply(q1), v2);
      arm.setFingers(handState.curl, handState.spread);
    }
    a.headGroup.getWorldPosition(this.headPoint);
    a.root.worldToLocal(this.headPoint);
  }

  face(v, P, dt, time) {
    const a = this.a;
    const b = this.blink;
    if (b.t < 0 && time >= b.at && !this.death) {
      b.t = 0;
      b.again = !b.again && Math.random() < 0.2;
      b.at = time + (b.again ? 0.3 : rand(1.8, 5));
    }
    let shut = 0;
    if (b.t >= 0) {
      b.t += dt * 6;
      shut = b.t < 0.35 ? smooth(0, 0.35, b.t) : 1 - smooth(0.45, 1, b.t);
      if (b.t >= 1) b.t = -1;
    }
    const lid = Math.max(clamp(0.2 + v.lid * 0.75, -0.12, 1), shut);
    a.setLids(lid, clamp(v.squint * 0.45 + shut * 0.25, 0, 0.6));
    if (a.head) {
      a.head.brows.forEach((bone, i) => {
        const s = i ? 1 : -1;
        bone.position.y = bone.userData.y + clamp(v.brow, -1, 1.7) * 0.0062 - Math.max(0, v.frown) * 0.0045;
        bone.position.x = bone.userData.x - s * v.frown * 0.0035;
        bone.rotation.z = s * v.frown * 0.34;
      });
      a.head.cheeks.forEach((bone) => {
        bone.position.y = bone.userData.y + clamp(v.cheek + v.squint * 0.5, 0, 1.6) * 0.0062;
      });
      if (a.head.hat && !a.hatOff) a.head.hat.rotation.x = a.tiltHat;
    }
    // gli occhi arrivano prima della testa e tremano appena
    if (this.saccadeAt === undefined || time > this.saccadeAt) {
      this.saccade = [rand(-0.05, 0.05), rand(-0.03, 0.03)];
      this.saccadeAt = time + rand(0.25, 1.1);
    }
    const lead = clamp((P.yaw - this.springs.yaw.value) * 0.9 + P.yaw * 0.12, -0.42, 0.42) + this.saccade[0];
    const tilt = clamp((P.pitch - this.springs.pitch.value) * 0.7 + P.pitch * 0.25, -0.26, 0.28) + this.saccade[1];
    const k = Math.min(1, dt * 26);
    for (const pupil of a.pupils) {
      const calm = this.death ? 0 : 1;
      pupil.rotation.y = lerp(pupil.rotation.y, lead * calm, k);
      pupil.rotation.x = lerp(pupil.rotation.x, tilt * calm, k);
    }
  }

  tailAndEars(v, P, dt, time) {
    const a = this.a;
    const inv = dt > 0 ? 1 / dt : 0;
    const spinY = clamp((v.yaw - this.lastYaw) * inv, -6, 6);
    const spinX = clamp((v.pitch - this.lastPitch) * inv, -6, 6);
    this.lastYaw = v.yaw;
    this.lastPitch = v.pitch;
    const swing = this.earSwing.step(-spinY * 0.05, dt);
    const bob = this.earBob.step(-spinX * 0.06, dt);
    const flick = this.earFlick;
    flick.t += dt;
    if (time > flick.at && !this.death) {
      flick.at = time + rand(2.5, 9);
      flick.t = 0;
      flick.side = Math.random() > 0.5 ? 1 : -1;
    }
    for (const ear of a.head?.ears || []) {
      const twitch = flick.side === ear.side && flick.t < 0.4 ? Math.sin(flick.t * 34) * (0.4 - flick.t) * 0.9 : 0;
      const drop = this.death ? 0.25 : 0;
      ear.base.rotation.set(bob - v.ears * 0.42, ear.side * v.ears * 0.25, -ear.side * (v.ears * 0.32 + drop) + swing + twitch);
      ear.tip.rotation.set(bob * 1.5 - v.ears * 0.2, 0, swing * 1.5 + twitch * 0.7 - ear.side * drop);
    }
    if (a.head?.plume) a.head.plume.rotation.set(bob * 1.2 + Math.sin(time * 1.3) * 0.02, 0, swing * 1.6 + Math.sin(time * 1.7 + 1) * 0.025);
    if (a.head?.ring) a.head.ring.rotation.set(-v.pitch * 0.6 + bob * 3, 0, swing * 3);
    const tail = a.torso.tail;
    if (tail.length) {
      const mood = this.death ? 0.08 : 1 + v.ears * 1.4 + P.think * 0.5;
      this.tailPhase += dt * (0.9 + mood * 0.5);
      tail.forEach((bone, i) => {
        if (!i) return;
        const wave = Math.sin(this.tailPhase - i * 0.75) * 0.13 * mood;
        bone.rotation.set(Math.sin(this.tailPhase * 0.7 - i * 0.6) * 0.07 * mood, 0, wave * a.torso.tailSide);
      });
    }
  }
}
