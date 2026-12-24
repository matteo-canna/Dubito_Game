import * as THREE from 'three';
import { createCoaster, createHeldCards, createPoisonVialMesh, createRack, createTumbler } from './placeSetting.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHARACTERS, CHARACTER_VARIANTS } from '../../shared/constants.js';
import { getCardBackTexture } from './decoTextures.js';
import { removeMeshTree, share } from './meshResources.js';
import { Arm, rigHead, rigTorso } from './rig.js';
import { ACT, HOLD, Motion } from './avatarMotion.js';
import {
  createSmokeCloudTexture,
  getDieFaceTexture,
  getOrganicMicroBumpMap,
  getRichWoodPbrMaps,
  getWornLeatherPbrMaps,
  getBrushedMetalPbrMaps,
  getCharacterFurPbrMaps,
  getTailoredFabricPbrMaps,
  getHornPbrMaps,
  getIrisTexture
} from './cardTextures.js';

function ensureBoxProjectedUVs(geometry, scale = 0.75) {
  if (!geometry || geometry.attributes.uv || !geometry.attributes.position) return;
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const pos = geometry.attributes.position;
  const norm = geometry.attributes.normal;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const nx = Math.abs(norm.getX(i));
    const ny = Math.abs(norm.getY(i));
    const nz = Math.abs(norm.getZ(i));
    const x = pos.getX(i) * scale;
    const y = pos.getY(i) * scale;
    const z = pos.getZ(i) * scale;
    if (ny >= nx && ny >= nz) {
      uvs[i * 2] = x;
      uvs[i * 2 + 1] = z;
    } else if (nx >= ny && nx >= nz) {
      uvs[i * 2] = z;
      uvs[i * 2 + 1] = y;
    } else {
      uvs[i * 2] = x;
      uvs[i * 2 + 1] = y;
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
}

// Apply shared rich wood/leather/brushed-metal PBR maps across ALL pub furniture, tabletop & wall props!
const PBR_ENHANCED_MODELS = new Set([
  'speakeasy_bar_counter',
  'pub_chair',
  'bar_stool',
  'oak_barrel',
  'whiskey_bottle',
  'whiskey_glass',
  'ashtray',
  'side_table',
  'speakeasy_booth',
  'wine_rack',
  'floor_lamp_noir',
  'wurlitzer_jukebox',
  'vintage_gramophone',
  'vintage_slot_machine',
  'whiskey_cabinet',
  'pool_table',
  'poker_chest',
  'speakeasy_door',
  'wall_clock',
  'coat_rack',
  'wall_sconce',
  'beer_tap_tower',
  'cash_register',
  'wall_shelf_decor',
  'trophy_stag_head',
  'billiard_lamp',
  'ceiling_fan_noir',
  'cage_lamp'
]);

function enhanceBlenderMaterial(mesh, modelName) {
  const isChar = isCharacter(modelName);
  const isPbr = PBR_ENHANCED_MODELS.has(modelName);
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  const woodPbr = getRichWoodPbrMaps();
  const leatherPbr = getWornLeatherPbrMaps();
  const metalPbr = getBrushedMetalPbrMaps();
  const furPbr = getCharacterFurPbrMaps();
  const fabricPbr = getTailoredFabricPbrMaps();
  const hornPbr = getHornPbrMaps();
  const microNormal = getOrganicMicroBumpMap();

  if (isChar) {
    ensureBoxProjectedUVs(mesh.geometry, 1.55); // non tocca le mesh che hanno gia' le UV
  } else if (isPbr) {
    ensureBoxProjectedUVs(mesh.geometry, 0.92);
  }

  for (const m of mats) {
    if (!m || !m.isMeshStandardMaterial) continue;
    if (m.name.startsWith('Char')) {
      // Colore, occlusione, rilievo e ruvidita' sono gia' nelle texture del modello.
      m.envMapIntensity = 0.9;
      for (const tex of [m.map, m.normalMap]) if (tex) tex.anisotropy = 8;
      continue;
    }
    const mName = (m.name || '').toLowerCase();

    if (isChar) {
      if (/metal|brass|gold|silver/i.test(mName) || (m.metalness || 0) >= 0.65) {
        m.normalMap = metalPbr.normalMap;
        m.normalScale = new THREE.Vector2(0.45, 0.45);
        m.roughnessMap = metalPbr.roughnessMap;
        m.roughness = Math.min(0.32, Math.max(0.14, m.roughness));
        m.envMapIntensity = 2.25;
      } else if (/horn/i.test(mName)) {
        m.map = hornPbr.map;
        m.normalMap = hornPbr.normalMap;
        m.normalScale = new THREE.Vector2(1.05, 1.05);
        m.roughness = 0.40;
        m.envMapIntensity = 1.15;
      } else if (/darkdetail/i.test(mName)) {
        // Wet glossy canine/fox nose & dark nostrils
        m.roughness = 0.16;
        m.metalness = 0.12;
        m.envMapIntensity = 2.15;
      } else if (/glove|trim/i.test(mName) && modelName !== 'foxy') {
        // Leather collars, suspenders, butcher apron, gloves
        m.map = leatherPbr.map;
        m.normalMap = leatherPbr.normalMap;
        m.normalScale = new THREE.Vector2(0.85, 0.85);
        m.roughnessMap = leatherPbr.roughnessMap;
        m.roughness = 0.56;
        m.envMapIntensity = 1.12;
      } else if (/cloth|accent/i.test(mName)) {
        // Tailored 1924 wool/cotton/velvet attire with herringbone twill micro-weave (matte realistic cloth, zero plastic shine!)
        m.map = fabricPbr.map;
        m.normalMap = fabricPbr.normalMap;
        m.normalScale = new THREE.Vector2(0.85, 0.85);
        m.roughnessMap = fabricPbr.roughnessMap;
        m.roughness = Math.min(0.92, Math.max(0.76, m.roughness));
        m.metalness = 0.02;
        m.envMapIntensity = 0.55;
        // Tone down Bristle's bright white butcher shirt into authentic aged off-white cotton so it never blows out under the lamp!
        if (modelName === 'bristle' && mName.includes('cloth')) {
          m.color.setHex(0xb8ab9b);
        }
      } else {
        // Directional layered animal fur / skin coat PBR (velvety matte organic coat, zero plastic shine!)
        m.map = furPbr.map;
        m.normalMap = furPbr.normalMap;
        m.normalScale = new THREE.Vector2(1.15, 1.15);
        m.roughnessMap = furPbr.roughnessMap;
        m.roughness = modelName === 'bristle' ? 0.78 : 0.92;
        m.metalness = 0.0;
        m.envMapIntensity = 0.52;
      }
      m.needsUpdate = true;
      continue;
    }

    // All pub & tabletop props receive shared photorealistic wood/leather/metal PBR maps (0 extra VRAM / 0 extra draw calls!)
    if (
      /mahogany|walnut|oak|wood|bar|table|chair|stool|door|frame|shelf|cue|cabinet|plaque|chest|clock|rack|barrel|juke|slot|gramo|fan|booth_wood/i.test(mName) &&
      (m.metalness || 0) < 0.45 &&
      !/leather|cushion|padded|felt|glass|brass|iron|metal|chrome|gold|bulb|shade|enamel|green|liquid|amber|label/i.test(mName)
    ) {
      if (isPbr) {
        m.map = woodPbr.map;
        m.normalMap = woodPbr.normalMap;
        m.normalScale = new THREE.Vector2(0.92, 0.92);
        m.roughnessMap = woodPbr.roughnessMap;
      }
      m.roughness = Math.min(0.58, Math.max(0.28, m.roughness));
      m.envMapIntensity = 1.28;
    } else if (/shade/i.test(mName) && modelName === 'floor_lamp_noir') {
      m.color.setHex(0xe8c488);
      m.emissive = new THREE.Color(0xd98a32);
      m.emissiveIntensity = 0.42;
      m.roughness = 0.78;
      m.envMapIntensity = 0.75;
    } else if (/pillow|velvet/i.test(mName) && !/lamp|bulb|glass/i.test(mName)) {
      if (isPbr) {
        m.map = fabricPbr.map;
        m.normalMap = fabricPbr.normalMap;
        m.normalScale = new THREE.Vector2(0.85, 0.85);
        m.roughnessMap = fabricPbr.roughnessMap;
      }
      m.roughness = 0.88;
      m.metalness = 0.02;
      m.envMapIntensity = 0.65;
    } else if (/leather|cushion|padded|booth|apron|coat|fabric|shade/i.test(mName) && !/lamp|bulb|glass/i.test(mName)) {
      if (isPbr) {
        m.map = leatherPbr.map;
        m.normalMap = leatherPbr.normalMap;
        m.normalScale = new THREE.Vector2().setScalar(modelName === 'speakeasy_booth' ? 1.05 : 0.6);
        m.roughnessMap = leatherPbr.roughnessMap;
      }
      if (modelName === 'speakeasy_booth') {
        m.roughness = /dark/i.test(mName) ? 0.56 : 0.40;
        m.envMapIntensity = /dark/i.test(mName) ? 0.95 : 1.48;
      } else {
        m.envMapIntensity = 1.05;
      }
    } else if ((m.metalness || 0) >= 0.55 || /brass|gold|iron|chrome|steel|metal|spigot|ring|foil|register|hoop|hinge|knob|horn|tap|pipe|bronze|copper/i.test(mName)) {
      if (isPbr) {
        m.normalMap = metalPbr.normalMap;
        m.normalScale = new THREE.Vector2(0.55, 0.55);
        m.roughnessMap = metalPbr.roughnessMap;
      }
      m.roughness = Math.min(0.42, Math.max(0.16, m.roughness));
      m.envMapIntensity = 2.05;
    } else if (/glass|bottle|decanter|liquid|amber|crystal|whiskey|wine|ice/i.test(mName) || modelName === 'whiskey_glass') {
      if (modelName === 'whiskey_glass' && /crystal|glass/i.test(mName) && !/liquid|amber|whiskey|ice/i.test(mName)) {
        // Genuine open-top cut-crystal tumbler so glowing amber bourbon & ice shine right through!
        m.color.setHex(0xeaf2f8);
        m.transparent = true;
        m.opacity = 0.20;
        m.depthWrite = false;
        m.side = THREE.DoubleSide;
        m.roughness = 0.04;
        m.metalness = 0.14;
        m.envMapIntensity = 2.6;
      } else if (/amber|whiskey/i.test(mName) && modelName === 'whiskey_glass') {
        m.color.setHex(0xb84608);
        m.emissive = new THREE.Color(0x521902);
        m.emissiveIntensity = 0.58;
        m.transparent = true;
        m.opacity = 0.92;
        m.roughness = 0.06;
        m.metalness = 0.06;
        m.envMapIntensity = 2.3;
      } else if (/ice/i.test(mName) && modelName === 'whiskey_glass') {
        m.color.setHex(0xe2f0ff);
        m.transparent = true;
        m.opacity = 0.34;
        m.depthWrite = false;
        m.roughness = 0.06;
        m.metalness = 0.06;
        m.envMapIntensity = 2.4;
      } else {
        m.roughness = Math.min(0.09, m.roughness);
        m.metalness = Math.max(0.14, m.metalness || 0);
        m.envMapIntensity = 2.45;
      }
    } else if (/felt|baize/i.test(mName)) {
      m.normalMap = microNormal;
      m.normalScale = new THREE.Vector2(0.45, 0.45);
      m.roughness = 0.92;
      m.envMapIntensity = 0.72;
    } else {
      m.envMapIntensity = 0.95;
    }
    m.needsUpdate = true;
  }
}

const gltfLoader = new GLTFLoader();
const loadedTemplates = new Map();
let smokeTexCache = null;

// Punti di snodo dei personaggi: devono combaciare con blender/cast.py
const isCharacter = (name) => CHARACTERS.some((c) => c.id === name);

export const SPECIES_RIG = {
  scubby: {
    scale: 1.0, shoulderX: 0.205, shoulderY: 0.54, neckY: 0.635, headY: 0.165,
    eyeX: 0.061, eyeY: 0.034, eyeZ: 0.106, eyeRadius: 0.0268,
    jawY: -0.068, jawZ: 0.065, lidColor: 0x1c1513, scleraColor: 0xd9cdb8, cigarette: [0.034, -0.004, 0.142],
    hand: 1.21, mouth: [-0.085, 0.235], headHalf: 0.135, templeY: 0.03
  },
  foxy: {
    scale: 0.97, shoulderX: 0.155, shoulderY: 0.535, neckY: 0.645, headY: 0.155,
    eyeX: 0.053, eyeY: 0.026, eyeZ: 0.086, eyeRadius: 0.0260,
    jawY: -0.058, jawZ: 0.062, lidColor: 0x2a1230, scleraColor: 0xe4ddd2, cigarette: null,
    hand: 0.85, mouth: [-0.058, 0.2], headHalf: 0.125, templeY: 0.03
  },
  bristle: {
    scale: 1.02, shoulderX: 0.222, shoulderY: 0.53, neckY: 0.64, headY: 0.165,
    eyeX: 0.055, eyeY: 0.036, eyeZ: 0.110, eyeRadius: 0.0233,
    jawY: -0.062, jawZ: 0.068, lidColor: 0xa86d63, scleraColor: 0xddcfbd, cigarette: [0.042, -0.024, 0.104],
    hand: 1.39, mouth: [-0.085, 0.2], headHalf: 0.135, templeY: 0.03
  },
  toar: {
    scale: 1.06, shoulderX: 0.248, shoulderY: 0.55, neckY: 0.675, headY: 0.175,
    eyeX: 0.078, eyeY: 0.040, eyeZ: 0.086, eyeRadius: 0.0248,
    jawY: -0.072, jawZ: 0.070, lidColor: 0x2b1d17, scleraColor: 0xd2c2aa, cigarette: null,
    hand: 1.46, mouth: [-0.095, 0.235], headHalf: 0.15, templeY: -0.015
  },
  corvo: {
    scale: 1.0, shoulderX: 0.176, shoulderY: 0.535, neckY: 0.64, headY: 0.160,
    eyeX: 0.058, eyeY: 0.030, eyeZ: 0.072, eyeRadius: 0.0245,
    jawY: -0.010, jawZ: 0.070, lidColor: 0x15161c, scleraColor: 0x2a2418, cigarette: null,
    hand: 0.95, mouth: [-0.022, 0.18], headHalf: 0.13, templeY: 0.03
  },
  velvet: {
    scale: 0.97, shoulderX: 0.155, shoulderY: 0.535, neckY: 0.645, headY: 0.155,
    eyeX: 0.055, eyeY: 0.018, eyeZ: 0.086, eyeRadius: 0.0285,
    jawY: -0.050, jawZ: 0.055, lidColor: 0x2c3040, scleraColor: 0xc9d8b4, cigarette: null,
    hand: 0.84, mouth: [-0.062, 0.12], headHalf: 0.125, templeY: 0.03
  },
  nilo: {
    scale: 1.03, shoulderX: 0.215, shoulderY: 0.545, neckY: 0.645, headY: 0.165,
    eyeX: 0.054, eyeY: 0.066, eyeZ: 0.05, eyeRadius: 0.0243,
    jawY: -0.05, jawZ: 0.036, lidColor: 0x2b421f, scleraColor: 0xd8c98e, cigarette: [0.03, 0.006, 0.17],
    hand: 1.21, mouth: [-0.04, 0.27], headHalf: 0.12, templeY: 0.03
  },
  presto: {
    scale: 0.98, shoulderX: 0.17, shoulderY: 0.535, neckY: 0.645, headY: 0.158,
    eyeX: 0.057, eyeY: 0.02, eyeZ: 0.08, eyeRadius: 0.0283,
    jawY: -0.05, jawZ: 0.055, lidColor: 0xb5aca4, scleraColor: 0xece6da, cigarette: null,
    hand: 0.96, mouth: [-0.066, 0.12], headHalf: 0.125, templeY: 0.03
  }
};

export async function preloadBlenderProps(onProgress = null) {
  const files = [
    'revolver',
    'whiskey_glass',
    'whiskey_bottle',
    'ashtray',
    'cage_lamp',
    'dice_cup',
    ...CHARACTERS.map((c) => c.id),
    'pub_chair',
    'bar_stool',
    'oak_barrel',
    'wurlitzer_jukebox',
    'wall_sconce',
    'beer_tap_tower',
    'cash_register',
    'side_table',
    'vintage_gramophone',
    'wall_clock',
    'coat_rack',
    'speakeasy_booth',
    'wall_shelf_decor',
    'poker_chest',
    'pool_table',
    'wine_rack',
    'vintage_slot_machine',
    'floor_lamp_noir',
    'table_rail',
    'table_base',
    'speakeasy_bar_counter',
    'ceiling_fan_noir',
    'speakeasy_door',
    'billiard_lamp',
    'whiskey_cabinet',
    'trophy_stag_head',
    'gufo',
    'ariete',
    'coccodrillo',
    'pianoforte',
    'contrabbasso',
    'microfono'
  ];

  const noShadowModels = new Set([
    'revolver', 'whiskey_glass', 'whiskey_bottle', 'ashtray', 'cage_lamp', 'dice_cup',
    'pub_chair', 'bar_stool', 'oak_barrel', 'wurlitzer_jukebox',
    'wall_sconce', 'beer_tap_tower', 'cash_register', 'side_table',
    'vintage_gramophone', 'wall_clock', 'coat_rack',
    'speakeasy_booth', 'wall_shelf_decor', 'poker_chest',
    'pool_table',
    'wine_rack', 'vintage_slot_machine', 'floor_lamp_noir',
    'table_rail', 'table_base', 'speakeasy_bar_counter', 'ceiling_fan_noir', 'speakeasy_door',
    'billiard_lamp', 'whiskey_cabinet', 'trophy_stag_head', 'gufo', 'ariete', 'coccodrillo', 'pianoforte', 'contrabbasso', 'microfono'
  ]);

  const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
  const assetVersion = '20261224a';
  const total = files.length;
  let loadedCount = 0;
  onProgress?.(0, total, '');

  await Promise.all(
    files.map(
      (name) =>
        new Promise((resolve) => {
          gltfLoader.load(
            `${baseUrl}models/${name}.glb?v=${assetVersion}`,
            (gltf) => {
              gltf.scene.traverse((child) => {
                if (child.isMesh) {
                  share(child.geometry);
                  if (child.material) share(child.material);
                  // Only main character Torso & Head cast shadows (table has contactShadow, lamp is above light!)
                  const isChar = isCharacter(name);
                  const castsCharShadow = isChar && (child.name.includes('Torso') || child.name.includes('Head'));
                  child.castShadow = isChar ? castsCharShadow : !noShadowModels.has(name);
                  child.receiveShadow = true;
                  if (child.name.includes('Ember') && child.material) {
                    child.material.emissive = new THREE.Color(0xff3300);
                    child.material.emissiveIntensity = 2.6;
                  }
                  if (child.name.includes('CandleFlame') && child.material) {
                    child.material.emissive = new THREE.Color(0xffaa22);
                    child.material.emissiveIntensity = 3.2;
                  }
                  if (child.material) {
                    enhanceBlenderMaterial(child, name);
                  }
                }
              });
              loadedTemplates.set(name, gltf.scene);
              loadedCount += 1;
              onProgress?.(loadedCount, total, name);
              resolve();
            },
            undefined,
            () => {
              loadedCount += 1;
              onProgress?.(loadedCount, total, name);
              resolve();
            }
          );
        })
    )
  );
}

export function cloneBlenderProp(name) {
  const tpl = loadedTemplates.get(name);
  return tpl ? tpl.clone(true) : null;
}

function mat(color, roughness = 0.72, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

const dieCache = new Map();
let dieGeometry = null;

export function createDieMesh(faceValue = 1, highlight = false) {
  const key = `${faceValue}:${highlight}`;
  if (!dieCache.has(key)) dieCache.set(key, buildDie(faceValue, highlight));
  return dieCache.get(key).clone();
}

function buildDie(faceValue, highlight) {
  const geo = dieGeometry ||= share(new RoundedBoxGeometry(0.046, 0.046, 0.046, 2, 0.0065));
  const topTex = getDieFaceTexture(faceValue, highlight);
  const sideA = getDieFaceTexture((faceValue % 6) + 1, false);
  const sideB = getDieFaceTexture(((faceValue + 2) % 6) + 1, false);
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness: 0.32,
    metalness: 0.06,
    emissive: highlight ? new THREE.Color(0xf59e0b) : new THREE.Color(0x000000),
    emissiveIntensity: highlight ? 0.45 : 0
  });
  const sideMatA = new THREE.MeshStandardMaterial({ map: sideA, roughness: 0.42 });
  const sideMatB = new THREE.MeshStandardMaterial({ map: sideB, roughness: 0.42 });
  for (const material of [topMat, sideMatA, sideMatB]) share(material);
  const mesh = new THREE.Mesh(geo, [sideMatA, sideMatB, topMat, sideMatB, sideMatB, sideMatA]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createDiceCupMesh() {
  const glb = cloneBlenderProp('dice_cup');
  if (glb) return glb;
  const cup = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.072, 0.145, 18),
    new THREE.MeshStandardMaterial({ color: 0x3b1b12, roughness: 0.58 })
  );
  cup.position.y = 0.0725;
  cup.castShadow = true;
  return cup;
}

