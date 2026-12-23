import * as THREE from 'three';
import { cloneBlenderProp } from './characterBuilder.js';
import { createDrapeGeometry } from './decoTextures.js';
import { Regular } from './regulars.js';

export function createVelvet(color) {
  // Lo "sheen" del velluto costerebbe un materiale piu' pesante: basta un'emissione appena percettibile.
  return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0, emissive: color, emissiveIntensity: 0.06, side: THREE.DoubleSide });
}

// Palco jazz addossato alla parete sinistra: pedana, sipario, pianista, contrabbasso e microfono.
export function buildStage(glowTexture) {
  const root = new THREE.Group();
  root.position.set(-5.35, 0, 0);
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2412, roughness: 0.62, metalness: 0.05 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9964a, roughness: 0.24, metalness: 0.92, envMapIntensity: 1.8 });
  const velvet = createVelvet(0x6d1420);

  const add = (geometry, material, x, y, z) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    root.add(mesh);
    return mesh;
  };
  add(new THREE.BoxGeometry(1.9, 0.16, 3.9), wood, 0, 0.08, 0).receiveShadow = true;
  add(new THREE.BoxGeometry(1.94, 0.018, 3.94), brass, 0, 0.150, 0);
  add(new THREE.BoxGeometry(1.88, 0.02, 3.88), wood, 0, 0.158, 0);

  const curtain = add(createDrapeGeometry(3.9, 3.6, 17, 0.075), velvet, -0.74, 1.95, 0);
  curtain.rotation.y = Math.PI / 2;
  const valance = add(createDrapeGeometry(3.95, 0.52, 21, 0.05), velvet, -0.60, 3.62, 0);
  valance.rotation.y = Math.PI / 2;
  add(new THREE.BoxGeometry(0.05, 0.035, 3.98), brass, -0.56, 3.90, 0);
  add(new THREE.BoxGeometry(0.03, 0.028, 3.9), brass, -0.53, 3.36, 0);

  // Luci della ribalta.
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.026, 8, 6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.6, 0.75) }),
    13
  );
  const m = new THREE.Matrix4();
  for (let i = 0; i < 13; i++) bulbs.setMatrixAt(i, m.makeTranslation(0.95, 0.19, -1.8 + i * 0.3));
  root.add(bulbs);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xffa552, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
  glow.position.set(0.5, 1.2, -0.3);
  glow.scale.set(4.2, 3, 1);
  root.add(glow);

  const place = (name, x, z, ry, rz = 0) => {
    const prop = cloneBlenderProp(name);
    if (!prop) return;
    prop.position.set(x, 0.17, z);
    prop.rotation.set(0, ry, rz);
    root.add(prop);
  };
  place('pianoforte', -0.05, -1.45, 0);
  place('contrabbasso', -0.30, 1.2, Math.PI / 2 - 0.3, 0.12);
  place('microfono', 0.5, 0.75, Math.PI / 2);

  const pianist = new Regular('ariete', 'pianista');
  pianist.root.position.set(-0.05, 0.17, -0.62);
  pianist.root.rotation.y = Math.PI;
  root.add(pianist.root);
  const stool = add(new THREE.CylinderGeometry(0.19, 0.17, 0.09, 18), velvet, -0.05, 0.57, -0.60);
  add(new THREE.CylinderGeometry(0.035, 0.12, 0.36, 10), brass, stool.position.x, 0.35, stool.position.z);

  return { root, regulars: [pianist], glow, curtain };
}

export function buildBarRegulars() {
  const barman = new Regular('gufo', 'barman');
  barman.root.position.set(1.05, 0, -5.62);
  const client = new Regular('coccodrillo', 'cliente');
  client.root.position.set(-1.35, 0.27, -4.12);
  client.root.rotation.y = Math.PI - 0.95;
  return [barman, client];
}
