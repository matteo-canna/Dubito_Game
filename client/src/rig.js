import * as THREE from 'three';
import { share } from './meshResources.js';

/**
 * Lo scheletro dei personaggi. I modelli di Blender sono sculture intere: qui, una volta sola per
 * modello, ogni vertice viene assegnato alle ossa più vicine. Le ossa a riposo non hanno rotazione,
 * quindi gli angoli delle animazioni sono sempre relativi alla scultura.
 */

const clamp01 = (x) => Math.max(0, Math.min(1, x));
export function smooth(a, b, x) {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

const skinned = new WeakMap(); // geometria -> geometria con i pesi

/** weigh(x, y, z, isola) -> [[osso, peso], ...] */
function skinGeometry(geometry, weigh, tuck) {
  if (skinned.has(geometry)) return skinned.get(geometry);
  const pos = geometry.attributes.position;
  const islands = findIslands(geometry);
  const index = new Uint16Array(pos.count * 4);
  const weight = new Float32Array(pos.count * 4);
  for (let i = 0; i < pos.count; i++) {
    const list = weigh(pos.getX(i), pos.getY(i), pos.getZ(i), islands[i])
      .filter((w) => w[1] > 0.004)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const total = list.reduce((sum, w) => sum + w[1], 0) || 1;
    list.forEach(([bone, w], k) => {
      index[i * 4 + k] = bone;
      weight[i * 4 + k] = w / total;
    });
  }
  const out = new THREE.BufferGeometry();
  const inner = tuck?.(pos, islands);
  for (const name of Object.keys(geometry.attributes)) out.setAttribute(name, geometry.attributes[name]);
  if (inner) out.setAttribute('position', inner);
  out.setIndex(geometry.index);
  out.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  out.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.1, 0.1), 1.2);
  skinned.set(geometry, share(out));
  return out;
}

/** Orecchie, cappello, coda: pezzi scolpiti a parte, riconoscibili perché non toccano il resto. */
const islandCache = new WeakMap();
function findIslands(geometry) {
  if (!islandCache.has(geometry)) islandCache.set(geometry, searchIslands(geometry));
  return islandCache.get(geometry);
}

function searchIslands(geometry) {
  const pos = geometry.attributes.position;
  const parent = Int32Array.from({ length: pos.count }, (_, i) => i);
  const root = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
    if (seen.has(key)) parent[root(i)] = root(seen.get(key));
    else seen.set(key, i);
  }
  const ix = geometry.index?.array || [];
  for (let i = 0; i < ix.length; i += 3) {
    parent[root(ix[i])] = root(ix[i + 1]);
    parent[root(ix[i + 1])] = root(ix[i + 2]);
  }
  const boxes = new Map();
  return Array.from(parent, (_, i) => {
    const r = root(i);
    if (!boxes.has(r)) boxes.set(r, { box: new THREE.Box3(), count: 0 });
    const island = boxes.get(r);
    island.count += 1;
    island.box.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
    return island;
  });
}

/** Sostituisce le mesh dentro `slot` con la versione animabile. joints: [{ bone, rest }] nello spazio di slot. */
function bindMeshes(slot, joints, weigh, tuck = null) {
  const inverses = joints.map(({ rest }) => new THREE.Matrix4().makeTranslation(-rest[0], -rest[1], -rest[2]));
  const skeleton = new THREE.Skeleton(joints.map((j) => j.bone), inverses);
  const meshes = [];
  slot.traverse((node) => { if (node.isMesh) meshes.push(node); });
  for (const mesh of meshes) {
    const twin = new THREE.SkinnedMesh(skinGeometry(mesh.geometry, weigh, tuck), mesh.material);
    twin.name = mesh.name;
    twin.castShadow = mesh.castShadow;
    twin.receiveShadow = mesh.receiveShadow;
    twin.bind(skeleton, new THREE.Matrix4());
    twin.boundingSphere = twin.geometry.boundingSphere;
    mesh.parent.add(twin);
    mesh.removeFromParent();
  }
  return skeleton;
}