export function createRevolverMesh() {
  const group = new THREE.Group();
  let cylinder = null;

  const glbRevolver = cloneBlenderProp('revolver');
  if (glbRevolver) {
    group.add(glbRevolver);
    glbRevolver.traverse((c) => {
      if (c.name === 'Cylinder') cylinder = c;
    });
    cylinder?.position.set(0, 0.012, 0.015); // modellato attorno al suo asse, per poter girare
  } else {
    const gunMetal = new THREE.MeshStandardMaterial({ color: 0x2c3038, roughness: 0.28, metalness: 0.9 });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x16181c, roughness: 0.36, metalness: 0.88 });
    const woodGrip = new THREE.MeshStandardMaterial({ color: 0x5c3318, roughness: 0.58, metalness: 0.05 });

    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.075, 0.14), gunMetal);
    frame.castShadow = true;
    group.add(frame);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.017, 0.22, 12), gunMetal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.02, 0.16);
    barrel.castShadow = true;
    group.add(barrel);

    cylinder = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.068, 12), darkMetal);
    cylinder.rotation.x = Math.PI / 2;
    cylinder.position.set(0, 0.014, 0.015);
    group.add(cylinder);

    const grip = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.125, 0.058), woodGrip);
    grip.position.set(0, -0.075, -0.065);
    grip.rotation.x = 0.32;
    grip.castShadow = true;
    group.add(grip);
  }

  if (!cylinder) {
    cylinder = new THREE.Object3D();
    group.add(cylinder);
  }

  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffe488, transparent: true, opacity: 0 });
  const flashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 8, 8), flashMat);
  flashMesh.position.set(0, 0.0325, 0.3);
  group.add(flashMesh);

  // Use a lightweight intensity proxy instead of spawning 7 permanent PBR PointLights in the scene!
  const flashLight = { intensity: 0 };

  return { group, cylinder, flashMesh, flashMat, flashLight };
}

