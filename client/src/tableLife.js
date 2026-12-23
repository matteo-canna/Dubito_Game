import * as THREE from 'three';
import { getCardBackTexture } from './decoTextures.js';
import { removeMeshTree } from './meshResources.js';

/**
 * La vita del tavolo: i colpi fanno saltare gli oggetti e oscillare la lampada, il mazzo distribuisce
 * le carte a ogni giro, e i piccoli ritardi della recitazione seguono il tempo della scena.
 */
export const DECK_SPOT = new THREE.Vector3(-0.3, 0.79, -0.12);

export class TableLife {
  constructor(scene) {
    this.scene = scene;
    this.lamp = { x: 0, z: 0, vx: 0, vz: 0 };
    this.hop = { y: 0, v: 0, tilt: 0 };
    this.timers = [];
    this.packets = [];
    this._due = [];
    this._stageEvent = null;
    this._stageLeft = 0;
    this._stageDur = 1;
    this._stageClock = 0;
  }

  after(seconds, fn) {
    this.timers.push({ left: seconds, fn });
  }

  /** Una manata sul tavolo: 1 è un pugno. */
  kick(force) {
    this.hop.v = Math.max(this.hop.v, 0.34 * force);
    this.hop.tilt = (Math.random() - 0.5) * 0.016 * force;
    this.lamp.vz += (Math.random() - 0.5) * 0.12 * force;
    this.lamp.vx += (Math.random() - 0.5) * 0.08 * force;
    this.scene.cameraShake = Math.max(this.scene.cameraShake, 0.13 * force);
  }

  gunshot() {
    const a = Math.random() * Math.PI * 2;
    this.lamp.vx += Math.cos(a) * 0.32;
    this.lamp.vz += Math.sin(a) * 0.32;
    this.hop.v = Math.max(this.hop.v, 0.16);
  }

  /** Fa reagire il locale (barman, pianista, cliente e palco) a 'shot', 'liar' o 'win'. */
  react(evento) {
    if (evento !== 'shot' && evento !== 'liar' && evento !== 'win') return;
    const regulars = this.scene?.regulars;
    if (regulars) {
      for (let i = 0; i < regulars.length; i++) {
        regulars[i]._triggerReaction?.(evento);
      }
    }
    this._stageEvent = evento;
    this._stageDur = evento === 'win' ? 3.2 : evento === 'shot' ? 2.6 : 2.4;
    this._stageLeft = this._stageDur;

    if (evento === 'liar') {
      this.lamp.vx += (Math.random() - 0.5) * 0.05;
      this.lamp.vz += (Math.random() - 0.5) * 0.05;
    } else if (evento === 'shot' && Math.abs(this.lamp.vx) + Math.abs(this.lamp.vz) < 0.1) {
      this.gunshot();
    }
  }

  /** Un mazzetto di cinque carte scivola dal mazzo al posto; restituisce quando arriva. */
  deal(target, yaw, order) {
    const start = 0.12 + order * 0.085;
    const flight = 0.42;
    const mesh = new THREE.Group();
    const back = new THREE.MeshStandardMaterial({ map: getCardBackTexture(), roughness: 0.55 });
    const edge = new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.7 });
    for (let i = 0; i < 3; i++) {
      const card = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.0024, 0.15), [edge, edge, back, edge, edge, edge]);
      card.position.set((i - 1) * 0.004, i * 0.0026 + 0.002, (i - 1) * -0.003);
      card.rotation.y = (i - 1) * 0.07;
      card.receiveShadow = true;
      mesh.add(card);
    }
    mesh.visible = false;
    this.scene.scene.add(mesh);
    this.packets.push({ mesh, target, yaw, t: -start, flight, spin: 4 + Math.random() * 2.5 });
    return start + flight;
  }

  update(dt) {
    // Rimozione in-place dei timer scaduti senza allocare array a ogni fotogramma
    this._due.length = 0;
    let write = 0;
    for (let i = 0; i < this.timers.length; i++) {
      const timer = this.timers[i];
      timer.left -= dt;
      if (timer.left <= 0) this._due.push(timer.fn);
      else this.timers[write++] = timer;
    }
    this.timers.length = write;
    for (let i = 0; i < this._due.length; i++) this._due[i]();

    const { lamp, hop } = this;
    for (let left = dt; left > 1e-5; left -= 0.016) {
      const h = Math.min(left, 0.016);
      lamp.vx -= (lamp.x * 7.5 + lamp.vx * 0.55) * h;
      lamp.vz -= (lamp.z * 7.5 + lamp.vz * 0.55) * h;
      lamp.x += lamp.vx * h;
      lamp.z += lamp.vz * h;
      if (hop.y > 0 || hop.v > 0) {
        hop.v -= 9.8 * h;
        hop.y += hop.v * h;
        if (hop.y <= 0) {
          hop.y = 0;
          hop.v = hop.v < -0.12 ? -hop.v * 0.34 : 0;
        }
      }
    }
    const loose = this.scene.tablePropsGroup;
    if (loose) {
      loose.position.y = hop.y;
      loose.rotation.z = hop.tilt * Math.min(1, hop.y / 0.004);
    }
    if (this.scene.pileGroup) {
      this.scene.pileGroup.position.y = hop.y * 0.6;
    }

    // Respiro discreto del palco esistente (alone e sipario) senza nuove luci né mesh
    this._stageClock += dt;
    let sway = 0.0025;
    if (this._stageLeft > 0) {
      this._stageLeft = Math.max(0, this._stageLeft - dt);
      if (this._stageLeft === 0) this._stageEvent = null;
    }
    const stage = this.scene.stage;
    if (stage?.glow?.material) {
      let op = 0.22 + Math.sin(this._stageClock * 1.4) * 0.018;
      if (this._stageEvent) {
        const p = 1 - this._stageLeft / this._stageDur;
        const env = Math.sin(p * Math.PI);
        if (this._stageEvent === 'shot') {
          op -= env * 0.09 + Math.sin(p * 34) * 0.025 * (1 - p);
          sway += env * 0.006;
        }
        else if (this._stageEvent === 'liar') op -= env * 0.065;
        else if (this._stageEvent === 'win') op += env * 0.1;
      }
      stage.glow.material.opacity = Math.max(0.08, Math.min(0.36, op));
    }
    if (stage?.curtain) {
      stage.curtain.rotation.z = Math.sin(this._stageClock * 0.9) * sway;
    }

    // Aggiornamento e pulizia in-place dei mazzetti distribuiti
    let pWrite = 0;
    for (let i = 0; i < this.packets.length; i++) {
      const p = this.packets[i];
      p.t += dt;
      if (p.t > p.flight + 0.32) {
        removeMeshTree(p.mesh);
        continue;
      }
      this.packets[pWrite++] = p;
      const k = Math.min(1, p.t / p.flight);
      if (k <= 0) continue;
      p.mesh.visible = true;
      const ease = 1 - (1 - k) ** 2.4;
      p.mesh.position.lerpVectors(DECK_SPOT, p.target, ease);
      p.mesh.position.y += Math.sin(k * Math.PI) * 0.05;
      p.mesh.rotation.y = p.yaw + (1 - ease) * p.spin;
    }
    this.packets.length = pWrite;
  }
}
