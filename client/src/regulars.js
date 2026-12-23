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
    this.look = 0;
    this.nextLookAt = 0;
    if (!glb) return;

    this.body = new THREE.Group();
    this.body.position.y = pose === 'barman' ? 0.82 : 0.5;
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

  update(dt, time) {
    if (!this.ready || !this.root.visible) return;
    const t = time + this.phase;
    this.body.scale.y = 1 + Math.sin(t * 1.5) * 0.004;
    if (time > this.nextLookAt) {
      this.look = (Math.random() - 0.5) * (this.pose === 'pianista' ? 0.5 : 1.1);
      this.nextLookAt = time + 2 + Math.random() * 4;
    }
    const ease = 1 - Math.exp(-3 * dt);
    this.head.rotation.y += (this.look - this.head.rotation.y) * ease;
    if (t > this.blinkAt + 0.16) this.blinkAt = t + 2 + Math.random() * 4;
    const closed = t > this.blinkAt;
    for (const lid of this.lids) lid.rotation.x = closed ? 0.75 : -0.62;

    const [left, right] = this.arms;
    if (this.pose === 'pianista') {
      // Le mani saltano sui tasti a tempo di swing.
      const beat = t * 5.2;
      this.head.rotation.x = 0.16 + Math.abs(Math.sin(beat * 0.5)) * 0.1;
      this.body.rotation.x = 0.1 + Math.sin(beat * 0.25) * 0.02;
      this.body.rotation.z = Math.sin(beat * 0.25) * 0.035;
      left.rotation.set(-0.02 - Math.max(0, Math.sin(beat)) * 0.09, 0.05 + Math.sin(t * 0.9) * 0.16, 0);
      right.rotation.set(-0.02 - Math.max(0, Math.sin(beat * 1.5 + 1)) * 0.09, -0.05 + Math.sin(t * 0.7 + 1) * 0.18, 0);
    } else if (this.pose === 'barman') {
      this.head.rotation.x = 0.1 + Math.sin(t * 0.6) * 0.05;
      left.rotation.set(-0.42, 0.5, 0);
      right.rotation.set(-0.42 + Math.sin(t * 4.2) * 0.05, -0.5 + Math.cos(t * 4.2) * 0.06, 0);
    } else {
      // Ogni tanto beve un sorso.
      const sip = Math.max(0, Math.sin(t * 0.42) - 0.86) / 0.14;
      this.head.rotation.x = -sip * 0.14;
      this.body.rotation.x = 0.07;
      left.rotation.set(0.0, 0.32, 0);
      right.rotation.set(-0.04 - sip * 0.72, -0.18 - sip * 0.42, 0);
    }
  }
}
