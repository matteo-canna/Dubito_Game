import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CHARACTERS, CHARACTER_VARIANTS } from '../../shared/constants.js';
import {
  getCardBackTexture,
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

// Critically-damped spring scalar for organic, fluid, inertia-driven character animation!
class SpringValue {
  constructor(initial = 0, stiffness = 120, damping = 18) {
    this.value = initial;
    this.velocity = 0;
    this.stiffness = stiffness;
    this.damping = damping;
  }

  reset(val = 0) {
    this.value = val;
    this.velocity = 0;
  }

  step(target, dt) {
    const safeDt = Math.min(dt, 0.04);
    const force = (target - this.value) * this.stiffness;
    const accel = force - this.velocity * this.damping;
    this.velocity += accel * safeDt;
    this.value += this.velocity * safeDt;
    return this.value;
  }
}

function smoothstep01(t) {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}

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
  'poker_table',
  'speakeasy_bar_counter',
  'pub_chair',
  'bar_stool',
  'oak_barrel',
  'revolver',
  'whiskey_bottle',
  'whiskey_glass',
  'ashtray',
  'dice_cup',
  'poison_vial',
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
  const isChar = ['scubby', 'foxy', 'bristle', 'toar'].includes(modelName);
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
    ensureBoxProjectedUVs(mesh.geometry, 1.55);
  } else if (isPbr) {
    ensureBoxProjectedUVs(mesh.geometry, modelName === 'poker_table' ? 0.65 : 0.92);
  }

  for (const m of mats) {
    if (!m || !m.isMeshStandardMaterial) continue;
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
      if (modelName === 'poker_table' && mName.includes('mahogany')) {
        m.color.multiplyScalar(0.76);
      }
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
        m.normalScale = new THREE.Vector2(modelName === 'speakeasy_booth' ? 1.05 : 0.85, modelName === 'speakeasy_booth' ? 1.05 : 0.85);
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

// Exact orbital eye socket coordinates matching our Blender 4.5 boolean-carved skulls!
const SPECIES_RIG = {
  scubby: {
    scale: 1.0,
    shoulderX: 0.205,
    shoulderY: 0.54,
    neckY: 0.635,
    headY: 0.165,
    eyeX: 0.062,
    eyeY: 0.032,
    eyeZ: 0.130,
    eyeRadius: 0.023,
    jawY: -0.068,
    jawZ: 0.065,
    smoker: true,
    eyeliner: false,
    neckColor: 0x35251e
  },
  foxy: {
    scale: 0.95,
    shoulderX: 0.155,
    shoulderY: 0.535,
    neckY: 0.645,
    headY: 0.155,
    eyeX: 0.056,
    eyeY: 0.028,
    eyeZ: 0.118,
    eyeRadius: 0.022,
    jawY: -0.058,
    jawZ: 0.062,
    smoker: false,
    eyeliner: true,
    neckColor: 0xead8c4
  },
  bristle: {
    scale: 1.04,
    shoulderX: 0.22,
    shoulderY: 0.53,
    neckY: 0.64,
    headY: 0.165,
    eyeX: 0.066,
    eyeY: 0.034,
    eyeZ: 0.134,
    eyeRadius: 0.021,
    jawY: -0.062,
    jawZ: 0.068,
    smoker: true,
    eyeliner: false,
    neckColor: 0xc98c82
  },
  toar: {
    scale: 1.10,
    shoulderX: 0.242,
    shoulderY: 0.55,
    neckY: 0.675,
    headY: 0.175,
    eyeX: 0.075,
    eyeY: 0.032,
    eyeZ: 0.130,
    eyeRadius: 0.022,
    jawY: -0.072,
    jawZ: 0.070,
    smoker: false,
    eyeliner: false,
    neckColor: 0x38241c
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
    'poison_vial',
    'scubby',
    'foxy',
    'bristle',
    'toar',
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
    'poker_table',
    'speakeasy_bar_counter',
    'ceiling_fan_noir',
    'speakeasy_door',
    'billiard_lamp',
    'whiskey_cabinet',
    'trophy_stag_head'
  ];

  const noShadowModels = new Set([
    'revolver', 'whiskey_glass', 'whiskey_bottle', 'ashtray', 'cage_lamp', 'dice_cup', 'poison_vial',
    'pub_chair', 'bar_stool', 'oak_barrel', 'wurlitzer_jukebox',
    'wall_sconce', 'beer_tap_tower', 'cash_register', 'side_table',
    'vintage_gramophone', 'wall_clock', 'coat_rack',
    'speakeasy_booth', 'wall_shelf_decor', 'poker_chest',
    'pool_table',
    'wine_rack', 'vintage_slot_machine', 'floor_lamp_noir',
    'poker_table', 'speakeasy_bar_counter', 'ceiling_fan_noir', 'speakeasy_door',
    'billiard_lamp', 'whiskey_cabinet', 'trophy_stag_head'
  ]);

  const baseUrl = (typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL) || './';
  const assetVersion = '20261222d';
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
                  // Only main character Torso & Head cast shadows (table has contactShadow, lamp is above light!)
                  const isChar = ['scubby', 'foxy', 'bristle', 'toar'].includes(name);
                  const castsCharShadow = isChar && (child.name.includes('Torso') || child.name.includes('Head'));
                  child.castShadow = isChar ? castsCharShadow : !noShadowModels.has(name);
                  child.receiveShadow = true;
                  if (child.name.includes('Ember') && child.material) {
                    child.material.emissive = new THREE.Color(0xff3300);
                    child.material.emissiveIntensity = 2.6;
                  }
                  if (child.name.includes('PoisonLiquid') && child.material) {
                    child.material.emissive = new THREE.Color(0x22ff55);
                    child.material.emissiveIntensity = 2.4;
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

export function createDieMesh(faceValue = 1, highlight = false) {
  const geo = new THREE.BoxGeometry(0.046, 0.046, 0.046);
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
  const mesh = new THREE.Mesh(geo, [sideMatA, sideMatB, topMat, sideMatB, sideMatB, sideMatA]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createPoisonVialMesh() {
  const glb = cloneBlenderProp('poison_vial');
  if (glb) return glb;
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.SphereGeometry(0.035, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0x22ff55, emissive: 0x22ff55, emissiveIntensity: 2.0, roughness: 0.15 })
  );
  body.position.y = 0.038;
  g.add(body);
  return g;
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
  flashMesh.position.set(0, 0.02, 0.28);
  group.add(flashMesh);

  // Use a lightweight intensity proxy instead of spawning 7 permanent PBR PointLights in the scene!
  const flashLight = { intensity: 0 };

  return { group, cylinder, flashMesh, flashMat, flashLight };
}

export function createFirstPersonHands(characterId, variantIndex = 0) {
  const spec = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
  const variant = CHARACTER_VARIANTS[(Number(variantIndex) || 0) % CHARACTER_VARIANTS.length] || CHARACTER_VARIANTS[0];
  const group = new THREE.Group();
  const sleeveColor = variant.tintHex ?? spec.jacketColor;
  const furPbr = typeof document !== 'undefined' ? getCharacterFurPbrMaps() : null;
  const clothPbr = typeof document !== 'undefined' ? getTailoredFabricPbrMaps() : null;

  const sleeveMat = new THREE.MeshStandardMaterial({
    color: sleeveColor,
    roughness: 0.86,
    metalness: 0.03,
    map: clothPbr?.map || null,
    normalMap: clothPbr?.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55)
  });
  const furMat = new THREE.MeshStandardMaterial({
    color: spec.furColor,
    roughness: characterId === 'bristle' ? 0.78 : 0.90,
    metalness: 0.01,
    map: furPbr?.map || null,
    normalMap: furPbr?.normalMap || null,
    normalScale: new THREE.Vector2(0.70, 0.70)
  });
  const gloveMat = mat(0x17141a, 0.58, 0.10);
  const goldMat = mat(0xd8a238, 0.22, 0.94);
  const silverMat = mat(0xd8dde6, 0.18, 0.94);
  const inkMat = mat(0x111012, 0.74, 0.04);
  const clawMat = mat(characterId === 'foxy' ? 0x8f1522 : 0x1e1917, characterId === 'foxy' ? 0.22 : 0.42, 0.12);
  const cuffShirtMat = mat(0xc0b4a2, 0.88, 0.02);

  let leftArm = null;
  let rightArm = null;

  // Natural anatomical finger specs: [xOffset, seg1Len, seg2Len, radius, splayYaw, curlPitch]
  const fingerSpecs = [
    [-0.033, 0.030, 0.024, 0.0086, 0.10, 0.42],   // index
    [-0.011, 0.035, 0.026, 0.0090, 0.02, 0.46],   // middle (longest)
    [0.011, 0.032, 0.024, 0.0086, -0.04, 0.48],   // ring
    [0.031, 0.024, 0.019, 0.0074, -0.14, 0.52]    // pinky (shorter & slightly splayed)
  ];

  for (const side of [-1, 1]) {
    const armGroup = new THREE.Group();
    // Framed cleanly at lower-left & lower-right table edges so 3D cards & HUD stay 100% unobstructed
    armGroup.position.set(side * 0.42, 0.84, 0.56);
    armGroup.rotation.set(-0.28, side * -0.52, side * 0.24);

    const foreMat = characterId === 'foxy' ? gloveMat : furMat;
    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, 0.44, 12), foreMat);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, -0.18);
    armGroup.add(forearm);

    if (characterId === 'toar') {
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.062, 0.24, 10), sleeveMat);
      sleeve.rotation.x = Math.PI / 2;
      sleeve.position.set(0, 0, -0.26);
      armGroup.add(sleeve);
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.046, 0.011, 6, 14), inkMat);
      cuff.position.set(0, 0, -0.02);
      armGroup.add(cuff);
    } else if (characterId === 'bristle') {
      const rolledCuff = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.058, 0.14, 12), cuffShirtMat);
      rolledCuff.rotation.x = Math.PI / 2;
      rolledCuff.position.set(0, 0, -0.18);
      armGroup.add(rolledCuff);
    } else if (characterId === 'scubby') {
      for (const tz of [-0.14, -0.08]) {
        const tat = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0055, 6, 14), inkMat);
        tat.position.set(0, 0, tz);
        armGroup.add(tat);
      }
      if (side === -1) {
        const watchBand = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.0085, 6, 14), goldMat);
        watchBand.position.set(0, 0, -0.018);
        armGroup.add(watchBand);
        const watchFace = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.008, 12), goldMat);
        watchFace.position.set(0, 0.048, -0.018);
        armGroup.add(watchFace);
      }
    } else if (characterId === 'foxy') {
      for (const bz of [-0.03, -0.056]) {
        const bangle = new THREE.Mesh(new THREE.TorusGeometry(0.043, 0.0045, 6, 14), silverMat);
        bangle.position.set(0, 0, bz);
        armGroup.add(bangle);
      }
    }

    // Sculpted metacarpal palm & wrist taper
    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.051, 12, 10), foreMat);
    palm.scale.set(1.06, 0.62, 1.24);
    palm.position.set(0, 0.008, 0.075);
    armGroup.add(palm);

    // 4 anatomically proportioned, 2-segment curved fingers + knuckles + claws/nails!
    const fingerMat = characterId === 'foxy' ? gloveMat : foreMat;
    for (let fi = 0; fi < fingerSpecs.length; fi++) {
      const [rawX, l1, l2, rad, splay, curl] = fingerSpecs[fi];
      const fx = side < 0 ? rawX : -rawX; // mirror pinky/index anatomically for left & right hand!
      const fPivot = new THREE.Group();
      fPivot.position.set(fx, 0.014, 0.125);
      fPivot.rotation.set(0.18, side < 0 ? splay : -splay, 0);

      // Sculpted knuckle bump
      const knuckle = new THREE.Mesh(new THREE.SphereGeometry(rad * 1.12, 8, 6), fingerMat);
      fPivot.add(knuckle);

      // Proximal phalanx
      const seg1 = new THREE.Mesh(new THREE.CapsuleGeometry(rad, l1, 4, 6), fingerMat);
      seg1.rotation.x = Math.PI / 2;
      seg1.position.set(0, -0.002, l1 * 0.55);
      fPivot.add(seg1);

      // Distal curved phalanx
      const tipPivot = new THREE.Group();
      tipPivot.position.set(0, -0.004, l1 * 1.05);
      tipPivot.rotation.x = curl;
      const seg2 = new THREE.Mesh(new THREE.CapsuleGeometry(rad * 0.88, l2, 4, 6), fingerMat);
      seg2.rotation.x = Math.PI / 2;
      seg2.position.set(0, 0, l2 * 0.5);
      tipPivot.add(seg2);

      // Species-authentic nail / claw at fingertip
      const nail = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.62, 0.014, 6), clawMat);
      nail.rotation.x = Math.PI / 2 + 0.25;
      nail.position.set(0, 0.003, l2 + 0.006);
      tipPivot.add(nail);

      fPivot.add(tipPivot);

      if (fi === 2 && (characterId === 'scubby' || characterId === 'toar')) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rad * 1.18, 0.0032, 6, 10), goldMat);
        ring.position.set(0, 0, l1 * 0.42);
        fPivot.add(ring);
      }
      armGroup.add(fPivot);
    }

    // Opposable 2-segment thumb resting naturally toward center
    const thumbPivot = new THREE.Group();
    thumbPivot.position.set(-side * 0.044, 0.012, 0.088);
    thumbPivot.rotation.set(0.26, -side * 0.42, side * 0.48);
    const thumb1 = new THREE.Mesh(new THREE.CapsuleGeometry(0.011, 0.032, 4, 6), fingerMat);
    thumb1.rotation.x = Math.PI / 2;
    thumb1.position.set(0, 0, 0.018);
    thumbPivot.add(thumb1);
    const thumbNail = new THREE.Mesh(new THREE.ConeGeometry(0.0065, 0.012, 6), clawMat);
    thumbNail.rotation.x = Math.PI / 2 + 0.2;
    thumbNail.position.set(0, 0.003, 0.040);
    thumbPivot.add(thumbNail);
    armGroup.add(thumbPivot);

    // Batch all finger segments, knuckles, claws & jewelry inside each arm by shared material (~45 draw calls -> ~6!)
    armGroup.updateMatrixWorld(true);
    const invArm = new THREE.Matrix4().copy(armGroup.matrixWorld).invert();
    const armBuckets = new Map();
    armGroup.traverse((child) => {
      if (!child.isMesh || !child.geometry || Array.isArray(child.material)) return;
      const rel = new THREE.Matrix4().multiplyMatrices(invArm, child.matrixWorld);
      let g = child.geometry.clone();
      g.applyMatrix4(rel);
      if (g.index) g = g.toNonIndexed();
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') g.deleteAttribute(attr);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      if (!armBuckets.has(child.material)) armBuckets.set(child.material, []);
      armBuckets.get(child.material).push(g);
    });
    while (armGroup.children.length) armGroup.remove(armGroup.children[0]);
    for (const [m, geos] of armBuckets.entries()) {
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      if (merged) {
        if (geos.length > 1) for (const g of geos) g.dispose();
        armGroup.add(new THREE.Mesh(merged, m));
      } else {
        for (const g of geos) armGroup.add(new THREE.Mesh(g, m));
      }
    }

    if (side === -1) leftArm = armGroup;
    else rightArm = armGroup;

    group.add(armGroup);
  }

  group.userData = {
    leftArm,
    rightArm,
    leftBasePos: leftArm.position.clone(),
    rightBasePos: rightArm.position.clone(),
    leftBaseRot: leftArm.rotation.clone(),
    rightBaseRot: rightArm.rotation.clone()
  };
  return group;
}