function chain(parent, points) {
  const joints = [];
  let origin = [0, 0, 0];
  for (const rest of points) {
    const bone = new THREE.Bone();
    bone.position.set(rest[0] - origin[0], rest[1] - origin[1], rest[2] - origin[2]);
    parent.add(bone);
    joints.push({ bone, rest });
    parent = bone;
    origin = rest;
  }
  return joints;
}

// ── braccio ─────────────────────────────────────────────────────────────────

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const M = new THREE.Matrix4();

function frame(out, dir, normal) {
  X.copy(normal);
  Z.copy(dir);
  Y.crossVectors(Z, X);
  return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}

/**
 * Orientamento di una mano: dove puntano le dita e dove guarda il palmo.
 * A riposo le dita puntano avanti (+z) e il palmo guarda il tavolo (-y).
 */
export function aim(fingers, palm) {
  const z = new THREE.Vector3(...fingers).normalize();
  const y = new THREE.Vector3(...palm).negate();
  y.addScaledVector(z, -y.dot(z)).normalize();
  const x = new THREE.Vector3().crossVectors(y, z);
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

// Le dita: x sul palmo (indice, medio, anulare, mignolo); misure di blender/cast.py
const FINGERS = [-0.0285, -0.0095, 0.0095, 0.0275];
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpN = new THREE.Vector3();
const tmpQ1 = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const tmpQ3 = new THREE.Quaternion();
const tmpU = new THREE.Vector3();
const tmpF = new THREE.Vector3();

export class Arm {
  /** pivot: gruppo sulla spalla che contiene la mesh; side: -1 o 1; handScale: grossezza della mano. */
  constructor(pivot, side, handScale = 1.1) {
    this.pivot = pivot;
    this.side = side;
    const s = side;
    const cx = -s * 0.024;
    const elbow = [s * 0.032, -0.216, 0.100];
    const wrist = [-s * 0.019, -0.226, 0.352];
    const mid = elbow.map((v, i) => v + (wrist[i] - v) * 0.5);
    const main = chain(pivot, [[0, 0, 0], elbow, mid, wrist]);
    [this.shoulder, this.elbow, this.twist, this.wrist] = main.map((j) => j.bone);
    const digits = FINGERS.map((o) => {
      const x = cx + s * o * handScale;
      return chain(this.wrist, [[x, -0.224, 0.430], [x, -0.225, 0.461]].map((p) => p.map((v, i) => v - wrist[i])));
    });
    digits.push(chain(this.wrist, [[cx - s * 0.036 * handScale, -0.229, 0.392], [cx - s * 0.056 * handScale, -0.226, 0.420]].map((p) => p.map((v, i) => v - wrist[i]))));
    this.digits = digits.map((d) => d.map((j) => j.bone));
    const joints = [...main, ...digits.flat().map((j) => ({ bone: j.bone, rest: j.rest.map((v, i) => v + wrist[i]) }))];

    this.restElbow = new THREE.Vector3(...elbow);
    this.restFore = new THREE.Vector3(...wrist).sub(this.restElbow);
    this.upperLength = this.restElbow.length();
    this.foreLength = this.restFore.length();
    this.palm = new THREE.Vector3(cx - wrist[0], -0.022 * handScale, 0.058); // centro del palmo, dal polso
    const n0 = new THREE.Vector3().crossVectors(this.restElbow, this.restFore).normalize();
    this.restShoulderInv = frame(new THREE.Quaternion(), this.restElbow.clone().normalize(), n0).invert();
    this.restForeInv = frame(new THREE.Quaternion(), this.restFore.clone().normalize(), n0).invert();
    this.foreAxis = this.restFore.clone().normalize();

    const u = this.restElbow.clone().normalize();
    const bend = u.clone().add(this.foreAxis).normalize();
    const weigh = (x, y, z) => {
      const along = (x - elbow[0]) * bend.x + (y - elbow[1]) * bend.y + (z - elbow[2]) * bend.z;
      const fore = smooth(-0.05, 0.05, along);
      const t = ((x - elbow[0]) * this.foreAxis.x + (y - elbow[1]) * this.foreAxis.y + (z - elbow[2]) * this.foreAxis.z) / this.foreLength;
      const turn = fore * smooth(0.3, 0.85, t);
      const hand = smooth(0.328, 0.368, z) * fore;
      const out = [[0, 1 - fore], [1, fore - turn], [2, turn * (1 - hand)]];
      let left = turn * hand;
      // pollice: tutto ciò che sporge dal lato interno del palmo
      const inward = (-s * (x - cx)) / handScale;
      const thumb = smooth(0.040, 0.049, inward) * smooth(0.372, 0.392, z);
      if (thumb > 0) {
        const tip = smooth(0.413, 0.427, z);
        out.push([12, left * thumb * (1 - tip)], [13, left * thumb * tip]);
        left *= 1 - thumb;
      }
      const curl = smooth(0.424, 0.440, z);
      if (curl > 0) {
        const far = FINGERS.map((o) => ((x - cx - s * o * handScale) / (0.0062 * handScale)) ** 2);
        const least = Math.min(...far); // chi è lontano da tutte le dita segue comunque la più vicina
        const near = far.map((d) => Math.exp(least - d));
        const sum = near.reduce((a, b) => a + b, 0);
        const tip = smooth(0.453, 0.469, z);
        near.forEach((w, i) => {
          out.push([4 + i * 2, (left * curl * (1 - tip) * w) / sum], [5 + i * 2, (left * curl * tip * w) / sum]);
        });
      }
      out.push([3, left * (1 - curl)]);
      return out;
    };
    this.skeleton = bindMeshes(pivot, joints, weigh, this.tuckUnderSleeve(elbow, wrist));
  }

  /** La pelle coperta dalla manica si assottiglia: piegando il gomito non deve bucare la stoffa. */
  tuckUnderSleeve(elbow, wrist) {
    // posizione lungo il braccio: 0 spalla, 1 gomito, 2 polso; più il punto dell'asse
    const along = (x, y, z) => {
      let best = null;
      for (const [k, a, b] of [[0, [0, 0, 0], elbow], [1, elbow, wrist]]) {
        const d = b.map((v, i) => v - a[i]);
        const t = clamp01(((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2));
        const c = a.map((v, i) => v + d[i] * t);
        const dist = Math.hypot(x - c[0], y - c[1], z - c[2]);
        if (!best || dist < best.dist) best = { dist, u: k + t, c };
      }
      return best;
    };
    let end = -1;
    this.pivot.traverse((node) => {
      if (!node.isMesh || skinned.has(node.geometry)) return;
      const pos = node.geometry.attributes.position;
      findIslands(node.geometry).forEach((island, i) => {
        if (island.count < 600 || island.box.max.z > 0.35) return;
        end = Math.max(end, along(pos.getX(i), pos.getY(i), pos.getZ(i)).u);
      });
    });
    return (pos, islands) => {
      if (end < 0) return null;
      const out = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
        if (islands[i].box.max.z > 0.45 && islands[i].count > 900) {
          const { u, c } = along(...p);
          const k = 0.34 * (1 - smooth(end - 0.3, end - 0.1, u));
          p.forEach((v, n) => { p[n] = v + (c[n] - v) * k; });
        }
        out.set(p, i * 3);
      }
      return new THREE.BufferAttribute(out, 3);
    };
  }

  /** Porta il centro del palmo in `target` con orientamento `rotation` (spazio del genitore di pivot). */
  reach(target, rotation, pole) {
    tmpA.copy(this.palm).applyQuaternion(rotation);
    tmpB.copy(target).sub(tmpA).sub(this.pivot.position);
    const d = THREE.MathUtils.clamp(tmpB.length(), Math.abs(this.upperLength - this.foreLength) + 0.04, (this.upperLength + this.foreLength) * 0.998);
    tmpB.normalize();
    // il gomito sta nel piano di spalla, polso e direzione preferita
    tmpA.copy(pole).addScaledVector(tmpB, -pole.dot(tmpB));
    if (tmpA.lengthSq() < 1e-6) tmpA.set(this.side, -1, 0).addScaledVector(tmpB, -(this.side * tmpB.x - tmpB.y));
    tmpA.normalize();
    const cos = THREE.MathUtils.clamp((this.upperLength ** 2 + d * d - this.foreLength ** 2) / (2 * this.upperLength * d), -1, 1);
    const sin = Math.sqrt(1 - cos * cos);
    tmpU.copy(tmpB).multiplyScalar(cos).addScaledVector(tmpA, sin);
    tmpF.copy(tmpB).multiplyScalar(d).addScaledVector(tmpU, -this.upperLength).normalize();
    tmpN.crossVectors(tmpA, tmpB).normalize();
    const upper = frame(tmpQ1, tmpU, tmpN).multiply(this.restShoulderInv);
    this.shoulder.quaternion.copy(upper);
    const fore = frame(tmpQ2, tmpF, tmpN).multiply(this.restForeInv);
    this.elbow.quaternion.copy(upper).invert().multiply(fore);
    // la torsione del polso si distribuisce lungo l'avambraccio
    tmpQ3.copy(fore).invert().multiply(rotation);
    const along = tmpQ3.x * this.foreAxis.x + tmpQ3.y * this.foreAxis.y + tmpQ3.z * this.foreAxis.z;
    let angle = 2 * Math.atan2(along, tmpQ3.w);
    if (angle > Math.PI) angle -= Math.PI * 2;
    if (angle < -Math.PI) angle += Math.PI * 2;
    this.twist.quaternion.setFromAxisAngle(this.foreAxis, angle * 0.62);
    this.wrist.quaternion.copy(this.twist.quaternion).invert().multiply(tmpQ3);
  }

  /** Dita da 0 (distese) a 1 (pugno): indice, medio, anulare, mignolo, pollice; `spread` le apre. */
  setFingers([a, b, c, d, thumb], spread = 0) {
    [a, b, c, d].forEach((curl, i) => {
      const [base, tip] = this.digits[i];
      base.rotation.set(curl * 1.45, (i - 1.5) * spread * -0.16 * -this.side, 0);
      tip.rotation.x = curl * 1.5;
    });
    const [base, tip] = this.digits[4];
    base.rotation.set(thumb * 0.75, this.side * (thumb * 0.95 - spread * 0.3), this.side * thumb * 0.45);
    tip.rotation.set(thumb * 0.35, this.side * thumb * 0.6, 0);
  }
}

// ── busto ───────────────────────────────────────────────────────────────────

const TAILS = {
  foxy: [[0.02, 0.02, -0.1], [0.14, 0.03, -0.17], [0.25, 0.11, -0.17], [0.31, 0.24, -0.13], [0.32, 0.37, -0.1]],
  velvet: [[-0.02, 0.02, -0.1], [-0.13, 0.02, -0.17], [-0.24, 0.1, -0.18], [-0.29, 0.24, -0.14], [-0.25, 0.37, -0.12]],
  nilo: [[0.02, 0.02, -0.1], [0.14, 0.02, -0.17], [0.25, 0.08, -0.18], [0.33, 0.2, -0.15], [0.37, 0.33, -0.11]]
};
const CHEST_Y = 0.36;

/** Bacino, schiena, petto, costole (respiro), collo e, per chi ce l'ha, la coda. */
export function rigTorso(slot, id, neckY) {
  const [base, spine, chest] = chain(slot, [[0, 0, 0], [0, 0.16, 0], [0, CHEST_Y, 0]]);
  const [ribs] = chain(chest.bone, [[0, 0.06, 0.02]]);
  const [neck] = chain(chest.bone, [[0, neckY - CHEST_Y, 0.01]]);
  const joints = [base, spine, chest, { bone: ribs.bone, rest: [0, CHEST_Y + 0.06, 0.02] }, { bone: neck.bone, rest: [0, neckY, 0.01] }];
  const path = TAILS[id];
  const tail = path ? chain(base.bone, path) : [];
  joints.push(...tail);
  const side = path ? Math.sign(path[2][0]) : 0;
  const isTail = (island) => side && (side > 0 ? island.box.max.x > 0.35 : island.box.min.x < -0.33) && island.count < 2000;
  const skeleton = bindMeshes(slot, joints, (x, y, z, island) => {
    if (isTail(island)) return alongPath(path, x, y, z).map(([i, w]) => [5 + i, w]);
    const a = smooth(0.05, 0.27, y);
    const b = smooth(0.26, 0.46, y);
    const n = smooth(neckY - 0.045, neckY + 0.06, y);
    const breath = smooth(0.24, 0.4, y) * (1 - smooth(0.46, 0.56, y)) * smooth(-0.05, 0.07, z) * (1 - n);
    const up = a * b * (1 - n);
    return [[0, 1 - a], [1, a * (1 - b)], [2, up * (1 - breath)], [3, up * breath], [4, a * b * n]];
  });
  return { skeleton, base: base.bone, spine: spine.bone, chest: chest.bone, ribs: ribs.bone, neck: neck.bone, tail: tail.map((j) => j.bone), tailSide: side };
}

function alongPath(path, x, y, z) {
  let best = [0, 0];
  let near = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const [ax, ay, az] = path[i];
    const dx = path[i + 1][0] - ax;
    const dy = path[i + 1][1] - ay;
    const dz = path[i + 1][2] - az;
    const t = clamp01(((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / (dx * dx + dy * dy + dz * dz));
    const d = Math.hypot(x - ax - dx * t, y - ay - dy * t, z - az - dz * t);
    if (d < near) {
      near = d;
      best = [i, t];
    }
  }
  return [[best[0], 1 - best[1]], [best[0] + 1, best[1]]];
}

// ── testa ───────────────────────────────────────────────────────────────────

// ear: attacco e punta dell'orecchio destro; hat: altezza da cui comincia il cappello
const HEADS = {
  scubby: { ear: [[0.1, 0.118, -0.01], [0.15, 0, 0.02]], hat: 0.075 },
  foxy: { ear: [[0.06, 0.09, -0.02], [0.105, 0.24, -0.025]], hat: 0.095 },
  bristle: { ear: [[0.075, 0.112, -0.02], [0.165, 0.055, 0.05]], hat: 0.115 },
  toar: { ear: [[0.105, 0.07, -0.03], [0.215, 0.025, -0.022]], ring: [0, -0.045, 0.24] },
  corvo: { hat: 0.066 },
  velvet: { ear: [[0.062, 0.08, -0.02], [0.105, 0.18, -0.03]], plume: [[0.06, 0.095, 0.05], [0.12, 0.26, -0.03]] },
  nilo: { hat: 0.055 },
  presto: { ear: [[0.05, 0.08, -0.05], [0.112, 0.32, -0.07]], hat: 0.1 }
};

/** Orecchie, cappello, piuma, anello al naso, sopracciglia e guance. */
export function rigHead(slot, id, eye) {
  const def = HEADS[id] || {};
  const list = [];
  const add = (parent, rest, origin = [0, 0, 0]) => {
    const [joint] = chain(parent, [rest.map((v, i) => v - origin[i])]);
    list.push({ bone: joint.bone, rest });
    return joint.bone;
  };
  const skull = add(slot, [0, 0, 0]);
  const hat = add(skull, [0, (def.hat || 0.1) + 0.02, -0.01]);
  const brows = [-1, 1].map((s) => add(skull, [s * eye.x, eye.y + 0.036, eye.z + 0.012]));
  const cheeks = [-1, 1].map((s) => add(skull, [s * eye.x * 1.12, eye.y - 0.044, eye.z + 0.008]));
  const ears = def.ear ? [-1, 1].map((s) => {
    const [a, b] = def.ear.map((p) => [p[0] * s, p[1], p[2]]);
    const m = a.map((v, i) => v + (b[i] - v) * 0.48);
    const base = add(skull, a);
    return { side: s, base, tip: add(base, m, a) };
  }) : [];
  const plume = def.plume ? add(skull, def.plume[0]) : null;
  const ring = def.ring ? add(skull, def.ring) : null;

  const earAxis = def.ear && def.ear[1].map((v, i) => v - def.ear[0][i]);
  const earLength2 = earAxis && earAxis.reduce((sum, v) => sum + v * v, 0);
  const inBox = (box, x0, x1, y0, y1) => box.min.x > x0 && box.max.x < x1 && box.min.y > y0 && box.max.y < y1;
  const kind = (island) => {
    if (island.kind) return island.kind;
    const { box, count } = island;
    const size = box.getSize(new THREE.Vector3());
    island.kind = 'skull';
    if (def.ear && count > 100 && count < 420) {
      for (const s of [-1, 1]) {
        const lo = Math.min(def.ear[0][0], def.ear[1][0]) - 0.055;
        const hi = Math.max(def.ear[0][0], def.ear[1][0]) + 0.045;
        const y0 = Math.min(def.ear[0][1], def.ear[1][1]) - 0.045;
        const y1 = Math.max(def.ear[0][1], def.ear[1][1]) + 0.03;
        const fits = s > 0 ? inBox(box, lo, hi, y0, y1) : inBox(box, -hi, -lo, y0, y1);
        if (fits && size.y > 0.02 && !(def.hat && box.min.y > def.hat)) island.kind = s > 0 ? 'earR' : 'earL';
      }
    }
    if (island.kind === 'skull') {
      if (def.hat && box.min.y > def.hat) island.kind = 'hat';
      else if (def.plume && size.y > 0.15 && box.min.x > 0.03 && count < 600) island.kind = 'plume';
      else if (def.ring && box.min.z > 0.232) island.kind = 'ring';
    }
    return island.kind;
  };
  const at = (bone) => list.findIndex((j) => j.bone === bone);
  const [iHat, iPlume, iRing] = [hat, plume, ring].map(at);
  const iBrow = brows.map(at);
  const iCheek = cheeks.map(at);
  const skeleton = bindMeshes(slot, list, (x, y, z, island) => {
    switch (kind(island)) {
      case 'hat': return [[iHat, 1]];
      case 'ring': return [[iRing, 1]];
      case 'plume': return [[iPlume, 1]];
      case 'earL':
      case 'earR': {
        const k = island.kind === 'earL' ? 0 : 1;
        const px = Math.abs(x) - def.ear[0][0];
        const t = (px * earAxis[0] + (y - def.ear[0][1]) * earAxis[1] + (z - def.ear[0][2]) * earAxis[2]) / earLength2;
        const base = smooth(-0.1, 0.25, t);
        const tip = smooth(0.35, 0.7, t);
        return [[0, 1 - base], [at(ears[k].base), base * (1 - tip)], [at(ears[k].tip), tip]];
      }
      default: {
        const out = [];
        let left = 1;
        [-1, 1].forEach((s, k) => {
          const d = Math.hypot((x - s * eye.x) * 0.8, y - eye.y - 0.036, z - eye.z - 0.012);
          const brow = Math.exp(-((d / 0.027) ** 2)) * smooth(eye.y + 0.004, eye.y + 0.024, y);
          const e = Math.hypot(x - s * eye.x * 1.12, y - eye.y + 0.044, z - eye.z - 0.008);
          const cheek = Math.exp(-((e / 0.027) ** 2)) * (1 - smooth(eye.y - 0.026, eye.y - 0.006, y));
          out.push([iBrow[k], brow], [iCheek[k], cheek]);
          left -= brow + cheek;
        });
        out.push([0, Math.max(0, left)]);
        return out;
      }
    }
  });
  return { skeleton, skull, hat: def.hat ? hat : null, brows, cheeks, ears, plume, ring };
}
