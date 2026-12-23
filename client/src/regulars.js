import * as THREE from 'three';
import { cloneBlenderProp } from './characterBuilder.js';
import { getIrisTexture } from './cardTextures.js';

// Le comparse del locale: barman, pianista e cliente. Modelli da blender/extras.py, animazione minima.
const RIGS = {
  gufo: { shoulder: [0.195, 0.545], head: [0.645, 0.165], eye: [0.050, 0.030, 0.078], r: 0.0325, iris: 0xf0920f, lid: 0x4a3322 },
  ariete: { shoulder: [0.20, 0.545], head: [0.645, 0.165], eye: [0.062, 0.024, 0.060], r: 0.0212, iris: 0xcf9d45, lid: 0x3b2c24 },
  coccodrillo: { shoulder: [0.21, 0.545], head: [0.645, 0.165], eye: [0.052, 0.068, 0.040], r: 0.0202, iris: 0xd9bf2a, lid: 0x26331c }
};

export class Regular {
  constructor(id, pose) {
    const rig = RIGS[id];
    const glb = cloneBlenderProp(id);
    this.pose = pose;
    this.ready = Boolean(glb);
    this.root = new THREE.Group();
    this.phase = Math.random() * 6;
    this.blinkAt = 2 + Math.random() * 3;
    this.blinkDur = 0.14;
    this.look = 0;
    this.lookTilt = 0;
    this.nextLookAt = 0;
    this._baseY = pose === 'barman' ? 0.82 : 0.5;
    this._event = null;
    this._eventLeft = 0;
    this._eventDur = 1;
    this._eventBlend = 0;
    if (!glb) return;

    this.body = new THREE.Group();
    this.body.position.y = this._baseY;
    this.root.add(this.body);
    const take = (name, parent) => {
      const mesh = glb.getObjectByName(name);
      if (mesh) parent.add(mesh);
    };
    take('TorsoMesh', this.body);
    take('LegsMesh', this.body);
    this.head = new THREE.Group();
    this.head.position.set(0, rig.head[0] + rig.head[1], 0.02);
    this.body.add(this.head);
    take('HeadMesh', this.head);
    this.arms = [-1, 1].map((side) => {
      const arm = new THREE.Group();
      arm.position.set(side * rig.shoulder[0], rig.shoulder[1], 0);
      take(side < 0 ? 'LeftArmMesh' : 'RightArmMesh', arm);
      this.body.add(arm);
      return arm;
    });

    const eyeMat = new THREE.MeshStandardMaterial({ map: getIrisTexture(rig.iris), roughness: 0.08, envMapIntensity: 1.4 });
    const ballMat = new THREE.MeshStandardMaterial({ color: 0xd8c9a8, roughness: 0.15 });
    const lidMat = new THREE.MeshStandardMaterial({ color: rig.lid, roughness: 0.8 });
    this.lids = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * rig.eye[0], rig.eye[1], rig.eye[2]);
      eye.add(new THREE.Mesh(new THREE.SphereGeometry(rig.r, 14, 10), ballMat));
      const iris = new THREE.Mesh(new THREE.CircleGeometry(rig.r * 0.7, 16), eyeMat);
      const pos = iris.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const d = rig.r ** 2 - pos.getX(i) ** 2 - pos.getY(i) ** 2;
        pos.setZ(i, Math.sqrt(Math.max(d, 1e-6)) + 0.001);
      }
      eye.add(iris);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(rig.r * 1.05, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), lidMat);
      eye.add(lid);
      this.lids.push(lid);
      this.head.add(eye);
    }

    if (pose === 'barman') {
      this.cloth = new THREE.Mesh(
        new THREE.SphereGeometry(0.05, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xe6ddc8, roughness: 0.95 })
      );
      this.cloth.scale.set(1.1, 0.55, 0.8);
      this.cloth.position.set(-0.03, -0.24, 0.46);
      this.arms[1].add(this.cloth);
      const glass = cloneBlenderProp('whiskey_glass');
      if (glass) {
        glass.position.set(0.02, -0.25, 0.43);
        this.arms[0].add(glass);
      }
    } else if (pose === 'cliente') {
      const glass = cloneBlenderProp('whiskey_glass');
      if (glass) {
        glass.position.set(-0.03, -0.25, 0.45);
        this.arms[1].add(glass);
      }
    }
    this.root.traverse((o) => {
      if (o.isMesh) o.castShadow = false;
    });
    this.update(0, 0);
  }

  // Reazione interna attivata da TableLife.react(evento)
  _triggerReaction(evento) {
    if (evento !== 'shot' && evento !== 'liar' && evento !== 'win') return;
    this._event = evento;
    this._eventDur = evento === 'win' ? 3.2 : evento === 'shot' ? 2.8 : 2.5;
    this._eventLeft = this._eventDur;
  }

  update(dt, time) {
    if (!this.ready || !this.root.visible) return;
    const t = time + this.phase;
    const ease = 1 - Math.exp(-3.4 * dt);
    const fastEase = 1 - Math.exp(-9 * dt);

    // Avanzamento reazione senza allocazioni
    if (this._eventLeft > 0) {
      this._eventLeft = Math.max(0, this._eventLeft - dt);
    } else if (this._eventBlend < 0.01) {
      this._event = null; // solo quando la posa è rientrata, o le braccia scattano
    }
    const evProgress = this._event ? 1 - this._eventLeft / this._eventDur : 0;
    const targetBlend = this._event
      ? (evProgress < 0.14 ? evProgress / 0.14 : evProgress > 0.78 ? (1 - evProgress) / 0.22 : 1)
      : 0;
    this._eventBlend += (targetBlend - this._eventBlend) * fastEase;
    const w = this._eventBlend;
    const ev = this._event;

    // Respiro e battito di ciglia naturali
    const breathFreq = ev === 'shot' ? 3.4 : ev === 'win' ? 2.4 : 1.35;
    this.body.scale.y = 1 + Math.sin(t * breathFreq) * (ev === 'shot' ? 0.008 : 0.005);

    if (time > this.nextLookAt) {
      const span = this.pose === 'pianista' ? 0.52 : 1.05;
      this.look = (Math.random() - 0.5) * span;
      this.lookTilt = (Math.random() - 0.5) * 0.11;
      this.nextLookAt = time + 2.2 + Math.random() * 4.2;
    }
    if (t > this.blinkAt + this.blinkDur) {
      this.blinkAt = t + (Math.random() < 0.2 ? 0.32 : 2.1 + Math.random() * 3.8);
      this.blinkDur = 0.11 + Math.random() * 0.06;
    }
    const startledWide = ev === 'shot' && evProgress < 0.35;
    const closed = !startledWide && t > this.blinkAt;
    const lidAngle = startledWide ? -0.82 : closed ? 0.76 : -0.62;
    for (let i = 0; i < this.lids.length; i++) this.lids[i].rotation.x = lidAngle;

    const left = this.arms[0];
    const right = this.arms[1];
    let bodyY = this._baseY;
    let bodyRx = 0;
    let bodyRy = 0;
    let bodyRz = 0;
    let headRx = 0;
    let headRy = this.look;
    let headRz = this.lookTilt;
    let lRx = 0;
    let lRy = 0;
    let lRz = 0;
    let rRx = 0;
    let rRy = 0;
    let rRz = 0;

    if (this.pose === 'pianista') {
      // Fraseggio swing vario: passaggi veloci, accordi tenuti e sguardi alla sala
      const phrase = 0.5 + 0.5 * Math.sin(t * 0.42);
      const tempo = 4.6 + phrase * 1.4;
      const beat = t * tempo;
      const run = Math.sin(t * 0.85) * 0.22;
      bodyRx = 0.11 + Math.sin(beat * 0.25) * 0.03;
      bodyRy = Math.sin(t * 0.48) * 0.08;
      bodyRz = Math.sin(beat * 0.25) * 0.045;
      headRx = 0.15 + Math.abs(Math.sin(beat * 0.5)) * (0.07 + phrase * 0.05);
      headRz = Math.sin(beat * 0.25) * 0.07;
      lRx = -0.04 - Math.max(0, Math.sin(beat)) * (0.06 + phrase * 0.05);
      lRy = 0.06 + run * 0.75;
      rRx = -0.04 - Math.max(0, Math.sin(beat * 1.5 + 1.1)) * (0.07 + phrase * 0.06);
      rRy = -0.06 + Math.sin(t * 0.72 + 1) * 0.22;

      if (w > 0.001) {
        if (ev === 'shot') {
          // Sobbalzo: mani via dai tasti, spalle abbassate e sguardo verso il tavolo
          const flinch = Math.exp(-evProgress * 3.5);
          bodyY -= 0.06 * w * (0.5 + flinch * 0.5);
          bodyRx += 0.14 * w;
          bodyRy += -0.52 * w;
          headRx += (-0.12 + flinch * 0.16) * w;
          headRy += (-0.75 - headRy) * w;
          lRx += (-0.28 - lRx) * w;
          rRx += (-0.28 - rRx) * w;
          lRz += 0.18 * w;
          rRz += -0.18 * w;
        } else if (ev === 'liar') {
          // Pausa tesa sui tasti, si sporge a osservare il tavolo
          bodyRy += -0.45 * w;
          bodyRx += 0.05 * w;
          headRy += (-0.68 - headRy) * w;
          headRx += (0.04 - headRx) * w;
          lRx += (-0.16 - lRx) * w;
          rRx += (-0.16 - rRx) * w;
        } else if (ev === 'win') {
          // Accordo festoso e dondolio deciso
          const cheer = Math.sin(t * 9.5);
          bodyRz += Math.sin(t * 4.5) * 0.08 * w;
          headRx += (0.08 + Math.abs(cheer) * 0.12 - headRx) * w;
          headRy += (-0.42 - headRy) * w;
          lRx += (-0.18 - Math.max(0, cheer) * 0.16 - lRx) * w;
          rRx += (-0.18 - Math.max(0, -cheer) * 0.16 - rRx) * w;
        }
      }
    } else if (this.pose === 'barman') {
      // Routine naturale: asciuga il bicchiere, lo controlla alla luce, poi guarda il tavolo
      const cycle = (t * 0.14) % 1;
      const polish = Math.max(0, Math.min(1, cycle / 0.04, (0.52 - cycle) / 0.04));
      const inspect = cycle >= 0.52 && cycle < 0.76 ? Math.sin(((cycle - 0.52) / 0.24) * Math.PI) : 0;
      bodyRx = 0.04 + Math.sin(t * 0.55) * 0.025;
      bodyRy = Math.sin(t * 0.35) * 0.07;
      bodyRz = Math.sin(t * 0.45) * 0.02;
      headRx = 0.08 - inspect * 0.16 + Math.sin(t * 0.6) * 0.04;
      headRz = inspect * 0.12 + this.lookTilt;
      lRx = -0.42 - inspect * 0.28;
      lRy = 0.48 - inspect * 0.16;
      rRx = -0.40 + polish * Math.sin(t * 4.6) * 0.065 + inspect * 0.14;
      rRy = -0.48 + polish * Math.cos(t * 4.6) * 0.075 + inspect * 0.12;

      if (w > 0.001) {
        if (ev === 'shot') {
          const jolt = Math.exp(-evProgress * 4.0);
          bodyY -= 0.045 * w * (0.4 + jolt * 0.6);
          bodyRx += (-0.12 * jolt + 0.06) * w;
          headRy += (0 - headRy) * w;
          headRx += (-0.06 - headRx) * w;
          headRz += Math.sin(evProgress * 18) * 0.08 * (1 - jolt) * w;
          lRx += (-0.24 - lRx) * w;
          rRx += (-0.24 - rRx) * w;
          lRy += (0.28 - lRy) * w;
          rRy += (-0.28 - rRy) * w;
        } else if (ev === 'liar') {
          // Si ferma e si sporge oltre il bancone verso il tavolo
          bodyRx += 0.14 * w;
          headRy += (0 - headRy) * w;
          headRx += (-0.02 - headRx) * w;
          lRx += (-0.34 - lRx) * w;
          rRx += (-0.26 - rRx) * w;
          rRy += (-0.24 - rRy) * w;
        } else if (ev === 'win') {
          // Alza il bicchiere in un brindisi e annuisce
          const toast = Math.sin(evProgress * Math.PI);
          headRx += (0.04 + Math.sin(t * 5.2) * 0.08 - headRx) * w;
          headRy += (0 - headRy) * w;
          lRx += (-0.98 - toast * 0.12 - lRx) * w;
          lRy += (0.22 - lRy) * w;
          rRx += (-0.52 + Math.sin(t * 7.5) * 0.12 - rRx) * w;
        }
      }
    } else {
      // Cliente: fa girare il bicchiere, beve un sorso lento e tamburella sul bancone
      const sipWave = Math.max(0, Math.sin(t * 0.38) - 0.82) / 0.18;
      const sip = sipWave * sipWave * (3 - 2 * sipWave);
      const swirl = (1 - sip) * Math.sin(t * 2.2) * 0.05;
      const tap = Math.max(0, Math.sin(t * 0.25)) * Math.sin(t * 6.5) * 0.025;
      bodyRx = 0.07 + Math.sin(t * 0.5) * 0.02 - sip * 0.04;
      bodyRy = Math.sin(t * 0.31) * 0.06;
      bodyRz = Math.sin(t * 0.44) * 0.02;
      headRx = 0.03 - sip * 0.18 + Math.sin(t * 0.7) * 0.03;
      lRx = -0.02 - tap;
      lRy = 0.32 + Math.sin(t * 0.5) * 0.04;
      rRx = -0.06 - sip * 0.74 + swirl * 0.4;
      rRy = -0.18 - sip * 0.4 + swirl;
      rRz = swirl * 0.6;

      if (w > 0.001) {
        if (ev === 'shot') {
          // Scatto all'indietro sullo sgabello e sguardo spaventato al tavolo
          const jolt = Math.exp(-evProgress * 3.8);
          bodyY -= 0.04 * w * jolt;
          bodyRx += (-0.16 * jolt - 0.04) * w;
          bodyRy += 0.36 * w;
          headRy += (0.55 - headRy) * w;
          headRx += (-0.08 - headRx) * w;
          lRx += (-0.25 - lRx) * w;
          rRx += (-0.36 - rRx) * w;
          rRy += (-0.42 - rRy) * w;
        } else if (ev === 'liar') {
          // Si gira verso il tavolo sporgendosi con curiosità
          bodyRy += 0.42 * w;
          bodyRx += 0.11 * w;
          headRy += (0.58 - headRy) * w;
          headRx += (-0.04 - headRx) * w;
          rRx += (-0.16 - rRx) * w;
        } else if (ev === 'win') {
          // Brindisi alto con il bicchiere e applauso con la sinistra
          const bob = Math.sin(t * 6.4);
          bodyRy += 0.32 * w;
          bodyRz += bob * 0.05 * w;
          headRy += (0.48 - headRy) * w;
          headRx += (-0.06 + bob * 0.06 - headRx) * w;
          rRx += (-1.02 - bob * 0.08 - rRx) * w;
          rRy += (-0.25 - rRy) * w;
          lRx += (-0.45 + Math.abs(bob) * 0.14 - lRx) * w;
        }
      }
    }

    this.body.position.y += (bodyY - this.body.position.y) * fastEase;
    this.body.rotation.x += (bodyRx - this.body.rotation.x) * fastEase;
    this.body.rotation.y += (bodyRy - this.body.rotation.y) * fastEase;
    this.body.rotation.z += (bodyRz - this.body.rotation.z) * fastEase;
    this.head.rotation.x += (headRx - this.head.rotation.x) * fastEase;
    this.head.rotation.y += (headRy - this.head.rotation.y) * ease;
    this.head.rotation.z += (headRz - this.head.rotation.z) * ease;
    left.rotation.set(lRx, lRy, lRz);
    right.rotation.set(rRx, rRy, rRz);
  }
}
