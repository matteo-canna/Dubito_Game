import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cloneBlenderProp } from './characterBuilder.js';
import { removeMeshTree } from './meshResources.js';

/** Lunghezza del modulo di bordo scolpito in blender/tavolo.py. */
const MODULE = 0.654;
const FELT_RADIUS = 1.14;

/** Piega un modulo dritto (x lungo il bordo, z verso l'esterno) attorno a un cerchio. */
export function bendRail(geometry, radius, count, from = 0, to = count) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const pieces = [];
  for (let k = from; k < to; k++) {
    const g = geometry.clone();
    for (let i = 0; i < pos.count; i++) {
      const a = ((pos.getX(i) / MODULE + k) / count) * Math.PI * 2;
      const r = radius + pos.getZ(i);
      const [s, c] = [Math.sin(a), Math.cos(a)];
      g.attributes.position.setXYZ(i, r * s, pos.getY(i), r * c);
      const [nx, nz] = [nor.getX(i), nor.getZ(i)];
      g.attributes.normal.setXYZ(i, nx * c + nz * s, nor.getY(i), nz * c - nx * s);
    }
    pieces.push(g);
  }
  const merged = mergeGeometries(pieces, false);
  for (const g of pieces) g.dispose();
  return merged;
}

/**
 * Il bordo del tavolo e il suo piede. I moduli tengono la loro grandezza: un tavolo più largo ne ha
 * di più, così la pelle, le borchie e gli intagli non si stirano. Vuoto finché i modelli non arrivano.
 */
export function buildTable(scale = 1) {
  const root = new THREE.Group();
  const radius = FELT_RADIUS * scale;
  const rail = cloneBlenderProp('table_rail');
  if (rail) {
    const count = Math.round((2 * Math.PI * (radius + 0.08)) / MODULE);
    const meshes = [];
    rail.updateMatrixWorld(true);
    rail.traverse((node) => { if (node.isMesh) meshes.push(node); });
    for (const mesh of meshes) {
      // sei archi: quelli alle spalle di chi gioca non vengono disegnati
      for (let arc = 0; arc < 6; arc++) {
        const bent = new THREE.Mesh(bendRail(mesh.geometry, radius, count, Math.round(arc * count / 6), Math.round((arc + 1) * count / 6)), mesh.material);
        bent.receiveShadow = true;
        root.add(bent);
      }
    }
    removeMeshTree(rail);
  }
  const base = cloneBlenderProp('table_base');
  if (base) {
    base.scale.set(scale, 1, scale);
    base.traverse((node) => { if (node.isMesh) node.receiveShadow = true; });
    root.add(base);
  }
  const under = new THREE.Mesh(
    new THREE.CylinderGeometry(radius + 0.125, radius + 0.1, 0.05, 48),
    new THREE.MeshStandardMaterial({ color: 0x1d0f0a, roughness: 0.8 })
  );
  under.position.y = 0.632;
  root.add(under);
  return root;
}