export function createBackgroundPatron(seed = 0) {
  const group = new THREE.Group();
  const coatColors = [0x1c191b, 0x2a1a18, 0x161d24];
  const skinColors = [0x5a4434, 0x4e3932, 0x42362f];
  const coatMat = mat(coatColors[seed % coatColors.length], 0.84, 0.06);
  const lapelMat = mat(0x110e0e, 0.72, 0.08);
  const shirtMat = mat(0xcbc0ae, 0.82);
  const headMat = mat(skinColors[seed % skinColors.length], 0.86, 0.02);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.16, 0.56, 10), coatMat);
  torso.position.y = 0.78;
  group.add(torso);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.21, 10, 8), coatMat);
  shoulders.scale.set(1.15, 0.52, 0.75);
  shoulders.position.set(0, 1.02, 0);
  group.add(shoulders);

  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.18, 0.04), shirtMat);
  collar.position.set(0, 0.96, 0.155);
  group.add(collar);

  const tie = new THREE.Mesh(new THREE.BoxGeometry(0.032, 0.16, 0.045), lapelMat);
  tie.position.set(0, 0.95, 0.16);
  group.add(tie);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.132, 12, 10), headMat);
  head.scale.set(0.92, 1.08, 1.0);
  head.position.set(0, 1.20, 0.02);
  group.add(head);

  const hatMat = mat(0x141212, 0.78);
  const bandMat = mat(0x7c2d12, 0.6);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.018, 14), hatMat);
  brim.position.set(0, 1.29, 0.02);
  brim.rotation.x = 0.08;
  group.add(brim);
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.115, 0.135, 0.11, 12), hatMat);
  crown.position.set(0, 1.35, 0.02);
  group.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.135, 0.022, 12), bandMat);
  band.position.set(0, 1.305, 0.02);
  group.add(band);

  const armPivot = new THREE.Group();
  armPivot.position.set(0.20, 0.98, 0.06);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.038, 0.38, 8), coatMat);
  arm.rotation.x = -1.0;
  arm.position.set(0, -0.1, 0.16);
  armPivot.add(arm);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.088, 8), mat(0xd99038, 0.22, 0.12));
  mug.position.set(0, -0.14, 0.34);
  armPivot.add(mug);
  group.add(armPivot);

  return { group, head, armPivot, phase: seed * 2.1 };
}

