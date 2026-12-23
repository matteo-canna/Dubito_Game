import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { getCardBackTexture } from './decoTextures.js';
import { share } from './meshResources.js';

/**
 * Le piccole cose che ognuno ha davanti: sottobicchiere, bicchiere, proiettili, veleno, carte in mano.
 * Fino a dodici persone per tavolo: ogni oggetto è una mesh sola, i materiali diversi sono caselle
 * di un unico piccolo atlante (colore, ruvidità e metallo, luce propria).
 */
const CELLS = ['brass', 'wood', 'dark', 'cork', 'poison', 'amber', 'ice', 'rim'];
//               colore     ruvido metallo luce
const SWATCH = {
  brass: ['#c79a45', 0.24, 0.95, '#000000'],
  wood: ['#4a2513', 0.4, 0.05, '#000000'],
  dark: ['#24130b', 0.7, 0.05, '#000000'],
  cork: ['#8a5c34', 0.9, 0, '#000000'],
  poison: ['#1f9a35', 0.2, 0, '#12862a'],
  amber: ['#8f420f', 0.12, 0, '#260c00'],
  ice: ['#e8d8c0', 0.1, 0, '#241a12'],
  rim: ['#070505', 0.9, 0, '#000000']
};
const SIZE = 128;

let atlas = null;
let glassMaterial = null;

function drawLabel(ctx) {
  ctx.fillStyle = '#d8c493';
  ctx.fillRect(0, 0, 128, 96);
  ctx.strokeStyle = '#2a1a10';
  ctx.lineWidth = 3;
  ctx.strokeRect(5, 5, 118, 86);
  ctx.lineWidth = 6;
  for (const dir of [1, -1]) {
    ctx.beginPath();
    ctx.moveTo(64 - 30 * dir, 52);
    ctx.lineTo(64 + 30 * dir, 80);
    ctx.stroke();
  }
  ctx.fillStyle = '#2a1a10';
  ctx.beginPath();
  ctx.ellipse(64, 38, 21, 20, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(53, 50, 22, 16);
  ctx.fillStyle = '#d8c493';
  for (const x of [55, 73]) {
    ctx.beginPath();
    ctx.arc(x, 39, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const x of [58, 63.5, 69]) ctx.fillRect(x, 57, 2, 9);
  ctx.fillRect(62.5, 46, 3, 5);
}

function atlasMaterial() {
  if (atlas) return atlas;
  const layer = (label, cell, srgb) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = SIZE;
    const ctx = canvas.getContext('2d');
    label(ctx);
    CELLS.forEach((name, i) => {
      ctx.fillStyle = cell(SWATCH[name]);
      ctx.fillRect(i * 16, 96, 16, 32);
    });
    const texture = new THREE.CanvasTexture(canvas);
    if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  const flat = (color) => (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, SIZE, 96);
  };
  const byte = (v) => Math.round(v * 255);
  const surface = layer(flat('rgb(0,217,0)'), ([, rough, metal]) => `rgb(0,${byte(rough)},${byte(metal)})`);
  atlas = share(new THREE.MeshStandardMaterial({
    map: layer(drawLabel, ([color]) => color, true),
    roughnessMap: surface,
    metalnessMap: surface,
    roughness: 1,
    metalness: 1,
    emissive: 0xffffff,
    emissiveMap: layer(flat('#000000'), ([, , , glow]) => glow, true)
  }));
  return atlas;
}

function clearGlass() {
  glassMaterial ||= share(new THREE.MeshStandardMaterial({ color: 0xcfe6d6, roughness: 0.04, metalness: 0.1, transparent: true, opacity: 0.26, depthWrite: false, envMapIntensity: 2.2 }));
  return glassMaterial;
}

/** Colora una geometria con una casella dell'atlante. */
function tint(geometry, name) {
  const uv = geometry.attributes.uv;
  const u = (CELLS.indexOf(name) + 0.5) / CELLS.length;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u, 0.125);
  return geometry;
}

const lathe = (points, sides = 20) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), sides);

const cache = new Map();
function solid(key, build) {
  if (!cache.has(key)) {
    const parts = build();
    cache.set(key, share(mergeGeometries(parts, false)));
    for (const part of parts) part.dispose();
  }
  const mesh = new THREE.Mesh(cache.get(key), atlasMaterial());
  mesh.receiveShadow = true;
  return mesh;
}

function glassMesh(key, points) {
  if (!cache.has(key)) cache.set(key, share(lathe(points)));
  return new THREE.Mesh(cache.get(key), clearGlass());
}

export function createCoaster() {
  return solid('coaster', () => [
    tint(new THREE.CylinderGeometry(0.05, 0.052, 0.005, 22), 'dark'),
    tint(new THREE.TorusGeometry(0.05, 0.0045, 7, 24).rotateX(Math.PI / 2).translate(0, 0.001, 0), 'brass')
  ]);
}