// Solo la stoffa principale (materiale CharCloth) cambia colore con lo stile scelto.
function createClothVariant(root, variantIndex) {
  const variant = CHARACTER_VARIANTS[(Number(variantIndex) || 0) % CHARACTER_VARIANTS.length];
  if (!root || !variantIndex || !variant?.tintHex) return null;
  let cloth = null;
  root.traverse((node) => {
    if (cloth || node.material?.name !== 'CharCloth') return;
    cloth = node.material.clone();
    cloth.color.set(variant.tintHex).multiplyScalar(1.7);
  });
  return cloth;
}

const FAN_TILT = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.24, 0, 0));
const DIE_SPOTS = [[-0.065, -0.035], [0, -0.042], [0.065, -0.035], [-0.036, 0.038], [0.038, 0.038]];
const tmpV = new THREE.Vector3();

export class CharacterAvatar {
  constructor(characterId, playerName, variantIndex = 0) {
    this.characterId = characterId;
    this.playerName = playerName;
    this.variantIndex = Number(variantIndex) || 0;
    this.spec = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
    this.rig = SPECIES_RIG[characterId] || SPECIES_RIG.scubby;
    this.mouthOffset = { y: this.rig.mouth[0], z: this.rig.mouth[1] };
    this.headHalf = this.rig.headHalf;
    this.templeY = this.rig.templeY;

    this.root = new THREE.Group();
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.mouthLevel = 0;
    this.alive = true;
    this.self = false; // il proprio corpo, visto in prima persona
    this.selfCards = 0;
    this.isActiveTurn = false;
    this.gameMode = 'DECK';
    this.holdsCup = false; // nel gioco del bicchiere: è davanti a lui
    this.poisonDrunk = 0;
    this.opponentCardCount = 0;
    this.cupWanted = false;
    this.dice = [];
    this.diceTarget = null;
    this.handDip = 0;
    this.cupLifted = false;
    this.tiltHat = 0;
    this.shadows = true;

    // Il piano del tavolo nello spazio del personaggio: cambia con la scala dei tavoli grandi.
    this.tableY = 0.762;
    this.revolverHome = new THREE.Vector3();
    this.glassHome = new THREE.Vector3();
    this.vialHome = new THREE.Vector3();
    this.setPlaces();

    this.vialCount = 2;
    this.held = new Map(); // oggetto -> { home, grip, side }
    this.eyelids = [];
    this.pupils = [];
    this.smoke = [];
    this.motion = new Motion(this);
    this.buildMesh();
  }