export function createBartender() {
  const group = new THREE.Group();
  const vestMat = mat(0x2d1114, 0.74, 0.1);
  const shirtMat = mat(0xd8cebc, 0.82);
  const tieMat = mat(0x110c0c, 0.6);
  const headMat = mat(0x5a4436, 0.84);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.65, 12), vestMat);
  torso.position.y = 1.15;
  group.add(torso);

  const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.23, 12, 8), shirtMat);
  shoulders.scale.set(1.15, 0.45, 0.72);
  shoulders.position.set(0, 1.44, 0);
  group.add(shoulders);

  const bowtie = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.032, 0.03), tieMat);
  bowtie.position.set(0, 1.46, 0.16);
  group.add(bowtie);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.145, 14, 10), headMat);
  head.scale.set(0.92, 1.06, 1.0);
  head.position.set(0, 1.63, 0);
  group.add(head);

  // Classic speakeasy mustache & dark hair
  const hairMat = mat(0x1a1412, 0.85);
  const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.148, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.48), hairMat);
  hairCap.position.set(0, 1.66, -0.01);
  group.add(hairCap);
  const stache = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.025, 0.03), hairMat);
  stache.position.set(0, 1.58, 0.135);
  group.add(stache);

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xe6a64c });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 6), eyeMat);
    e.position.set(s * 0.052, 1.64, 0.132);
    group.add(e);
  }

  const wipeArm = new THREE.Group();
  wipeArm.position.set(0.22, 1.36, 0.08);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.042, 0.42, 8), shirtMat);
  sleeve.rotation.x = -0.9;
  sleeve.position.set(0, -0.12, 0.18);
  wipeArm.add(sleeve);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.08, 0.08), mat(0xefe6d4, 0.9));
  cloth.position.set(-0.08, -0.18, 0.35);
  wipeArm.add(cloth);
  group.add(wipeArm);

  return { group, head, wipeArm };
}

export class CharacterAvatar {
  constructor(characterId, playerName, variantIndex = 0) {
    this.characterId = characterId;
    this.playerName = playerName;
    this.variantIndex = Number(variantIndex) || 0;
    this.variant = CHARACTER_VARIANTS[this.variantIndex % CHARACTER_VARIANTS.length] || CHARACTER_VARIANTS[0];
    this.spec = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
    this.rig = SPECIES_RIG[characterId] || SPECIES_RIG.scubby;

    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    // Procedural animation states
    this.targetYaw = 0;
    this.targetPitch = 0;
    this.currentYaw = 0;
    this.currentPitch = 0;
    this.mouthLevel = 0;
    this.idlePhase = Math.random() * Math.PI * 2;
    this.alive = true;
    this.deathProgress = 0;
    this.deathSide = Math.random() > 0.5 ? 1 : -1;

    // Realistic half-lidded eyes + natural double-blinking + saccadic pupil tracking + expressive 3D eyebrows!
    this.eyelids = [];
    this.brows = [];
    this.pupils = [];
    this.nextBlinkAt = 1.4 + Math.random() * 2.8;
    this.blinkPhase = 0;
    this.pendingDoubleBlink = false;

    // Autonomous organic micro-gaze saccades (glancing down at cards, sizing up rivals)
    this.microGazeYaw = 0;
    this.microGazePitch = 0;
    this.nextMicroGazeAt = 1.2 + Math.random() * 2.4;
    this.isActiveTurn = false;

    // Critically-damped spring rig for silky-smooth, weighty, lifelike motion (zero robotic snaps!)
    this.spHeadYaw = new SpringValue(0, 95, 16);
    this.spHeadPitch = new SpringValue(0, 105, 17);
    this.spHeadRoll = new SpringValue(0, 80, 15);
    this.spTorsoLean = new SpringValue(0.055, 65, 13);
    this.spTorsoTwist = new SpringValue(0, 62, 13);
    this.spTorsoSway = new SpringValue(0, 52, 12);
    this.spLeftArmX = new SpringValue(0, 95, 16);
    this.spLeftArmY = new SpringValue(0, 95, 16);
    this.spLeftArmZ = new SpringValue(0, 95, 16);
    this.spRightArmX = new SpringValue(0, 110, 17);
    this.spRightArmY = new SpringValue(0, 110, 17);
    this.spRightArmZ = new SpringValue(0, 110, 17);
    this.spJaw = new SpringValue(0, 180, 20);
    this.spLid = new SpringValue(-0.42, 210, 22);
    this.recoilImpulse = 0;

    // Cigarette ember & smoke
    this.emberMat = null;
    this.cigSmokeSprites = [];

    // Opponent held cards
    this.opponentCardCount = -1;
    this.opponentCardsGroup = null;

    // Blender sculpted slots
    this.chairSlot = null;
    this.torsoSlot = null;
    this.headSlot = null;
    this.jawSlot = null;
    this.leftArmSlot = null;
    this.rightArmSlot = null;
    this.hasBlenderMesh = false;

    // Action timers
    this.cardThrowAnim = 0;
    this.accuseAnim = 0;
    this.suspicionAnim = 0;
    this.emoteAnim = null;
    this.rouletteAnim = null;
    this.poisonAnim = null;
    this.gameMode = 'DECK';
    this.cupLifted = false;
    this.poisonDrunk = 0;

    this.buildMesh();
  }