/** Una rastrelliera con un proiettile per ogni camera del tamburo ancora da provare. */
export function createRack(spent, max) {
  return solid(`rack${spent}/${max}`, () => {
    const step = 0.024;
    const at = (i) => (i - (max - 1) / 2) * step;
    const parts = [tint(new THREE.BoxGeometry(max * step + 0.014, 0.02, 0.034).translate(0, 0.01, 0), 'wood')];
    for (let i = 0; i < max; i++) {
      parts.push(i < spent
        ? tint(new THREE.CircleGeometry(0.0068, 12).rotateX(-Math.PI / 2).translate(at(i), 0.0206, 0), 'rim')
        : tint(lathe([[0.0001, 0], [0.0075, 0], [0.0075, 0.003], [0.0062, 0.004], [0.0062, 0.03], [0.0056, 0.036], [0.0036, 0.044], [0.0001, 0.047]], 10).translate(at(i), 0.012, 0), 'brass'));
    }
    return parts;
  });
}

/** Bourbon con ghiaccio in un bicchiere basso. */
export function createTumbler() {
  const group = new THREE.Group();
  group.add(
    solid('bourbon', () => [
      tint(lathe([[0.0001, 0.011], [0.0355, 0.011], [0.0385, 0.043], [0.0001, 0.043]]), 'amber'),
      tint(new THREE.BoxGeometry(0.021, 0.021, 0.021).rotateX(0.3).rotateY(0.5).translate(-0.011, 0.041, 0.006), 'ice'),
      tint(new THREE.BoxGeometry(0.019, 0.019, 0.019).rotateZ(0.4).rotateY(1.2).translate(0.013, 0.04, -0.008), 'ice')
    ]),
    glassMesh('tumbler', [[0.0001, 0.001], [0.036, 0.001], [0.0385, 0.006], [0.044, 0.086], [0.0415, 0.0875], [0.0372, 0.013], [0.0001, 0.0095]])
  );
  return group;
}

/** Ampolla di vetro soffiato: dentro il veleno, fuori l'etichetta col teschio. */
export function createPoisonVialMesh() {
  const group = new THREE.Group();
  group.add(
    solid('vial', () => {
      const label = new THREE.CylinderGeometry(0.0308, 0.0312, 0.026, 16, 1, true, -0.85, 1.7).translate(0, 0.025, 0);
      const uv = label.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 0.25 + uv.getY(i) * 0.75);
      return [
        tint(lathe([[0.0001, 0.005], [0.024, 0.005], [0.0275, 0.012], [0.0282, 0.028], [0.0255, 0.043], [0.0001, 0.043]]), 'poison'),
        tint(lathe([[0.0001, 0.088], [0.0088, 0.088], [0.0104, 0.112], [0.0095, 0.114], [0.0001, 0.114]], 14), 'cork'),
        tint(new THREE.TorusGeometry(0.0122, 0.0016, 6, 20).rotateX(Math.PI / 2).translate(0, 0.083, 0), 'brass'),
        label
      ];
    }),
    glassMesh('ampoule', [[0.0001, 0.0005], [0.027, 0.0005], [0.0302, 0.006], [0.0305, 0.03], [0.027, 0.047], [0.0155, 0.06], [0.0112, 0.068], [0.0108, 0.09], [0.0145, 0.093], [0.0145, 0.097], [0.0108, 0.099]])
  );
  return group;
}

let cardMaterials = null;
/** Un mazzetto di carte coperte in una mesh sola. places: [x, y, z, rotazione] per ogni carta. */
export function createHeldCards(key, places) {
  if (!cache.has(key)) {
    const rims = [];
    const backs = [];
    for (const [x, y, z, turn] of places) {
      const move = (g) => g.rotateZ(turn).translate(x, y, z);
      rims.push(move(new THREE.BoxGeometry(0.11, 0.155, 0.0022)));
      backs.push(move(new THREE.PlaneGeometry(0.11, 0.155).translate(0, 0, 0.0013)));
    }
    const groups = [rims, backs].map((list) => mergeGeometries(list, false));
    cache.set(key, share(mergeGeometries(groups, true)));
    for (const g of [...rims, ...backs, ...groups]) g.dispose();
  }
  cardMaterials ||= [
    share(new THREE.MeshStandardMaterial({ color: 0xe9dcc0, roughness: 0.7 })),
    share(new THREE.MeshStandardMaterial({ map: getCardBackTexture(), roughness: 0.55, metalness: 0.04 }))
  ];
  return new THREE.Mesh(cache.get(key), cardMaterials);
}