  /** Dove stanno le proprie cose sul tavolo. In prima persona sono più avanti, altrimenti non si vedrebbero. */
  setPlaces() {
    const y = this.tableY;
    const mine = this.self;
    this.cupZ = mine ? 0.92 : 0.7;
    this.cupAside = mine ? 0.34 : 0.24;
    this.revolverHome.set(ACT * (mine ? 0.52 : 0.23), y + 0.016, mine ? 0.95 : 0.79);
    this.glassHome.set(ACT * (mine ? 0.7 : 0.4), y + 0.004, mine ? 0.92 : 0.665);
    this.vialStart = mine ? [0.3, 0.9] : [0.2, 0.71];
    this.coaster?.position.copy(this.glassHome);
    this.rack?.position.set(HOLD * (mine ? 0.58 : 0.3), y, mine ? 0.98 : 0.76);
    this.rack?.rotation.set(0, HOLD * -0.35, 0);
  }

  /** I colpi della propria pistola: uno in meno a ogni grilletto premuto. */
  setChambers(spent, max) {
    this.chambers = [spent, max];
    const state = `${spent}/${max}`;
    if (state === this.rackState || !this.rack) return;
    this.rackState = state;
    while (this.rack.children.length) removeMeshTree(this.rack.children[0]);
    this.rack.add(createRack(spent, max));
  }