  buildMesh() {
    const { furColor, snoutColor, jacketColor, eyeColor } = this.spec;
    const rig = this.rig;
    const furMat = mat(furColor, 0.84, 0.02);
    const snoutMat = mat(snoutColor, 0.78, 0.03);
    const jacketMat = mat(jacketColor, 0.68, 0.08);
    const darkLinerMat = mat(0x09080a, 0.3, 0.15);

    // Photorealistic corneal eye materials: warm veined sclera + radial fibrous iris texture with dual specular catchlights!
    const scleraMat = new THREE.MeshStandardMaterial({ color: 0xddd2c2, roughness: 0.10, metalness: 0.04, envMapIntensity: 1.5 });
    const irisTex = typeof document !== 'undefined' ? getIrisTexture(eyeColor) : null;
    const irisMat = new THREE.MeshStandardMaterial({
      map: irisTex || null,
      color: irisTex ? 0xffffff : eyeColor,
      emissive: eyeColor,
      emissiveIntensity: 0.14,
      roughness: 0.06,
      metalness: 0.08,
      envMapIntensity: 1.8
    });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x030303, roughness: 0.04 });

    // Speakeasy wooden chair slot (swaps cleanly to curved Blender pub_chair.glb!)
    this.chairSlot = new THREE.Group();
    this.chairSlot.position.z = -0.07;
    this.root.add(this.chairSlot);
    this.mountPubChair();

    // Body pivot at waist height (y = 0.50), scaled cleanly by species stature!
    this.bodyPivot.position.set(0, 0.50, -0.02);
    this.bodyPivot.scale.setScalar(rig.scale);

    // Sculpted Blender Torso Slot
    this.torsoSlot = new THREE.Group();
    this.bodyPivot.add(this.torsoSlot);

    // Subtle organic neck cylinder connecting Torso to Head cleanly during stretch/turn
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, rig.neckY, 0.01);
    this.bodyPivot.add(this.neckPivot);

    const neckRad = this.characterId === 'foxy' ? 0.056 : this.characterId === 'toar' ? 0.105 : 0.084;
    const neckMat = mat(rig.neckColor ?? furColor, 0.84, 0.02);
    this.neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(neckRad * 0.9, neckRad, 0.15, 12), neckMat);
    this.neckMesh.position.set(0, 0.065, 0);
    this.neckPivot.add(this.neckMesh);

    // Sculpted Head Group
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, rig.headY, 0.01);
    this.neckPivot.add(this.headGroup);

    this.headSlot = new THREE.Group();
    this.headGroup.add(this.headSlot);

    // Realistic Half-Lidded Menacing Noir Eyes tucked deep inside carved Blender sockets!
    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * rig.eyeX, rig.eyeY, rig.eyeZ);
      this.headGroup.add(eyeGroup);

      const r = rig.eyeRadius;
      // Eyeball sclera
      const eyeball = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 12), scleraMat);
      eyeGroup.add(eyeball);

      // Independent curved corneal iris cap with 1:1 planar circular UVs bowed flush onto eyeball (zero clipping & sharp radial fibers!)
      const pupilPivot = new THREE.Group();
      if (irisTex) {
        const irisGeo = new THREE.CircleGeometry(r * 0.62, 22);
        const posAttr = irisGeo.attributes.position;
        for (let vi = 0; vi < posAttr.count; vi++) {
          const vx = posAttr.getX(vi);
          const vy = posAttr.getY(vi);
          const vz = Math.sqrt(Math.max(0.00001, r * r - vx * vx - vy * vy)) + 0.0014;
          posAttr.setZ(vi, vz);
        }
        irisGeo.computeVertexNormals();
        const iris = new THREE.Mesh(irisGeo, irisMat);
        pupilPivot.add(iris);
      } else {
        const iris = new THREE.Mesh(new THREE.SphereGeometry(r * 0.58, 12, 10), irisMat);
        iris.position.z = r * 0.62;
        iris.scale.set(1, 1, 0.45);
        pupilPivot.add(iris);

        const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.30, 10, 8), pupilMat);
        pupil.position.z = r * 0.86;
        pupil.scale.set(1, 1, 0.35);
        pupilPivot.add(pupil);

        const glint = new THREE.Mesh(
          new THREE.SphereGeometry(r * 0.12, 6, 6),
          new THREE.MeshBasicMaterial({ color: 0xfff5e0 })
        );
        glint.position.set(r * 0.22, r * 0.24, r * 0.92);
        pupilPivot.add(glint);
      }

      eyeGroup.add(pupilPivot);
      this.pupils.push(pupilPivot);

      // Recessed orbital shadow rim around ALL characters' eye sockets for deep noir realism
      const orbitShadow = new THREE.Mesh(
        new THREE.TorusGeometry(r * 1.07, r * 0.18, 6, 14),
        rig.eyeliner ? darkLinerMat : mat(0x1e1410, 0.88, 0.02)
      );
      orbitShadow.position.z = r * 0.06;
      eyeGroup.add(orbitShadow);

      // Dark upper lash / gothic eyeliner rim (gives Foxy extra sharp noir definition!)
      if (rig.eyeliner) {
        const liner = new THREE.Mesh(new THREE.TorusGeometry(r * 1.09, 0.0038, 6, 14, Math.PI * 1.15), darkLinerMat);
        liner.position.z = r * 0.16;
        liner.rotation.z = side === 1 ? -0.15 : -0.35;
        eyeGroup.add(liner);
      }

      // Heavy half-lidded upper eyelid (rests at -0.42 rad = weary/menacing Liar's Bar stare!)
      const lid = new THREE.Mesh(
        new THREE.SphereGeometry(r * 1.14, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.58),
        rig.eyeliner ? darkLinerMat : furMat
      );
      lid.rotation.x = -0.42;
      eyeGroup.add(lid);
      this.eyelids.push(lid);

      // Subtle lower eyelid rim for deep socket realism
      const lowerLid = new THREE.Mesh(
        new THREE.SphereGeometry(r * 1.10, 10, 6, 0, Math.PI * 2, Math.PI * 0.72, Math.PI * 0.28),
        furMat
      );
      lowerLid.rotation.x = 0.22;
      eyeGroup.add(lowerLid);

      // Expressive articulated 3D eyebrow ridge (furrows when accusing, raises during Roulette panic!)
      const browPivot = new THREE.Group();
      browPivot.position.set(0, r * 1.38, r * 0.42);
      const browMat = this.characterId === 'scubby' ? snoutMat : this.characterId === 'bristle' ? darkLinerMat : furMat;
      const browBar = new THREE.Mesh(
        new THREE.CapsuleGeometry(r * 0.22, r * 1.55, 4, 6),
        browMat
      );
      browBar.rotation.z = Math.PI / 2;
      browPivot.add(browBar);
      browPivot.rotation.z = side * -0.18;
      eyeGroup.add(browPivot);
      this.brows.push({ pivot: browPivot, side, baseY: r * 1.38 });
    }

    // Articulated Jaw Pivot + Sculpted Blender JawMesh slot
    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, rig.jawY, rig.jawZ);
    this.headGroup.add(this.jawPivot);

    this.jawSlot = new THREE.Group();
    this.jawPivot.add(this.jawSlot);

    // Lit cigarette tucked cleanly in corner of mouth for Scubby & Bristle
    if (rig.smoker) {
      const cigGroup = new THREE.Group();
      cigGroup.position.set(0.048, -0.008, 0.13);
      cigGroup.rotation.set(0.14, 0.36, -0.1);

      const cigBody = new THREE.Mesh(new THREE.CylinderGeometry(0.0045, 0.0045, 0.078, 8), mat(0xf0eadc, 0.85));
      cigBody.rotation.x = Math.PI / 2;
      cigBody.position.z = 0.038;
      cigGroup.add(cigBody);

      this.emberMat = new THREE.MeshStandardMaterial({
        color: 0xff3b00,
        emissive: 0xff3b00,
        emissiveIntensity: 2.4,
        roughness: 0.4
      });
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0056, 8, 8), this.emberMat);
      ember.position.z = 0.078;
      cigGroup.add(ember);

      if (!smokeTexCache) smokeTexCache = createSmokeCloudTexture();
      for (let s = 0; s < 2; s++) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: smokeTexCache,
            transparent: true,
            opacity: 0.14,
            depthWrite: false,
            color: 0xdad0c5
          })
        );
        sp.position.set(0, 0.03 + s * 0.12, 0.078);
        sp.scale.set(0.08, 0.08, 1);
        cigGroup.add(sp);
        this.cigSmokeSprites.push({ sprite: sp, phase: s * 0.5 });
      }
      this.jawPivot.add(cigGroup);
    }

    // LEFT ARM PIVOT (sculpted Blender LeftArmMesh + real 3D opponent card fan!)
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-rig.shoulderX, rig.shoulderY, 0.0);
    this.bodyPivot.add(this.leftArmPivot);

    this.leftArmSlot = new THREE.Group();
    this.leftArmPivot.add(this.leftArmSlot);

    this.opponentCardsGroup = new THREE.Group();
    this.opponentCardsGroup.position.set(0.04, -0.16, 0.44);
    this.opponentCardsGroup.rotation.set(0.18, -0.15, 0.05);
    this.leftArmPivot.add(this.opponentCardsGroup);

    // RIGHT ARM PIVOT (sculpted Blender RightArmMesh + revolver + poison vial!)
    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(rig.shoulderX, rig.shoulderY, 0.0);
    this.bodyPivot.add(this.rightArmPivot);

    this.rightArmSlot = new THREE.Group();
    this.rightArmPivot.add(this.rightArmSlot);

    this.revolver = createRevolverMesh();
    this.revolver.group.position.set(-0.03, -0.21, 0.44);
    this.revolver.group.rotation.set(0.15, -0.35, 0);
    this.revolver.group.visible = false;
    this.rightArmPivot.add(this.revolver.group);

    this.handPoisonVial = createPoisonVialMesh();
    this.handPoisonVial.position.set(-0.03, -0.22, 0.42);
    this.handPoisonVial.visible = false;
    this.rightArmPivot.add(this.handPoisonVial);

    // Mount all 5 sculpted Blender character meshes!
    this.applyBlenderCharacterMesh(furMat, snoutMat, jacketMat);

    // Table revolver prop (DECK mode)
    this.tableRevolver = createRevolverMesh();
    this.tableRevolver.group.position.set(0.32, 0.775, 0.66);
    this.tableRevolver.group.rotation.set(0, 0.85, Math.PI / 2);
    this.tableRevolver.group.scale.setScalar(0.88);
    this.root.add(this.tableRevolver.group);

    // DICE MODE props: Leather Dice Cup + 2 Glowing Green Poison Vials + Revealed Dice
    this.dicePropsGroup = new THREE.Group();
    this.dicePropsGroup.visible = false;
    this.root.add(this.dicePropsGroup);

    this.tableCupPivot = new THREE.Group();
    this.tableCupPivot.position.set(0.0, 0.762, 0.68);
    this.tableCupMesh = createDiceCupMesh();
    this.tableCupPivot.add(this.tableCupMesh);
    this.dicePropsGroup.add(this.tableCupPivot);

    this.revealedDiceGroup = new THREE.Group();
    this.revealedDiceGroup.position.set(0.0, 0.784, 0.68);
    this.dicePropsGroup.add(this.revealedDiceGroup);

    this.poisonVials = [];
    for (let v = 0; v < 2; v++) {
      const vial = createPoisonVialMesh();
      vial.position.set(0.24 + v * 0.095, 0.762, 0.64);
      this.dicePropsGroup.add(vial);
      this.poisonVials.push(vial);
    }
  }

  applyBlenderCharacterMesh(furMat, snoutMat, jacketMat) {
    const glb = cloneBlenderProp(this.characterId);
    for (const slot of [this.torsoSlot, this.headSlot, this.jawSlot, this.leftArmSlot, this.rightArmSlot]) {
      while (slot.children.length) slot.remove(slot.children[0]);
    }

    if (glb) {
      this.hasBlenderMesh = true;
      const torsoObj = glb.getObjectByName('TorsoMesh');
      const headObj = glb.getObjectByName('HeadMesh');
      const jawObj = glb.getObjectByName('JawMesh');
      const leftArmObj = glb.getObjectByName('LeftArmMesh');
      const rightArmObj = glb.getObjectByName('RightArmMesh');

      if (torsoObj) this.torsoSlot.add(torsoObj);
      if (headObj) this.headSlot.add(headObj);
      if (jawObj) this.jawSlot.add(jawObj);
      if (leftArmObj) this.leftArmSlot.add(leftArmObj);
      if (rightArmObj) this.rightArmSlot.add(rightArmObj);

      this.applyStyleVariantTint();
      return;
    }

    // Minimal placeholder only while .glb is loading
    const torso = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.18, 0.58, 12),
      this.variant.tintHex ? mat(this.variant.tintHex, 0.62, 0.12) : (jacketMat || mat(0x181818))
    );
    torso.position.y = 0.32;
    this.torsoSlot.add(torso);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), furMat || mat(0x664433));
    this.headSlot.add(cranium);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.04, 0.12), snoutMat || mat(0x886644));
    jaw.position.set(0, -0.01, 0.07);
    this.jawSlot.add(jaw);
  }

  applyStyleVariantTint() {
    if (!this.variant || this.variantIndex <= 0 || !this.variant.tintHex) return;
    const tint = new THREE.Color(this.variant.tintHex);
    const accent = new THREE.Color(this.variant.accentHex);

    const tintSlot = (slot, strength) => {
      if (!slot) return;
      slot.traverse((child) => {
        if (!child.isMesh || !child.material) return;
        const origMats = Array.isArray(child.material) ? child.material : [child.material];
        const cloned = origMats.map((m) => {
          const nm = m.clone();
          if (nm.color) {
            nm.color.lerp(tint, strength);
          }
          return nm;
        });
        child.material = Array.isArray(child.material) ? cloned : cloned[0];
      });
    };

    tintSlot(this.torsoSlot, 0.52);
    tintSlot(this.leftArmSlot, 0.38);
    tintSlot(this.rightArmSlot, 0.38);

    // Subtle bespoke Art Deco lapel pocket-square / crest pin so variant identity reads clearly across the table
    const pin = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.024, 0),
      new THREE.MeshStandardMaterial({
        color: accent,
        emissive: accent,
        emissiveIntensity: 0.45,
        roughness: 0.22,
        metalness: 0.85
      })
    );
    pin.position.set(-0.095, this.rig.shoulderY - 0.05, 0.165);
    pin.scale.set(1.0, 1.35, 0.45);
    this.torsoSlot.add(pin);
  }

  setShadowCasting(enabled) {
    const allow = Boolean(enabled);
    for (const slot of [this.torsoSlot, this.headSlot]) {
      if (!slot) continue;
      slot.traverse((c) => {
        if (c.isMesh) c.castShadow = allow;
      });
    }
  }

  mountPubChair() {
    if (!this.chairSlot) return;
    while (this.chairSlot.children.length) this.chairSlot.remove(this.chairSlot.children[0]);
    const glbChair = cloneBlenderProp('pub_chair');
    if (glbChair) {
      this.chairSlot.add(glbChair);
      return;
    }
    const chairWood = mat(0x28150c, 0.68, 0.06);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.52), chairWood);
    seat.position.set(0, 0.48, -0.05);
    this.chairSlot.add(seat);
  }

  refreshBlenderAssets() {
    if (!this.hasBlenderMesh) {
      this.applyBlenderCharacterMesh();
    }
    this.mountPubChair();

    const wasHandVis = this.revolver.group.visible;
    const wasTableVis = this.tableRevolver.group.visible;
    this.rightArmPivot.remove(this.revolver.group);
    this.revolver = createRevolverMesh();
    this.revolver.group.position.set(-0.03, -0.21, 0.44);
    this.revolver.group.rotation.set(0.15, -0.35, 0);
    this.revolver.group.visible = wasHandVis;
    this.rightArmPivot.add(this.revolver.group);

    this.root.remove(this.tableRevolver.group);
    this.tableRevolver = createRevolverMesh();
    this.tableRevolver.group.position.set(0.32, 0.775, 0.66);
    this.tableRevolver.group.rotation.set(0, 0.85, Math.PI / 2);
    this.tableRevolver.group.scale.setScalar(0.88);
    this.tableRevolver.group.visible = this.gameMode === 'DECK' && wasTableVis;
    this.root.add(this.tableRevolver.group);

    while (this.tableCupPivot.children.length) this.tableCupPivot.remove(this.tableCupPivot.children[0]);
    this.tableCupMesh = createDiceCupMesh();
    this.tableCupPivot.add(this.tableCupMesh);

    for (const v of this.poisonVials) this.dicePropsGroup.remove(v);
    this.poisonVials = [];
    for (let i = 0; i < 2; i++) {
      const vial = createPoisonVialMesh();
      vial.position.set(0.24 + i * 0.095, 0.762, 0.64);
      vial.visible = i >= this.poisonDrunk;
      this.dicePropsGroup.add(vial);
      this.poisonVials.push(vial);
    }

    this.rightArmPivot.remove(this.handPoisonVial);
    this.handPoisonVial = createPoisonVialMesh();
    this.handPoisonVial.position.set(-0.03, -0.22, 0.42);
    this.handPoisonVial.visible = false;
    this.rightArmPivot.add(this.handPoisonVial);
  }

  setGameMode(mode, poisonDrunk = 0) {
    this.gameMode = mode === 'DICE' ? 'DICE' : 'DECK';
    this.poisonDrunk = Number(poisonDrunk) || 0;
    const isDice = this.gameMode === 'DICE';
    this.tableRevolver.group.visible = !isDice && this.alive && !this.rouletteAnim;
    this.dicePropsGroup.visible = isDice;
    if (isDice) {
      this.setCardCount(0);
      this.poisonVials.forEach((v, idx) => {
        v.visible = idx >= this.poisonDrunk;
      });
    }
  }

  setRevealedDice(diceList, targetFace = null) {
    while (this.revealedDiceGroup.children.length) {
      this.revealedDiceGroup.remove(this.revealedDiceGroup.children[0]);
    }
    if (!diceList || diceList.length === 0) {
      this.cupLifted = false;
      return;
    }
    this.cupLifted = true;
    const offsets = [
      [-0.065, -0.035],
      [0.0, -0.042],
      [0.065, -0.035],
      [-0.036, 0.038],
      [0.038, 0.038]
    ];
    diceList.forEach((val, i) => {
      const isMatch = targetFace != null && (val === targetFace || (targetFace !== 1 && val === 1));
      const die = createDieMesh(val, isMatch);
      const [ox, oz] = offsets[i % offsets.length];
      die.position.set(ox, 0, oz);
      die.rotation.y = (i * 0.7) % Math.PI;
      this.revealedDiceGroup.add(die);
    });
  }

  setCardCount(count) {
    const n = Math.max(0, Math.min(5, Number(count) || 0));
    if (n === this.opponentCardCount) return;
    this.opponentCardCount = n;

    while (this.opponentCardsGroup.children.length > 0) {
      this.opponentCardsGroup.remove(this.opponentCardsGroup.children[0]);
    }
    if (n === 0 || !this.alive) return;

    const backMat = new THREE.MeshStandardMaterial({
      map: getCardBackTexture(),
      roughness: 0.55,
      metalness: 0.08
    });
    const cardGeo = new THREE.BoxGeometry(0.11, 0.155, 0.004);

    for (let i = 0; i < n; i++) {
      const offset = i - (n - 1) / 2;
      const card = new THREE.Mesh(cardGeo, backMat);
      card.position.set(offset * 0.04, Math.abs(offset) * -0.006, offset * 0.006);
      card.rotation.z = -offset * 0.16;
      card.castShadow = false;
      this.opponentCardsGroup.add(card);
    }
  }

  setLookTarget(yaw, pitch) {
    this.targetYaw = THREE.MathUtils.clamp(yaw, -1.65, 1.65);
    this.targetPitch = THREE.MathUtils.clamp(pitch, -0.55, 0.65);
  }

  setMouthOpen(level) {
    this.mouthLevel = THREE.MathUtils.clamp(level, 0, 1);
  }

  setActiveTurn(flag) {
    this.isActiveTurn = Boolean(flag);
  }

  setAlive(alive) {
    this.alive = Boolean(alive);
    if (this.alive) {
      this.deathProgress = 0;
      this.rouletteAnim = null;
      this.poisonAnim = null;
      this.recoilImpulse = 0;
      this.spHeadYaw.reset(0);
      this.spHeadPitch.reset(0);
      this.spHeadRoll.reset(0);
      this.spTorsoLean.reset(0.055);
      this.spTorsoTwist.reset(0);
      this.spTorsoSway.reset(0);
      this.spLeftArmX.reset(0);
      this.spLeftArmY.reset(0);
      this.spLeftArmZ.reset(0);
      this.spRightArmX.reset(0);
      this.spRightArmY.reset(0);
      this.spRightArmZ.reset(0);
      this.spJaw.reset(0);
      this.spLid.reset(-0.42);
      this.bodyPivot.rotation.set(0, 0, 0);
      this.bodyPivot.position.set(0, 0.50, -0.02);
      this.revolver.group.visible = false;
      this.handPoisonVial.visible = false;
      this.tableRevolver.group.visible = this.gameMode === 'DECK';
    } else {
      this.setCardCount(0);
    }
  }

  resetActions() {
    this.cardThrowAnim = 0;
    this.accuseAnim = 0;
    this.suspicionAnim = 0;
    this.emoteAnim = null;
    this.rouletteAnim = null;
    this.poisonAnim = null;
    this.revolver.group.visible = false;
    this.handPoisonVial.visible = false;
    this.tableRevolver.group.visible = this.gameMode === 'DECK' && this.alive;
  }

  triggerCardThrow() {
    this.cardThrowAnim = 1.0;
  }

  triggerAccuse() {
    this.accuseAnim = 1.0;
  }

  triggerSuspiciousGlance() {
    if (!this.alive || this.rouletteAnim || this.poisonAnim) return;
    this.suspicionAnim = 1.25;
  }

  triggerEmote(type) {
    this.emoteAnim = {
      type,
      elapsed: 0,
      duration: type === 'LAUGH' ? 1.5 : type === 'SWEAT' ? 1.6 : 1.15
    };
  }

  triggerRoulette(fired, onTriggerPull = null) {
    this.rouletteAnim = {
      elapsed: 0,
      fired: Boolean(fired),
      pulled: false,
      pickedUp: false,
      onTriggerPull
    };
  }

  triggerPoison(fatal, onDrink = null) {
    this.poisonAnim = {
      elapsed: 0,
      fatal: Boolean(fatal),
      drank: false,
      onDrink
    };
  }

  getHeadWorldPosition(out = new THREE.Vector3()) {
    return this.headGroup.getWorldPosition(out);
  }

  update(dt, time) {
    const safeDt = Math.min(dt, 0.05);

    for (const s of this.cigSmokeSprites) {
      s.phase = (s.phase + safeDt * 0.42) % 1;
      s.sprite.position.y = 0.02 + s.phase * 0.26;
      s.sprite.position.x = Math.sin(time * 2.1 + s.phase * 6) * 0.024;
      const sc = 0.038 + s.phase * 0.115;
      s.sprite.scale.set(sc, sc, 1);
      s.sprite.material.opacity = this.alive ? (1 - s.phase) * 0.16 : 0;
    }

    const activeElimination =
      (this.rouletteAnim && !this.rouletteAnim.pulled) ||
      (this.poisonAnim && !this.poisonAnim.drank);

    if (!this.alive && !activeElimination) {
      if (this.rouletteAnim) this.rouletteAnim = null;
      if (this.poisonAnim) this.poisonAnim = null;
      this.deathProgress = Math.min(1, this.deathProgress + safeDt * 1.85);
      // Gravity-weighted slump curve: slight recoil kickback -> heavy forward collapse onto table/chair!
      const slump = smoothstep01(this.deathProgress);
      const bounce = Math.sin(this.deathProgress * Math.PI) * 0.06 * (1 - this.deathProgress);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0.92 + bounce, Math.min(1, safeDt * 5.5));
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, this.deathSide * 0.36, Math.min(1, safeDt * 4.5));
      this.bodyPivot.position.y = THREE.MathUtils.lerp(this.bodyPivot.position.y, 0.46, Math.min(1, safeDt * 5));
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, 0.56, Math.min(1, safeDt * 5.2));
      this.headGroup.rotation.z = THREE.MathUtils.lerp(this.headGroup.rotation.z, this.deathSide * 0.28, Math.min(1, safeDt * 4.5));
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, 0.28, Math.min(1, safeDt * 4.5));
      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, 0.24, Math.min(1, safeDt * 4.5));
      this.jawPivot.rotation.x = THREE.MathUtils.lerp(this.jawPivot.rotation.x, 0.24, Math.min(1, safeDt * 6));
      for (const lid of this.eyelids) {
        lid.rotation.x = THREE.MathUtils.lerp(lid.rotation.x, 0.34, Math.min(1, safeDt * 7));
      }
      this.revolver.flashMat.opacity = Math.max(0, this.revolver.flashMat.opacity - safeDt * 8);
      this.revolver.flashLight.intensity = Math.max(0, this.revolver.flashLight.intensity - safeDt * 60);
      return;
    }

    if (this.tableCupPivot) {
      const targetCupY = this.cupLifted ? 1.02 : 0.762;
      const targetCupRotZ = this.cupLifted ? 0.35 : 0;
      this.tableCupPivot.position.y = THREE.MathUtils.lerp(this.tableCupPivot.position.y, targetCupY, Math.min(1, safeDt * 8));
      this.tableCupPivot.rotation.z = THREE.MathUtils.lerp(this.tableCupPivot.rotation.z, targetCupRotZ, Math.min(1, safeDt * 8));
    }

    // 1. LAYERED ORGANIC BREATHING & IDLE WEIGHT-SHIFT (unique rhythm per character!)
    const isTense = Boolean(this.rouletteAnim || this.poisonAnim || this.emoteAnim?.type === 'SWEAT');
    const breathFreq = isTense ? 3.8 : 1.75;
    const breathPrimary = Math.sin(time * breathFreq + this.idlePhase);
    const breathHarmonic = Math.sin(time * (breathFreq * 0.5) + this.idlePhase * 1.7);
    const weightShift = Math.sin(time * 0.62 + this.idlePhase * 0.8);

    // Autonomous subtle micro-gaze saccades (checking own cards, scanning rivals naturally)
    if (time >= this.nextMicroGazeAt && !this.rouletteAnim && !this.poisonAnim) {
      const roll = Math.random();
      if (roll < 0.36 && this.opponentCardCount > 0) {
        // Quick downward glance at own held card fan
        this.microGazeYaw = -0.16 + (Math.random() - 0.5) * 0.14;
        this.microGazePitch = 0.24 + Math.random() * 0.08;
        this.nextMicroGazeAt = time + 1.1 + Math.random() * 1.4;
      } else if (roll < 0.72) {
        // Subtle suspicious side glance across the table
        this.microGazeYaw = (Math.random() - 0.5) * 0.42;
        this.microGazePitch = (Math.random() - 0.5) * 0.10;
        this.nextMicroGazeAt = time + 1.8 + Math.random() * 2.5;
      } else {
        this.microGazeYaw = 0;
        this.microGazePitch = 0;
        this.nextMicroGazeAt = time + 2.0 + Math.random() * 2.2;
      }
    }

    // Base pose targets driven into critically-damped springs (ZERO sudden jumps!)
    // When it is this character's active turn, they lean slightly forward, inspect their cards thoughtfully & tilt their head!
    const thinkingBias = this.isActiveTurn && !isTense ? 1.0 : 0.0;
    let targetTorsoLean = 0.055 + thinkingBias * 0.065 + breathPrimary * (isTense ? 0.022 : 0.013);
    let targetTorsoSway = weightShift * (0.024 + thinkingBias * 0.012);
    let targetTorsoTwist = weightShift * 0.032;

    let targetHeadYaw = THREE.MathUtils.clamp(this.targetYaw + this.microGazeYaw * 0.45, -1.35, 1.35);
    let targetHeadPitch = THREE.MathUtils.clamp(
      this.targetPitch + this.microGazePitch * 0.55 + thinkingBias * 0.09 + breathPrimary * 0.014,
      -0.48,
      0.52
    );
    let targetHeadRoll = -targetHeadYaw * 0.11 + weightShift * 0.028 + thinkingBias * Math.sin(time * 1.1 + this.idlePhase) * 0.065;

    // Natural resting arm micro-life (left arm holds & raises cards slightly while deciding on own turn!)
    const holdingCards = this.opponentCardCount > 0 && this.gameMode === 'DECK';
    const glancingAtHand = (this.microGazePitch > 0.18 || thinkingBias > 0) && holdingCards;
    let targetLeftArmX = (holdingCards ? -0.10 : 0.02) + breathPrimary * 0.022 + (glancingAtHand ? -0.11 : 0);
    let targetLeftArmY = (holdingCards ? 0.08 : 0) + breathHarmonic * 0.026 + thinkingBias * 0.08;
    let targetLeftArmZ = (holdingCards ? 0.04 : 0) + weightShift * 0.018;

    let targetRightArmX = 0.02 + breathPrimary * 0.018 + (thinkingBias * Math.sin(time * 3.4 + this.idlePhase) * 0.032);
    let targetRightArmY = -breathHarmonic * 0.024 - thinkingBias * 0.06;
    let targetRightArmZ = -weightShift * 0.016;

    let targetJaw = this.mouthLevel * 0.42 + (this.rig.smoker ? Math.max(0, Math.sin(time * 0.85 + this.idlePhase) - 0.88) * 0.45 : 0);
    let targetLid = isTense ? -0.88 : (Math.abs(this.targetYaw) > 0.5 ? -0.34 : -0.44);

    // 2. CHOREOGRAPHED CARD THROW (Anticipation -> Crisp Forward Toss -> Shoulder Follow-Through)
    if (this.cardThrowAnim > 0) {
      this.cardThrowAnim = Math.max(0, this.cardThrowAnim - safeDt * 1.95);
      const p = 1 - this.cardThrowAnim; // 0 -> 1
      if (p < 0.26) {
        // Anticipation coil back
        const k = smoothstep01(p / 0.26);
        targetTorsoLean -= k * 0.05;
        targetTorsoTwist -= k * 0.16;
        targetRightArmX = 0.16 * k;
        targetRightArmY = 0.28 * k;
      } else if (p < 0.72) {
        // Fluid forward toss sweep toward table center
        const k = smoothstep01((p - 0.26) / 0.46);
        const arc = Math.sin(k * Math.PI);
        targetTorsoLean += arc * 0.16;
        targetTorsoTwist += arc * 0.22;
        targetHeadPitch += arc * 0.16;
        targetRightArmX = -arc * 0.62;
        targetRightArmY = -arc * 0.42;
        targetRightArmZ = arc * 0.12;
      }
    }

    // 3. CHOREOGRAPHED ACCUSE ("DUBITO!" lunge + pointing finger + shouting jaw)
    if (this.accuseAnim > 0) {
      this.accuseAnim = Math.max(0, this.accuseAnim - safeDt * 0.95);
      const p = 1 - this.accuseAnim;
      const env = p < 0.22 ? smoothstep01(p / 0.22) : p < 0.72 ? 1.0 : 1 - smoothstep01((p - 0.72) / 0.28);
      targetTorsoLean += env * 0.24;
      targetTorsoTwist += env * 0.18;
      targetRightArmX = -env * 0.76;
      targetRightArmY = -env * 0.18;
      targetLeftArmX = -env * 0.22;
      targetJaw = Math.max(targetJaw, env * 0.34);
      targetLid = -0.26; // Fierce narrowed accusing eyes
    }

    // 4. CHOREOGRAPHED FULL-BODY EMOTES (blended cleanly via springs!)
    if (this.emoteAnim) {
      this.emoteAnim.elapsed += safeDt;
      const k = Math.min(1, this.emoteAnim.elapsed / this.emoteAnim.duration);
      const env = Math.sin(k * Math.PI);
      if (this.emoteAnim.type === 'SLAM') {
        // Anticipate lift both arms -> heavy table slam impact -> rebound
        const lift = k < 0.32 ? smoothstep01(k / 0.32) : 0;
        const slam = k >= 0.32 ? Math.sin(Math.min(1, (k - 0.32) / 0.68) * Math.PI) : 0;
        targetTorsoLean += -lift * 0.12 + slam * 0.30;
        targetRightArmX = -lift * 0.78 + slam * 0.22;
        targetLeftArmX = -lift * 0.74 + slam * 0.22;
        targetJaw = Math.max(targetJaw, slam * 0.25);
      } else if (this.emoteAnim.type === 'POINT') {
        targetTorsoLean += env * 0.20;
        targetTorsoTwist += env * 0.24;
        targetRightArmX = -env * 0.86;
        targetRightArmY = -env * 0.12;
      } else if (this.emoteAnim.type === 'LAUGH') {
        const chuckle = Math.sin(this.emoteAnim.elapsed * 19);
        targetTorsoLean -= env * 0.10 - chuckle * 0.03 * env;
        targetHeadPitch = -0.28 * env + chuckle * 0.07 * env;
        targetHeadRoll += Math.sin(this.emoteAnim.elapsed * 9.5) * 0.09 * env;
        targetJaw = Math.max(targetJaw, (0.24 + Math.abs(chuckle) * 0.24) * env);
        targetLid = -0.20;
      } else if (this.emoteAnim.type === 'SWEAT') {
        const shiver = Math.sin(this.emoteAnim.elapsed * 26) * 0.045 * env;
        targetTorsoSway += shiver;
        targetTorsoLean -= 0.05 * env;
        targetHeadYaw += Math.sin(this.emoteAnim.elapsed * 5.2) * 0.32 * env;
        targetLid = -0.92;
      }
      if (k >= 1) this.emoteAnim = null;
    }

    // 5. CHOREOGRAPHED POISON DRINKING (Pick up -> Tilt Back -> Gulp -> Shudder / Collapse)
    if (this.poisonAnim) {
      this.poisonAnim.elapsed += safeDt;
      const t = this.poisonAnim.elapsed;
      if (t < 1.2) {
        this.handPoisonVial.visible = true;
        const k = smoothstep01(t / 0.88);
        const gulp = t > 0.75 ? Math.sin((t - 0.75) * 22) * 0.06 : 0;
        targetRightArmX = -1.18 * k;
        targetRightArmY = 0.38 * k;
        targetRightArmZ = -0.18 * k;
        targetHeadPitch = -0.44 * k + gulp;
        targetTorsoLean -= 0.09 * k;
        targetJaw = Math.max(targetJaw, 0.26 * k);
      } else {
        if (!this.poisonAnim.drank) {
          this.poisonAnim.drank = true;
          this.poisonAnim.onDrink?.(this.poisonAnim.fatal);
          if (this.poisonAnim.fatal) {
            this.handPoisonVial.visible = false;
            this.alive = false;
            this.poisonAnim = null;
          }
        }
        if (this.poisonAnim && !this.poisonAnim.fatal) {
          // Shuddering survival cough & lowering vial
          const shudder = t < 1.85 ? Math.sin((t - 1.2) * 24) * 0.06 : 0;
          targetTorsoLean += t < 1.85 ? 0.14 : 0;
          targetTorsoSway += shudder;
          const k = smoothstep01((t - 1.65) / 0.85);
          targetRightArmX = THREE.MathUtils.lerp(-1.18, 0.02, k);
          targetRightArmY = THREE.MathUtils.lerp(0.38, 0, k);
          targetRightArmZ = THREE.MathUtils.lerp(-0.18, 0, k);
          if (t > 2.6) {
            this.handPoisonVial.visible = false;
            this.poisonAnim = null;
          }
        }
      }
    }

    // 6. CHOREOGRAPHED RUSSIAN ROULETTE (Glance & Pickup -> Heavy Arc & Spin -> Organic Tremor -> Flinch / Exhale Relief!)
    if (this.rouletteAnim) {
      this.rouletteAnim.elapsed += safeDt;
      const t = this.rouletteAnim.elapsed;

      if (t < 0.38) {
        const k = smoothstep01(t / 0.38);
        targetTorsoLean += 0.12 * k;
        targetTorsoTwist += 0.14 * k;
        targetHeadYaw = 0.24 * k;
        targetHeadPitch = 0.28 * k;
        targetRightArmX = 0.24 * k;
        targetRightArmY = 0.18 * k;
      } else if (t < 1.15) {
        if (!this.rouletteAnim.pickedUp) {
          this.rouletteAnim.pickedUp = true;
          this.revolver.group.visible = true;
          this.tableRevolver.group.visible = false;
        }
        const k = smoothstep01((t - 0.38) / 0.74);
        targetTorsoLean -= 0.06 * k;
        targetHeadYaw = -0.18 * k;
        targetHeadRoll = -0.16 * k; // Defensively tilts head slightly away from barrel
        targetRightArmX = THREE.MathUtils.lerp(0.24, -1.20, k);
        targetRightArmY = THREE.MathUtils.lerp(0.18, 0.56, k);
        targetRightArmZ = THREE.MathUtils.lerp(0, -0.34, k);
        this.revolver.group.rotation.set(0.2, -1.55, 0.15);
        // Realistic decelerating cylinder spin
        const spinSpeed = THREE.MathUtils.lerp(24, 5, k);
        this.revolver.cylinder.rotation.z += safeDt * spinSpeed;
      } else if (t < 1.95) {
        // Smooth multi-harmonic nervous hand tremor (no ugly 60Hz random popping!)
        const ramp = smoothstep01((t - 1.15) / 0.6);
        const tremorX = (Math.sin(t * 23) * 0.016 + Math.sin(t * 37) * 0.009) * ramp;
        const tremorZ = (Math.cos(t * 29) * 0.014 + Math.sin(t * 41) * 0.007) * ramp;
        targetTorsoLean -= 0.07;
        targetHeadYaw = -0.22;
        targetHeadRoll = -0.18 + tremorZ * 0.5;
        targetRightArmX = -1.20 + tremorX;
        targetRightArmY = 0.56;
        targetRightArmZ = -0.34 + tremorZ;
        targetLid = -0.94; // Wide terrified eyes
      } else {
        if (!this.rouletteAnim.pulled) {
          this.rouletteAnim.pulled = true;
          this.rouletteAnim.onTriggerPull?.(this.rouletteAnim.fired);
          if (this.rouletteAnim.fired) {
            this.revolver.flashMat.opacity = 1;
            this.revolver.flashLight.intensity = 12;
            // Instant directional kickback recoil right before slump begins
            this.bodyPivot.rotation.x -= 0.24;
            this.headGroup.rotation.z += this.deathSide * 0.32;
            this.alive = false;
            this.rouletteAnim = null;
          } else {
            // Sharp click-survival flinch impulse!
            this.recoilImpulse = 1.0;
          }
        }
        if (this.rouletteAnim && !this.rouletteAnim.fired) {
          const post = t - 1.95;
          if (post < 0.55) {
            // Dramatic exhale relief (eyes shut briefly, shoulders drop, head tips back)
            targetLid = 0.28;
            targetHeadPitch = -0.18;
            targetTorsoLean += 0.08;
            targetRightArmX = -1.06;
            targetRightArmY = 0.48;
            targetRightArmZ = -0.26;
          } else {
            // Smoothly sets revolver back down on the felt table
            const k = smoothstep01((post - 0.55) / 0.72);
            targetRightArmX = THREE.MathUtils.lerp(-1.06, 0.16, k);
            targetRightArmY = THREE.MathUtils.lerp(0.48, 0.08, k);
            targetRightArmZ = THREE.MathUtils.lerp(-0.26, 0, k);
          }
          if (t > 3.2) {
            this.revolver.group.visible = false;
            this.tableRevolver.group.visible = true;
            this.rouletteAnim = null;
          }
        }
      }
    }

    // Decay relief flinch impulse smoothly
    if (this.recoilImpulse > 0) {
      this.recoilImpulse = Math.max(0, this.recoilImpulse - safeDt * 3.2);
      targetHeadRoll -= this.recoilImpulse * 0.14;
    }

    if (this.suspicionAnim > 0) {
      this.suspicionAnim = Math.max(0, this.suspicionAnim - safeDt);
      const sq = Math.sin((this.suspicionAnim / 1.25) * Math.PI);
      targetHeadPitch += sq * 0.22;
      targetHeadRoll += sq * (this.idlePhase > 3.14 ? 0.10 : -0.10);
      targetLid = Math.max(targetLid, -0.24 * sq - 0.18); // Narrow eyes suspiciously at the played pile!
    }

    // 7. NATURAL ASYMMETRIC BLINKING (fast close, smooth open, occasional double-blink!)
    if (time >= this.nextBlinkAt && this.blinkPhase === 0) {
      this.blinkPhase = 0.001;
      if (this.pendingDoubleBlink) {
        this.pendingDoubleBlink = false;
        this.nextBlinkAt = time + 2.8 + Math.random() * 3.6;
      } else if (Math.random() < 0.22) {
        this.pendingDoubleBlink = true;
        this.nextBlinkAt = time + 0.28;
      } else {
        this.nextBlinkAt = time + 2.4 + Math.random() * 3.4;
      }
    }
    let blinkClose = 0;
    if (this.blinkPhase > 0) {
      // Fast close (0..0.35), smooth gentle open (0.35..1.0)
      this.blinkPhase += safeDt * 5.2;
      if (this.blinkPhase >= 1.0) {
        this.blinkPhase = 0;
      } else if (this.blinkPhase < 0.35) {
        blinkClose = smoothstep01(this.blinkPhase / 0.35);
      } else {
        blinkClose = 1 - smoothstep01((this.blinkPhase - 0.35) / 0.65);
      }
    }
    const lidFinal = THREE.MathUtils.lerp(this.spLid.step(targetLid, safeDt), 0.34, blinkClose);
    for (const lid of this.eyelids) lid.rotation.x = lidFinal;

    // 8. STEP ALL CRITICALLY-DAMPED SPRINGS & APPLY TO RIG WITH NATURAL DISTRIBUTED HIERARCHY!
    const hYaw = this.spHeadYaw.step(targetHeadYaw, safeDt);
    const hPitch = this.spHeadPitch.step(targetHeadPitch, safeDt);
    const hRoll = this.spHeadRoll.step(targetHeadRoll, safeDt);

    // Eyes LEAD the head naturally (saccadic anticipation!)
    const eyeLeadYaw = THREE.MathUtils.clamp((targetHeadYaw - hYaw) * 0.78 + hYaw * 0.16, -0.34, 0.34);
    const eyeLeadPitch = THREE.MathUtils.clamp((targetHeadPitch - hPitch) * 0.55 + hPitch * 0.22, -0.20, 0.20);
    for (const p of this.pupils) {
      p.rotation.y = THREE.MathUtils.lerp(p.rotation.y, eyeLeadYaw, Math.min(1, safeDt * 22));
      p.rotation.x = THREE.MathUtils.lerp(p.rotation.x, eyeLeadPitch, Math.min(1, safeDt * 22));
    }

    // Expressive animated 3D eyebrows
    const isFierce = Boolean(this.accuseAnim > 0 || this.emoteAnim?.type === 'SLAM' || this.emoteAnim?.type === 'POINT');
    for (const b of this.brows) {
      const targetRotZ = isTense ? b.side * 0.25 : isFierce ? b.side * -0.44 : b.side * -0.18 + breathPrimary * b.side * 0.02;
      const targetY = b.baseY + (isTense ? 0.009 : isFierce ? -0.005 : 0);
      b.pivot.rotation.z = THREE.MathUtils.lerp(b.pivot.rotation.z, targetRotZ, Math.min(1, safeDt * 12));
      b.pivot.position.y = THREE.MathUtils.lerp(b.pivot.position.y, targetY, Math.min(1, safeDt * 12));
    }

    // Distributed S-curve body -> neck -> head follow-through (no cartoonish rubber neck scaling!)
    const torsoTwist = this.spTorsoTwist.step(targetTorsoTwist + hYaw * 0.18, safeDt);
    const torsoLean = this.spTorsoLean.step(targetTorsoLean, safeDt);
    const torsoSway = this.spTorsoSway.step(targetTorsoSway, safeDt);

    this.bodyPivot.position.y = 0.50 + breathPrimary * 0.009 + Math.abs(breathHarmonic) * 0.003;
    this.bodyPivot.rotation.x = torsoLean;
    this.bodyPivot.rotation.y = torsoTwist;
    this.bodyPivot.rotation.z = torsoSway;

    this.neckPivot.scale.y = 1.0;
    this.neckPivot.rotation.y = (hYaw - torsoTwist) * 0.42;
    this.neckPivot.rotation.x = hPitch * 0.30;
    this.headGroup.rotation.y = (hYaw - torsoTwist) * 0.58;
    this.headGroup.rotation.x = hPitch * 0.70;
    this.headGroup.rotation.z = hRoll;

    this.currentYaw = hYaw;
    this.currentPitch = hPitch;

    this.jawPivot.rotation.x = this.spJaw.step(targetJaw, safeDt);

    this.leftArmPivot.rotation.x = this.spLeftArmX.step(targetLeftArmX, safeDt);
    this.leftArmPivot.rotation.y = this.spLeftArmY.step(targetLeftArmY, safeDt);
    this.leftArmPivot.rotation.z = this.spLeftArmZ.step(targetLeftArmZ, safeDt);

    // Subtle alive card-fan tilt & peek anticipation when opponent holds cards on their turn
    if (this.opponentCardsGroup && this.opponentCardCount > 0) {
      const targetCardPitch = this.isActiveTurn ? 0.04 + Math.sin(time * 2.6 + this.idlePhase) * 0.045 : 0.18;
      const targetCardRoll = this.isActiveTurn ? Math.sin(time * 1.8 + this.idlePhase) * 0.055 : 0.05;
      this.opponentCardsGroup.rotation.x = THREE.MathUtils.lerp(this.opponentCardsGroup.rotation.x, targetCardPitch, Math.min(1, safeDt * 7));
      this.opponentCardsGroup.rotation.z = THREE.MathUtils.lerp(this.opponentCardsGroup.rotation.z, targetCardRoll, Math.min(1, safeDt * 7));
    }

    this.rightArmPivot.rotation.x = this.spRightArmX.step(targetRightArmX, safeDt);
    this.rightArmPivot.rotation.y = this.spRightArmY.step(targetRightArmY, safeDt);
    this.rightArmPivot.rotation.z = this.spRightArmZ.step(targetRightArmZ, safeDt);

    if (this.emberMat) {
      this.emberMat.emissiveIntensity = 1.9 + Math.sin(time * 2.4 + this.idlePhase) * 0.9;
    }

    this.revolver.flashMat.opacity = Math.max(0, this.revolver.flashMat.opacity - safeDt * 10);
    this.revolver.flashLight.intensity = Math.max(0, this.revolver.flashLight.intensity - safeDt * 80);
  }
}