  setTableHeight(y) {
    if (Math.abs(y - this.tableY) < 1e-4) return;
    this.tableY = y;
    this.refit();
  }

  refit() {
    this.setPlaces();
    this.revealedDiceGroup.position.set(0, this.tableY + 0.023, this.cupZ);
    this.buildVials();
    for (const { obj, home, side } of this.held.values()) if (!side) obj.position.copy(home.p);
    this.placeCup();
  }

  // ── costruzione ───────────────────────────────────────────────────────────

  buildMesh() {
    const rig = this.rig;
    this.chairSlot = new THREE.Group();
    this.chairSlot.position.z = -0.07;
    this.root.add(this.chairSlot);
    this.mountPubChair();

    this.bodyPivot = new THREE.Group();
    this.bodyPivot.position.set(0, 0.5, -0.02);
    this.bodyPivot.scale.setScalar(rig.scale);
    this.legsSlot = new THREE.Group();
    this.legsSlot.position.copy(this.bodyPivot.position);
    this.legsSlot.scale.copy(this.bodyPivot.scale);
    this.root.add(this.bodyPivot, this.legsSlot);

    const glb = cloneBlenderProp(this.characterId);
    this.hasBlenderMesh = Boolean(glb);
    const slot = (name) => {
      const group = new THREE.Group();
      const mesh = glb?.getObjectByName(name);
      if (mesh) group.add(mesh);
      return group;
    };
    const legs = slot('LegsMesh');
    this.legsSlot.add(legs);

    this.torsoSlot = slot('TorsoMesh');
    this.bodyPivot.add(this.torsoSlot);
    this.torso = rigTorso(this.torsoSlot, this.characterId, rig.neckY);

    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, rig.headY, 0);
    this.torso.neck.add(this.headGroup);
    this.headSlot = slot('HeadMesh');
    this.headGroup.add(this.headSlot);
    this.head = rigHead(this.headSlot, this.characterId, { x: rig.eyeX, y: rig.eyeY, z: rig.eyeZ });
    for (const bone of [...this.head.brows, ...this.head.cheeks]) Object.assign(bone.userData, { x: bone.position.x, y: bone.position.y });
    this.hatRest = this.head.hat?.position.clone();
    this.hatOff = null;

    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, rig.jawY, rig.jawZ);
    this.headGroup.add(this.jawPivot);
    this.jawPivot.add(slot('JawMesh'));
    this.buildEyes();
    this.buildSmoke();

    this.leftArmPivot = slot('LeftArmMesh');
    this.rightArmPivot = slot('RightArmMesh');
    this.torso.chest.add(this.leftArmPivot, this.rightArmPivot);
    this.leftArm = new Arm(this.leftArmPivot, -1, rig.hand);
    this.rightArm = new Arm(this.rightArmPivot, 1, rig.hand);
    this.applyStyleVariantTint();
    this.buildProps();
    this.setShadowCasting(this.shadows);
    this.setSelf(this.self);
  }

  buildEyes() {
    const rig = this.rig;
    const r = rig.eyeRadius;
    const lidMat = mat(rig.lidColor, 0.62, 0.02);
    const sclera = new THREE.MeshStandardMaterial({ color: rig.scleraColor, roughness: 0.14, metalness: 0, envMapIntensity: 1.2 });
    const tex = typeof document !== 'undefined' ? getIrisTexture(this.spec.eyeColor) : null;
    const irisMat = new THREE.MeshStandardMaterial({ map: tex, color: tex ? 0xffffff : this.spec.eyeColor, emissive: this.spec.eyeColor, emissiveIntensity: 0.1, roughness: 0.06, metalness: 0.08, envMapIntensity: 1.8 });
    this.eyelids = [];
    this.pupils = [];
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(side * rig.eyeX, rig.eyeY, rig.eyeZ);
      this.headGroup.add(eye);
      eye.add(new THREE.Mesh(new THREE.SphereGeometry(r, 22, 16), sclera));
      const pupil = new THREE.Group();
      const iris = new THREE.CircleGeometry(r * 0.62, 22);
      const pos = iris.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        pos.setZ(i, Math.sqrt(Math.max(1e-5, r * r - pos.getX(i) ** 2 - pos.getY(i) ** 2)) + 0.0014);
      }
      iris.computeVertexNormals();
      pupil.add(new THREE.Mesh(iris, irisMat));
      eye.add(pupil);
      this.pupils.push(pupil);
      const upper = new THREE.Mesh(new THREE.SphereGeometry(r * 1.035, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.58), lidMat);
      const lower = new THREE.Mesh(new THREE.SphereGeometry(r * 1.03, 18, 10, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5), lidMat);
      eye.add(upper, lower);
      this.eyelids.push({ upper, lower });
    }
    this.setLids(0.2, 0);
  }

  /** upper: 0 occhi ben aperti, 1 chiusi; lower: quanto sale la palpebra di sotto. */
  setLids(upper, lower) {
    for (const lid of this.eyelids) {
      lid.upper.rotation.x = -0.98 + upper * 1.42;
      lid.lower.rotation.x = 0.95 - lower * 1.1;
    }
  }

  buildSmoke() {
    this.smoke = [];
    this.emberMat = null;
    const sprite = (parent) => {
      if (!smokeTexCache) smokeTexCache = createSmokeCloudTexture();
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTexCache, transparent: true, opacity: 0, depthWrite: false, color: 0xdad0c5 }));
      parent.add(s);
      return s;
    };
    if (this.rig.cigarette) {
      const cig = new THREE.Group();
      cig.position.set(...this.rig.cigarette);
      cig.rotation.set(0.14, 0.36, -0.1);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.078, 8), mat(0xf0eadc, 0.85));
      body.rotation.x = Math.PI / 2;
      body.position.z = 0.038;
      this.emberMat = new THREE.MeshStandardMaterial({ color: 0xff3b00, emissive: 0xff3b00, emissiveIntensity: 2.4, roughness: 0.4 });
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0056, 8, 8), this.emberMat);
      ember.position.z = 0.078;
      cig.add(body, ember);
      this.jawPivot.add(cig);
      for (let i = 0; i < 2; i++) this.smoke.push({ sprite: sprite(cig), phase: i * 0.5 });
    }
    // sbuffi: il fumo espirato, il fiato del toro, la canna dopo lo sparo
    this.breathSmoke = [0, 1, 2].map((i) => ({ sprite: sprite(this.root), t: 9, i }));
    this.exhale = 0;
    this.drag = 0;
  }

  dragOnCigarette(level, exhaling) {
    this.drag = level;
    if (exhaling && this.exhale <= 0) {
      this.exhale = 1.4;
      this.puff(0.16);
    }
  }

  /** Un gesto spontaneo: reazioni, saluti, brindisi. */
  react(name, data) {
    if (this.motion.clip && this.motion.clip.name !== 'gloat') return false;
    return this.act(name, data);
  }

  lookAt(point, seconds, delay = 0) {
    if (this.alive && !this.self) this.motion.lookAt(point, seconds, delay);
  }

  puff(size = 0.1) {
    this.headGroup.updateWorldMatrix(true, false);
    const from = this.headGroup.localToWorld(new THREE.Vector3(0, this.mouthOffset.y, this.mouthOffset.z));
    this.root.worldToLocal(from);
    for (const s of this.breathSmoke) {
      s.t = -s.i * 0.12;
      s.size = size;
      s.from = from.clone();
      s.drift = [(Math.random() - 0.5) * 0.12, 0.05 + Math.random() * 0.06, 0.3 + Math.random() * 0.1];
    }
  }

  /** Quello che ognuno ha davanti: revolver, bicchiere, dadi, fiale. */
  buildProps() {
    this.held.clear();
    const wood = (home) => ({ p: home, q: new THREE.Quaternion() });

    this.revolver = createRevolverMesh();
    this.revolver.group.scale.setScalar(0.86);
    this.addHeld(this.revolver.group, {
      p: this.revolverHome,
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -ACT * 0.9, Math.PI / 2))
    }, [0, -0.052, -0.06], -0.004);

    this.glass = createTumbler();
    this.coaster = createCoaster();
    this.root.add(this.coaster);
    this.rack = new THREE.Group();
    this.root.add(this.rack);
    this.rackState = '';
    this.addHeld(this.glass, wood(this.glassHome), [0, 0.042, 0], -0.036, 0.02);

    this.handVial = createPoisonVialMesh();
    this.handVial.visible = false;
    this.addHeld(this.handVial, wood(this.vialHome), [0, 0.05, 0], -0.026, 0.024);

    this.cardFan = new THREE.Group();
    this.packet = new THREE.Group();
    const holdPose = this.motion.hold.resolve({ p: [0, 0, 0], fingers: [-0.62, 0.7, 0.3], palm: [-0.2, 0.25, -1], pole: [0, 0, 0], curl: [], spread: 0 });
    const inv = holdPose.q.clone().invert();
    this.cardFan.quaternion.copy(inv).multiply(FAN_TILT);
    this.cardFan.position.copy(this.rightArm.palm).add(new THREE.Vector3(HOLD * -0.012, 0.078, -0.012).applyQuaternion(inv));
    this.rightArm.wrist.add(this.cardFan);
    this.packet.position.copy(this.leftArm.palm).add(new THREE.Vector3(0, -0.006, 0.062));
    this.packet.rotation.x = -Math.PI / 2; // dorso in alto
    this.leftArm.wrist.add(this.packet);
    this.fanCount = -1;
    this.packetCount = 0;
    this.layFan();

    this.cup = createDiceCupMesh();
    this.revealedDiceGroup = new THREE.Group();
    this.revealedDiceGroup.position.set(0, this.tableY + 0.023, this.cupZ);
    this.vialGroup = new THREE.Group();
    this.root.add(this.revealedDiceGroup, this.vialGroup, this.cup);
    this.placeCup();
    this.setPlaces();
    this.buildVials();
    if (this.chambers) this.setChambers(...this.chambers);
    this.showProps();
    this.diceSignature = '';
    this.showDice(this.dice, this.diceTarget);
  }

  /** grip: il punto dell'oggetto che finisce nel palmo. In mano l'asse y va dalla parte del pollice. */
  addHeld(obj, home, grip, depth, forward = 0) {
    const s = ACT;
    const arm = this.leftArm;
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, s, 0), new THREE.Vector3(-s, 0, 0), new THREE.Vector3(0, 0, 1)));
    const p = arm.palm.clone().add(new THREE.Vector3(0, depth, forward)).sub(new THREE.Vector3(...grip).applyQuaternion(q));
    obj.position.copy(home.p);
    obj.quaternion.copy(home.q);
    this.root.add(obj);
    this.held.set(obj, { obj, home, grip: { p, q }, scale: obj.scale.x, side: 0 });
  }

  /** side 0: torna al suo posto sul tavolo. */
  carry(obj, side) {
    const item = this.held.get(obj);
    if (!item || item.side === side) return;
    item.side = side;
    this.root.updateWorldMatrix(true, true);
    (side ? this.leftArm.wrist : this.root).attach(obj);
  }

  stow() {
    for (const item of this.held.values()) if (item.side) this.carry(item.obj, 0);
    this.handVial.visible = false;
    this.carryCards(0);
    this.tiltHat = 0;
    this.drag = 0;
  }

  showProps() {
    const dice = this.gameMode === 'DICE';
    this.revolver.group.visible = !dice && this.armed !== false;
    this.glass.visible = this.coaster.visible = this.armed !== false;
    this.rack.visible = !dice && !this.hasCup && this.armed !== false;
    this.cup.visible = this.hasCup;
    this.vialGroup.visible = dice;
    this.revealedDiceGroup.visible = this.hasCup;
  }

  /** Il bicchiere davanti: sempre coi dadi, a turno quando ne gira uno solo. */
  get hasCup() { return this.gameMode === 'DICE' || (this.gameMode === 'CUP' && this.holdsCup); }

  /** Il bicchiere arriva o se ne va: davanti a chi lo riceve torna sempre coperto. */
  setCup(flag) {
    if (this.holdsCup === flag) return;
    this.holdsCup = flag;
    this.cupWanted = this.cupLifted = false;
    this.showDice([]);
    this.placeCup();
    this.showProps();
  }

  placeCup() {
    this.moveCup(this.cupLifted ? this.cupAside * HOLD : 0, this.tableY, this.cupZ, 0);
  }

  moveCup(x, y, z, tilt = 0) {
    this.cup?.position.set(x, y, z);
    if (this.cup) this.cup.rotation.z = tilt;
  }

  applyStyleVariantTint() {
    const cloth = createClothVariant(this.root, this.variantIndex);
    if (!cloth) return;
    this.root.traverse((node) => {
      if (node.material?.name === 'CharCloth') node.material = cloth;
    });
  }

  dispose() {
    removeMeshTree(this.root);
    for (const part of [this.torso, this.head, this.leftArm, this.rightArm]) part?.skeleton.dispose();
  }

  setShadowCasting(enabled) {
    this.shadows = Boolean(enabled);
    for (const slot of [this.torsoSlot, this.headSlot, this.leftArmPivot, this.rightArmPivot]) {
      slot.traverse((c) => {
        if (c.isMesh) c.castShadow = this.shadows;
      });
    }
  }

  /** In prima persona restano braccia e busto: la testa è la camera. */
  setSelf(flag) {
    const changed = this.self !== Boolean(flag);
    this.self = Boolean(flag);
    this.headGroup.visible = !this.self;
    // le braccia sono appese al petto: si nasconde solo la scultura del busto
    this.torsoSlot.traverse((node) => { if (node.isSkinnedMesh && node.skeleton === this.torso.skeleton) node.visible = !this.self; });
    this.legsSlot.visible = !this.self;
    this.chairSlot.visible = !this.self;
    this.cardFan.visible = !this.self;
    for (const { obj, home } of this.held.values()) if (obj !== this.handVial) obj.position.copy(home.p);
    if (changed) this.refit();
  }

  mountPubChair() {
    while (this.chairSlot.children.length) removeMeshTree(this.chairSlot.children[0]);
    const chair = cloneBlenderProp('pub_chair');
    if (chair) this.chairSlot.add(chair);
  }

  /** I modelli sono arrivati dopo la nascita del personaggio: si rimonta tutto. */
  refreshBlenderAssets() {
    for (const part of [this.torso, this.head, this.leftArm, this.rightArm]) part?.skeleton.dispose();
    while (this.root.children.length) removeMeshTree(this.root.children[0]);
    this.buildMesh();
    this.motion.act.fresh = this.motion.hold.fresh = true;
  }

  buildVials() {
    while (this.vialGroup.children.length) removeMeshTree(this.vialGroup.children[0]);
    this.vials = [];
    for (let i = 0; i < this.vialCount; i++) {
      const vial = createPoisonVialMesh();
      vial.position.set(ACT * (this.vialStart[0] + (i % 2) * 0.078), this.tableY, this.vialStart[1] + Math.floor(i / 2) * 0.085);
      vial.rotation.y = (this.self ? Math.PI : 0) + (i % 2 ? -0.3 : 0.25); // l'etichetta guarda chi gioca
      this.vialGroup.add(vial);
      this.vials.push(vial);
    }
    this.setGameMode(this.gameMode, this.poisonDrunk);
  }

  // ── stato ─────────────────────────────────────────────────────────────────

  setVialCount(count) {
    if (count === this.vialCount) return;
    this.vialCount = count;
    this.buildVials();
  }

  setGameMode(mode, poisonDrunk = 0) {
    this.gameMode = mode;
    this.poisonDrunk = Number(poisonDrunk) || 0;
    if (mode !== 'DECK') this.setCardCount(0);
    if (mode !== 'CUP') this.holdsCup = false;
    this.vials?.forEach((vial, i) => { vial.visible = i >= this.poisonDrunk; });
    const next = this.vials?.[Math.min(this.poisonDrunk, this.vialCount - 1)];
    if (next) this.vialHome.set(next.position.x, this.tableY, next.position.z);
    this.showProps();
  }

  setRevealedDice(dice, targetFace = null) {
    this.showDice(dice, targetFace);
    this.cupWanted = this.dice.length > 0;
  }

  /** I dadi sotto il bicchiere, coperti finché non lo si alza. */
  showDice(dice, targetFace = null) {
    const list = this.dice = dice || [];
    this.diceTarget = targetFace;
    const signature = `${list.join()}:${targetFace}`;
    if (signature === this.diceSignature) return;
    this.diceSignature = signature;
    while (this.revealedDiceGroup.children.length) removeMeshTree(this.revealedDiceGroup.children[0]);
    list.forEach((value, i) => {
      const die = createDieMesh(value, targetFace != null && (value === targetFace || (targetFace !== 1 && value === 1)));
      die.position.set(DIE_SPOTS[i % 5][0], 0, DIE_SPOTS[i % 5][1]);
      die.rotation.y = (i * 0.7) % Math.PI;
      this.revealedDiceGroup.add(die);
    });
  }

  /** In prima persona: sbircia sotto il proprio bicchiere. */
  setPeek(flag) {
    this.cupWanted = Boolean(flag);
  }

  /** Il bicchiere si alza (o torna giù) con la mano se è libera, altrimenti scivola di lato. */
  settleCup(step) {
    if (!this.hasCup) return;
    const clip = this.motion.clip?.name;
    if (clip === 'shake' || clip === 'unveil') return;
    if (this.cupWanted !== this.cupLifted) {
      const cover = this.cupLifted;
      this.cupLifted = Boolean(this.cupWanted);
      if (this.alive && !clip) {
        this.motion.play('unveil', { cover });
        return;
      }
    }
    const x = this.cupLifted ? this.cupAside * HOLD : 0;
    this.cup.position.x += (x - this.cup.position.x) * Math.min(1, step * 9);
    this.cup.position.y = this.tableY + Math.sin(Math.min(1, Math.abs(x - this.cup.position.x) / this.cupAside) * Math.PI) * 0.16;
    this.cup.rotation.z = 0;
  }

  setCardCount(count) {
    this.opponentCardCount = Math.max(0, Math.min(5, Number(count) || 0));
    if (!this.dealing) this.layFan();
  }

  /** Il ventaglio di dorsi. Durante un gesto resta com'è finché le carte non passano di mano. */
  layFan() {
    const throwing = this.motion.clip?.name === 'throw' && !this.motion.clip.grabbed;
    const n = this.alive && !this.dealing ? this.opponentCardCount : 0;
    if (n === this.fanCount || throwing) return;
    this.fanCount = n;
    while (this.cardFan.children.length) removeMeshTree(this.cardFan.children[0]);
    if (n) {
      this.cardFan.add(createHeldCards(`fan${n}`, Array.from({ length: n }, (_, i) => {
        const o = i - (n - 1) / 2;
        return [o * 0.036, -(o * o) * 0.0042, i * 0.0026, -o * 0.15];
      })));
    }
  }

  carryCards(n) {
    if (n === this.packetCount) return;
    this.packetCount = n;
    while (this.packet.children.length) removeMeshTree(this.packet.children[0]);
    if (n) {
      this.packet.add(createHeldCards(`packet${n}`, Array.from({ length: n }, (_, i) => {
        const o = i - (n - 1) / 2;
        return [o * 0.02, 0, -i * 0.003, o * -0.12];
      })));
    }
    if (n) this.layFan();
  }

  /** Dove sono adesso le carte in mano: da lì partono verso il mucchio. */
  packetPosition(out = new THREE.Vector3()) {
    this.packet.updateWorldMatrix(true, false);
    return out.setFromMatrixPosition(this.packet.matrixWorld);
  }

  releaseHeldCards() {
    this.dealing = false;
    this.layFan();
  }

  setLookTarget(yaw, pitch) {
    this.targetYaw = THREE.MathUtils.clamp(yaw, -1.4, 1.4);
    this.targetPitch = THREE.MathUtils.clamp(pitch, -0.4, 0.55);
  }

  setMouthOpen(level) {
    this.mouthLevel = THREE.MathUtils.clamp(level, 0, 1);
  }

  setActiveTurn(flag) {
    this.isActiveTurn = Boolean(flag);
  }

  setAlive(alive) {
    const now = Boolean(alive);
    if (now === this.alive && !(now && this.motion.death)) return;
    this.alive = now;
    if (now) {
      this.motion.reset();
      this.stow();
      this.wearHat();
      this.cupLifted = this.cupWanted = false;
      this.placeCup();
    }
    this.layFan();
  }

  resetActions() {
    this.motion.cut();
    this.motion.idle = null;
    this.stow();
  }

  get rouletteAnim() { return this.motion.clip?.name === 'roulette' ? this.motion.clip : null; }

  get poisonAnim() { return this.motion.clip?.name === 'poison' ? this.motion.clip : null; }

  // ── azioni ────────────────────────────────────────────────────────────────

  act(name, data) {
    if (!this.alive || this.motion.death || this.rouletteAnim || this.poisonAnim) return false;
    this.motion.play(name, data);
    return true;
  }

  triggerCardThrow(count = 1, onRelease = null) {
    return this.act('throw', { count, onRelease });
  }

  triggerDeal(wait = 0) {
    if (this.gameMode !== 'DECK' || !this.alive) return;
    this.dealing = true;
    this.fanCount = -1;
    this.layFan();
    if (!this.act('deal', { wait, onEnd: () => this.releaseHeldCards() })) this.releaseHeldCards();
  }

  /** target: punto del mondo contro cui si punta il dito. */
  triggerAccuse(target = null) {
    let dir = null;
    if (target) {
      tmpV.copy(target);
      this.root.updateWorldMatrix(true, false);
      this.root.worldToLocal(tmpV).setY(0).normalize();
      dir = [tmpV.x, 0, tmpV.z];
    }
    return this.act('accuse', { dir });
  }

  triggerEmote(type) {
    return this.act(type);
  }

  triggerRoulette(fired, onOutcome = null) {
    this.motion.death = null;
    this.motion.play('roulette', { fired: Boolean(fired), onOutcome });
  }

  triggerPoison(fatal, onOutcome = null) {
    this.motion.death = null;
    this.motion.play('poison', { fatal: Boolean(fatal), onOutcome });
  }

  fireRevolver() {
    this.revolver.flashMat.opacity = 1;
    this.puff(0.14);
    this.throwHat();
  }

  throwHat() {
    const hat = this.head.hat;
    if (!hat || this.hatOff) return;
    this.root.updateWorldMatrix(true, true);
    this.root.attach(hat);
    this.hatOff = { v: new THREE.Vector3(-ACT * 0.9, 1.7, 0.35), spin: new THREE.Vector3(2.5, 3, ACT * 5) };
  }

  wearHat() {
    if (!this.hatOff) return;
    this.hatOff = null;
    const hat = this.head.hat;
    this.head.skull.add(hat);
    hat.position.copy(this.hatRest);
    hat.rotation.set(0, 0, 0);
    hat.scale.setScalar(1);
  }

  getHeadWorldPosition(out = new THREE.Vector3()) {
    return this.headGroup.getWorldPosition(out);
  }

  // ── fotogramma ────────────────────────────────────────────────────────────

  update(dt, time) {
    const step = Math.min(dt, 0.1);
    // chi è già dato per morto dal server recita comunque la sua ultima scena
    if (!this.alive && !this.motion.death && !this.rouletteAnim && !this.poisonAnim) {
      this.motion.die(this.gameMode === 'DICE' ? 'poison' : 'shot');
      this.motion.death.t = 5;
    }
    this.motion.update(step, time);
    this.settleCup(step);
    this.revealedDiceGroup.visible = this.hasCup && this.motion.clip?.name !== 'shake';

    for (const item of this.held.values()) {
      const to = item.side ? item.grip : item.home;
      const k = 1 - Math.exp(-step * (item.side ? 26 : 16));
      item.obj.position.lerp(to.p, k);
      item.obj.quaternion.slerp(to.q, k);
    }

    if (this.hatOff) {
      const { v, spin } = this.hatOff;
      const hat = this.head.hat;
      const floor = hat.position.z > 0.36 ? this.tableY + 0.01 : 0.02;
      if (hat.position.y > floor || v.y > 0) {
        v.y -= 6.5 * step;
        hat.position.addScaledVector(v, step);
        hat.rotation.x += spin.x * step;
        hat.rotation.y += spin.y * step;
        hat.rotation.z += spin.z * step;
        if (hat.position.y <= floor) {
          hat.position.y = floor;
          hat.rotation.set(0.05, hat.rotation.y, 0.12);
        }
      }
    }

    this.exhale = Math.max(0, this.exhale - step);
    for (const s of this.smoke) {
      s.phase = (s.phase + step * 0.42) % 1;
      s.sprite.position.set(Math.sin(time * 2.1 + s.phase * 6) * 0.024, 0.02 + s.phase * 0.26, 0.078);
      s.sprite.scale.setScalar(0.038 + s.phase * 0.115);
      s.sprite.material.opacity = this.alive ? (1 - s.phase) * 0.16 : 0;
    }
    for (const s of this.breathSmoke) {
      s.t += step;
      const k = s.t / 1.5;
      if (k < 0 || k > 1 || !s.from) {
        s.sprite.material.opacity = 0;
        continue;
      }
      const out = 1 - (1 - k) ** 2;
      s.sprite.position.set(s.from.x + s.drift[0] * out, s.from.y + s.drift[1] * k * 2, s.from.z + s.drift[2] * out);
      s.sprite.scale.setScalar(s.size * (0.4 + k * 2));
      s.sprite.material.opacity = Math.sin(Math.min(1, k * 4) * Math.PI * 0.5) * (1 - k) * 0.34;
    }
    if (this.emberMat) this.emberMat.emissiveIntensity = 1.9 + Math.sin(time * 2.4) * 0.7 + this.drag * 5;
    this.revolver.flashMat.opacity = Math.max(0, this.revolver.flashMat.opacity - step * 10);
  }
}
