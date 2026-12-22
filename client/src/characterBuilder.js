import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CHARACTERS } from '../../shared/constants.js';
import { getCardBackTexture, createSmokeCloudTexture, getCharacterPaintedTexture, getDieFaceTexture } from './cardTextures.js';

const gltfLoader = new GLTFLoader();
const loadedTemplates = new Map();
let smokeTexCache = null;

export async function preloadBlenderProps() {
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
    'toar'
  ];

  await Promise.all(
    files.map(
      (name) =>
        new Promise((resolve) => {
          gltfLoader.load(
            `/models/${name}.glb`,
            (gltf) => {
              gltf.scene.traverse((child) => {
                if (child.isMesh) {
                  child.castShadow = !['whiskey_glass', 'ashtray', 'poison_vial'].includes(name);
                  child.receiveShadow = true;
                  if (child.name.includes('Ember') && child.material) {
                    child.material.emissive = new THREE.Color(0xff3300);
                    child.material.emissiveIntensity = 2.6;
                  }
                  if (child.name.includes('PoisonLiquid') && child.material) {
                    child.material.emissive = new THREE.Color(0x22ff55);
                    child.material.emissiveIntensity = 2.4;
                  }
                }
              });
              loadedTemplates.set(name, gltf.scene);
              resolve();
            },
            undefined,
            () => resolve()
          );
        })
    )
  );
}

export function createDieMesh(faceValue = 1, highlight = false) {
  const geo = new THREE.BoxGeometry(0.044, 0.044, 0.044);
  const topTex = getDieFaceTexture(faceValue, highlight);
  const sideA = getDieFaceTexture(((faceValue % 6) + 1), false);
  const sideB = getDieFaceTexture((((faceValue + 2) % 6) + 1), false);
  const topMat = new THREE.MeshStandardMaterial({
    map: topTex,
    roughness: 0.32,
    metalness: 0.06,
    emissive: highlight ? new THREE.Color(0xf59e0b) : new THREE.Color(0x000000),
    emissiveIntensity: highlight ? 0.45 : 0
  });
  const sideMatA = new THREE.MeshStandardMaterial({ map: sideA, roughness: 0.42 });
  const sideMatB = new THREE.MeshStandardMaterial({ map: sideB, roughness: 0.42 });
  // +x, -x, +y (top face showing value!), -y, +z, -z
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

export function cloneBlenderProp(name) {
  const tpl = loadedTemplates.get(name);
  return tpl ? tpl.clone(true) : null;
}

function mat(color, roughness = 0.72, metalness = 0.08) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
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
  const flashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), flashMat);
  flashMesh.position.set(0, 0.02, 0.28);
  group.add(flashMesh);

  const flashLight = new THREE.PointLight(0xffaa33, 0, 7);
  flashLight.position.set(0, 0.02, 0.3);
  group.add(flashLight);

  return { group, cylinder, flashMesh, flashMat, flashLight };
}

export function createFirstPersonHands(characterId) {
  const spec = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
  const group = new THREE.Group();
  const sleeveMat = mat(spec.jacketColor, 0.65, 0.12);
  const furMat = mat(spec.furColor, 0.85, 0.02);
  const cuffMat = mat(0xd8cbb8, 0.8, 0.02);

  for (const side of [-1, 1]) {
    const armGroup = new THREE.Group();
    armGroup.position.set(side * 0.34, 0.92, 0.56);
    armGroup.rotation.set(-0.35, side * -0.45, side * 0.22);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.062, 0.42, 10), sleeveMat);
    forearm.rotation.x = Math.PI / 2;
    forearm.position.set(0, 0, -0.18);
    armGroup.add(forearm);

    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.035, 10), cuffMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, 0, 0.03);
    armGroup.add(cuff);

    const palm = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 10), furMat);
    palm.scale.set(1.1, 0.75, 1.25);
    palm.position.set(0, 0.01, 0.09);
    armGroup.add(palm);

    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.045, 4, 6), furMat);
    thumb.position.set(-side * 0.045, 0.035, 0.12);
    thumb.rotation.z = side * 0.55;
    armGroup.add(thumb);

    group.add(armGroup);
  }
  return group;
}

// Shadowy Background Pub Patrons & Bartender (ultra-low poly, castShadow = false -> ~0.2 ms total!)
export function createBackgroundPatron(seed = 0) {
  const group = new THREE.Group();
  const coatColors = [0x1c191b, 0x261a18, 0x161d24];
  const skinColors = [0x6e5440, 0x5c423a, 0x4a3d36];
  const coatMat = mat(coatColors[seed % coatColors.length], 0.85, 0.05);
  const headMat = mat(skinColors[seed % skinColors.length], 0.88, 0.02);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.16, 0.56, 8), coatMat);
  torso.position.y = 0.78;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.135, 10, 8), headMat);
  head.position.set(0, 1.18, 0.02);
  group.add(head);

  // Noir fedora hat on some patrons!
  if (seed % 2 === 0) {
    const hatMat = mat(0x141212, 0.8);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.02, 12), hatMat);
    brim.position.set(0, 1.27, 0.02);
    group.add(brim);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.11, 10), hatMat);
    crown.position.set(0, 1.33, 0.02);
    group.add(crown);
  }

  const armPivot = new THREE.Group();
  armPivot.position.set(0.18, 0.96, 0.06);
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.38, 7), coatMat);
  arm.rotation.x = -1.0;
  arm.position.set(0, -0.1, 0.16);
  armPivot.add(arm);
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.032, 0.085, 8), mat(0xd99038, 0.25, 0.1));
  mug.position.set(0, -0.14, 0.34);
  armPivot.add(mug);
  group.add(armPivot);

  return { group, head, armPivot, phase: seed * 2.1 };
}

export function createBartender() {
  const group = new THREE.Group();
  const vestMat = mat(0x281414, 0.78, 0.08);
  const shirtMat = mat(0xb8aa98, 0.85);
  const headMat = mat(0x5c4738, 0.85);

  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.18, 0.65, 10), vestMat);
  torso.position.y = 1.15;
  group.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 10), headMat);
  head.position.set(0, 1.62, 0);
  group.add(head);

  // Subtle glowing amber eyes behind the bar
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
  for (const s of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.016, 6, 6), eyeMat);
    e.position.set(s * 0.055, 1.63, 0.135);
    group.add(e);
  }

  const wipeArm = new THREE.Group();
  wipeArm.position.set(0.22, 1.35, 0.08);
  const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.42, 8), shirtMat);
  sleeve.rotation.x = -0.9;
  sleeve.position.set(0, -0.12, 0.18);
  wipeArm.add(sleeve);
  const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.08), shirtMat);
  cloth.position.set(-0.08, -0.18, 0.35);
  wipeArm.add(cloth);
  group.add(wipeArm);

  return { group, head, wipeArm };
}

export class CharacterAvatar {
  constructor(characterId, playerName) {
    this.characterId = characterId;
    this.playerName = playerName;
    this.spec = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];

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

    // Blinking & Pupil Tracking
    this.eyelids = [];
    this.pupils = [];
    this.brows = [];
    this.nextBlinkAt = 1.5 + Math.random() * 3.5;
    this.blinkPhase = 0;

    // Cigarette ember & smoke wisps
    this.emberMat = null;
    this.cigSmokeSprites = [];

    // Opponent held cards
    this.opponentCardCount = -1;
    this.opponentCardsGroup = null;

    // Blender modular slots
    this.torsoSlot = null;
    this.headSlot = null;
    this.jawSlot = null;
    this.hasBlenderMesh = false;

    // Action timers
    this.cardThrowAnim = 0;
    this.accuseAnim = 0;
    this.emoteAnim = null; // { type, elapsed, duration }
    this.rouletteAnim = null;
    this.poisonAnim = null; // { elapsed, fatal, drank, onDrink }
    this.gameMode = 'DECK';
    this.cupLifted = false;
    this.poisonDrunk = 0;

    this.buildMesh();
  }

  buildMesh() {
    const { furColor, snoutColor, jacketColor, accentColor, eyeColor } = this.spec;
    const furMat = mat(furColor, 0.84, 0.02);
    const snoutMat = mat(snoutColor, 0.78, 0.03);
    const jacketMat = mat(jacketColor, 0.65, 0.14);
    const darkMat = mat(0x110e0e, 0.35, 0.25);
    const corneaMat = new THREE.MeshStandardMaterial({
      color: eyeColor,
      emissive: eyeColor,
      emissiveIntensity: 0.65,
      roughness: 0.06,
      metalness: 0.12
    });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x040404, roughness: 0.05 });

    // Wooden pub chair with slatted backrest
    const chairWood = mat(0x2c180f, 0.68, 0.06);
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.06, 0.52), chairWood);
    seat.position.set(0, 0.48, -0.05);
    seat.castShadow = true;
    seat.receiveShadow = true;
    this.root.add(seat);

    const chairTopRail = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.12, 0.06), chairWood);
    chairTopRail.position.set(0, 1.08, -0.29);
    chairTopRail.castShadow = true;
    this.root.add(chairTopRail);

    for (const sx of [-0.23, -0.08, 0.08, 0.23]) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.58, 0.045), chairWood);
      slat.position.set(sx, 0.78, -0.29);
      this.root.add(slat);
    }

    for (const [lx, lz] of [[-0.23, 0.18], [0.23, 0.18], [-0.23, -0.26], [0.23, -0.26]]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.02, 0.48, 8), chairWood);
      leg.position.set(lx, 0.24, lz);
      this.root.add(leg);
    }

    // Body pivot at waist height (y = 0.52)
    this.bodyPivot.position.set(0, 0.52, -0.04);

    // Modular Torso Slot (populated by Blender 4.5 TorsoMesh!)
    this.torsoSlot = new THREE.Group();
    this.bodyPivot.add(this.torsoSlot);

    // Neck Pivot (supports Liar's Bar elastic neck stretch!)
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, 0.65, 0.02);
    this.bodyPivot.add(this.neckPivot);

    this.neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.115, 0.17, 12), furMat);
    this.neckMesh.position.set(0, 0.065, 0);
    this.neckPivot.add(this.neckMesh);

    // Head Group + Modular Blender HeadMesh slot
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.19, 0.02);
    this.neckPivot.add(this.headGroup);

    this.headSlot = new THREE.Group();
    this.headGroup.add(this.headSlot);

    // Expressive Glossy Eyes with Independent Tracking Pupils, Blinking Eyelids & Brows
    for (const side of [-1, 1]) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(side * 0.076, 0.036, 0.168);
      this.headGroup.add(eyeGroup);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), corneaMat);
      eyeGroup.add(eye);

      // Independent pupil pivot for darting eye-tracking!
      const pupilPivot = new THREE.Group();
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), pupilMat);
      pupil.position.z = 0.022;
      pupilPivot.add(pupil);

      // Tiny bright white specular glint on eye
      const glint = new THREE.Mesh(
        new THREE.SphereGeometry(0.0045, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xffffff })
      );
      glint.position.set(0.008, 0.009, 0.026);
      pupilPivot.add(glint);

      eyeGroup.add(pupilPivot);
      this.pupils.push(pupilPivot);

      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), furMat);
      lid.position.y = 0.004;
      lid.rotation.x = -0.85;
      eyeGroup.add(lid);
      this.eyelids.push(lid);

      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.084, 0.024, 0.038), darkMat);
      brow.position.set(side * 0.076, 0.088, 0.168);
      brow.rotation.z = side * -0.18;
      this.headGroup.add(brow);
      this.brows.push({ mesh: brow, side });
    }

    // Articulated Jaw Pivot + Modular Blender JawMesh slot
    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, -0.078, 0.078);
    this.headGroup.add(this.jawPivot);

    this.jawSlot = new THREE.Group();
    this.jawPivot.add(this.jawSlot);

    // Mount Blender 4.5 sculpted character mesh (or fallback until loaded)
    this.applyBlenderCharacterMesh(furMat, snoutMat, jacketMat, accentColor);

    // Lit cigarette with glowing ember + rising smoke wisps for Scubby & Bristle
    if (this.characterId === 'scubby' || this.characterId === 'bristle') {
      const cigGroup = new THREE.Group();
      cigGroup.position.set(0.055, -0.01, 0.165);
      cigGroup.rotation.set(0.15, 0.34, -0.1);

      const cigBody = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.085, 8), mat(0xf2ede0, 0.85));
      cigBody.rotation.x = Math.PI / 2;
      cigBody.position.z = 0.042;
      cigGroup.add(cigBody);

      this.emberMat = new THREE.MeshStandardMaterial({
        color: 0xff3b00,
        emissive: 0xff3b00,
        emissiveIntensity: 2.5,
        roughness: 0.4
      });
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 8, 8), this.emberMat);
      ember.position.z = 0.086;
      cigGroup.add(ember);

      // 2 delicate rising smoke wisps right off the cigarette tip!
      if (!smokeTexCache) smokeTexCache = createSmokeCloudTexture();
      for (let s = 0; s < 2; s++) {
        const sp = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: smokeTexCache,
            transparent: true,
            opacity: 0.16,
            depthWrite: false,
            color: 0xdad0c5
          })
        );
        sp.position.set(0, 0.03 + s * 0.12, 0.086);
        sp.scale.set(0.09, 0.09, 1);
        cigGroup.add(sp);
        this.cigSmokeSprites.push({ sprite: sp, phase: s * 0.5 });
      }
      this.jawPivot.add(cigGroup);
    }

    // 2-Segment Articulated Arms (Upper Arm + Elbow + Forearm + Paw)
    const torsoScale = this.characterId === 'toar' ? 1.22 : this.characterId === 'bristle' ? 1.16 : this.characterId === 'foxy' ? 0.88 : 1.02;

    // LEFT ARM: holds the opponent's real 3D fanned cards!
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-0.27 * torsoScale, 0.56, 0.02);
    this.bodyPivot.add(this.leftArmPivot);

    const leftUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.24, 6, 10), jacketMat);
    leftUpper.position.set(-0.02, -0.14, 0.08);
    leftUpper.rotation.x = -0.45;
    leftUpper.castShadow = true;
    this.leftArmPivot.add(leftUpper);

    const leftElbow = new THREE.Group();
    leftElbow.position.set(-0.04, -0.26, 0.18);
    this.leftArmPivot.add(leftElbow);

    const leftForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.24, 6, 10), jacketMat);
    leftForearm.position.set(0.06, 0.02, 0.16);
    leftForearm.rotation.x = -1.45;
    leftForearm.rotation.z = -0.25;
    leftForearm.castShadow = true;
    leftElbow.add(leftForearm);

    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), furMat);
    leftHand.position.set(0.11, 0.04, 0.31);
    leftElbow.add(leftHand);

    // Opponent's Real 3D Card Fan held in their left hand!
    this.opponentCardsGroup = new THREE.Group();
    this.opponentCardsGroup.position.set(0.14, 0.11, 0.33);
    this.opponentCardsGroup.rotation.set(0.22, -0.15, 0.05);
    leftElbow.add(this.opponentCardsGroup);

    // RIGHT ARM: plays cards, slams table on LIAR!, and lifts revolver to temple!
    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(0.27 * torsoScale, 0.56, 0.02);
    this.bodyPivot.add(this.rightArmPivot);

    const rightUpper = new THREE.Mesh(new THREE.CapsuleGeometry(0.056, 0.24, 6, 10), jacketMat);
    rightUpper.position.set(0.02, -0.14, 0.08);
    rightUpper.rotation.x = -0.45;
    rightUpper.castShadow = true;
    this.rightArmPivot.add(rightUpper);

    this.rightElbow = new THREE.Group();
    this.rightElbow.position.set(0.04, -0.26, 0.18);
    this.rightArmPivot.add(this.rightElbow);

    const rightForearm = new THREE.Mesh(new THREE.CapsuleGeometry(0.048, 0.24, 6, 10), jacketMat);
    rightForearm.position.set(-0.04, 0.0, 0.16);
    rightForearm.rotation.x = -1.42;
    rightForearm.rotation.z = 0.15;
    rightForearm.castShadow = true;
    this.rightElbow.add(rightForearm);

    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.056, 10, 10), furMat);
    rightHand.position.set(-0.07, 0.01, 0.31);
    this.rightElbow.add(rightHand);

    // Revolver in right hand (Blender 4.5 .glb)
    this.revolver = createRevolverMesh();
    this.revolver.group.position.set(-0.07, 0.04, 0.36);
    this.revolver.group.rotation.set(0.15, -0.35, 0);
    this.revolver.group.visible = false;
    this.rightElbow.add(this.revolver.group);

    // Table revolver prop resting on the table in front of the player when idle (DECK mode)
    this.tableRevolver = createRevolverMesh();
    this.tableRevolver.group.position.set(0.32, 0.775, 0.66);
    this.tableRevolver.group.rotation.set(0, 0.85, Math.PI / 2);
    this.tableRevolver.group.scale.setScalar(0.88);
    this.root.add(this.tableRevolver.group);

    // DICE MODE props: Leather Dice Cup + 2 Glowing Green Poison Vials + Revealed Dice + Hand Poison Vial!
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

    this.handPoisonVial = createPoisonVialMesh();
    this.handPoisonVial.position.set(-0.06, 0.04, 0.34);
    this.handPoisonVial.visible = false;
    this.rightElbow.add(this.handPoisonVial);
  }

  applyBlenderCharacterMesh(furMat, snoutMat, jacketMat, accentColor) {
    const glb = cloneBlenderProp(this.characterId);
    while (this.torsoSlot.children.length) this.torsoSlot.remove(this.torsoSlot.children[0]);
    while (this.headSlot.children.length) this.headSlot.remove(this.headSlot.children[0]);
    while (this.jawSlot.children.length) this.jawSlot.remove(this.jawSlot.children[0]);

    if (glb) {
      this.hasBlenderMesh = true;
      // Apply rich procedural painted fur/scar PBR texture onto FurMat!
      const paintedTex = getCharacterPaintedTexture(this.characterId);
      glb.traverse((child) => {
        if (child.isMesh && child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach((m) => {
            if (m.name && m.name.startsWith('FurMat')) {
              m.map = paintedTex;
              m.needsUpdate = true;
            }
          });
        }
      });
      const torsoObj = glb.getObjectByName('TorsoMesh');
      const headObj = glb.getObjectByName('HeadMesh');
      const jawObj = glb.getObjectByName('JawMesh');
      if (torsoObj) this.torsoSlot.add(torsoObj);
      if (headObj) this.headSlot.add(headObj);
      if (jawObj) this.jawSlot.add(jawObj);
      return;
    }

    // Fallback while Blender .glb is still loading
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.2, 0.62, 12), jacketMat || mat(0x222222));
    torso.position.y = 0.34;
    this.torsoSlot.add(torso);
    const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.185, 14, 12), furMat || mat(0x886644));
    this.headSlot.add(cranium);
    const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.045, 0.15), snoutMat || mat(0xaa8866));
    jaw.position.set(0, -0.01, 0.08);
    this.jawSlot.add(jaw);
  }

  refreshBlenderAssets() {
    if (!this.hasBlenderMesh) {
      this.applyBlenderCharacterMesh();
    }
    // Also upgrade revolvers if Blender revolver.glb loaded after avatar creation
    const wasHandVis = this.revolver.group.visible;
    const wasTableVis = this.tableRevolver.group.visible;
    this.rightElbow.remove(this.revolver.group);
    this.revolver = createRevolverMesh();
    this.revolver.group.position.set(-0.07, 0.04, 0.36);
    this.revolver.group.rotation.set(0.15, -0.35, 0);
    this.revolver.group.visible = wasHandVis;
    this.rightElbow.add(this.revolver.group);

    this.root.remove(this.tableRevolver.group);
    this.tableRevolver = createRevolverMesh();
    this.tableRevolver.group.position.set(0.32, 0.775, 0.66);
    this.tableRevolver.group.rotation.set(0, 0.85, Math.PI / 2);
    this.tableRevolver.group.scale.setScalar(0.88);
    this.tableRevolver.group.visible = this.gameMode === 'DECK' && wasTableVis;
    this.root.add(this.tableRevolver.group);

    // Refresh Blender dice cup & poison vials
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

    this.rightElbow.remove(this.handPoisonVial);
    this.handPoisonVial = createPoisonVialMesh();
    this.handPoisonVial.position.set(-0.06, 0.04, 0.34);
    this.handPoisonVial.visible = false;
    this.rightElbow.add(this.handPoisonVial);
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

  triggerEmote(type) {
    this.emoteAnim = {
      type,
      elapsed: 0,
      duration: type === 'LAUGH' ? 1.5 : type === 'SWEAT' ? 1.6 : 1.15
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

  // Updates the real 3D fanned cards held in the opponent's left hand!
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
    const cardGeo = new THREE.BoxGeometry(0.115, 0.165, 0.004);

    for (let i = 0; i < n; i++) {
      const offset = i - (n - 1) / 2;
      const card = new THREE.Mesh(cardGeo, backMat);
      card.position.set(offset * 0.042, Math.abs(offset) * -0.006, offset * 0.006);
      card.rotation.z = -offset * 0.16;
      card.castShadow = true;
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

  setAlive(alive) {
    this.alive = Boolean(alive);
    if (this.alive) {
      this.deathProgress = 0;
      this.rouletteAnim = null;
      this.poisonAnim = null;
      this.bodyPivot.rotation.set(0, 0, 0);
      this.bodyPivot.position.set(0, 0.52, -0.04);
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

  triggerRoulette(fired, onTriggerPull = null) {
    this.rouletteAnim = {
      elapsed: 0,
      fired: Boolean(fired),
      pulled: false,
      pickedUp: false,
      onTriggerPull
    };
  }

  getHeadWorldPosition(out = new THREE.Vector3()) {
    return this.headGroup.getWorldPosition(out);
  }

  update(dt, time) {
    // Update cigarette smoke wisps even if idle
    for (const s of this.cigSmokeSprites) {
      s.phase = (s.phase + dt * 0.45) % 1;
      s.sprite.position.y = 0.02 + s.phase * 0.26;
      s.sprite.position.x = Math.sin(time * 2.2 + s.phase * 6) * 0.025;
      const sc = 0.04 + s.phase * 0.12;
      s.sprite.scale.set(sc, sc, 1);
      s.sprite.material.opacity = this.alive ? (1 - s.phase) * 0.18 : 0;
    }

    // 1. Death slump collapse (wait until any active elimination animation pulls the trigger / drinks!)
    const activeElimination =
      (this.rouletteAnim && !this.rouletteAnim.pulled) ||
      (this.poisonAnim && !this.poisonAnim.drank);

    if (!this.alive && !activeElimination) {
      if (this.rouletteAnim) this.rouletteAnim = null;
      if (this.poisonAnim) this.poisonAnim = null;
      this.deathProgress = Math.min(1, this.deathProgress + dt * 2.4);
      const ease = 1 - Math.pow(1 - this.deathProgress, 3);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(0, 0.94, ease);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(0, this.deathSide * 0.38, ease);
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, 0.55, dt * 6);
      this.jawPivot.rotation.x = 0.25;
      for (const lid of this.eyelids) lid.rotation.x = 0.25;
      this.revolver.flashMat.opacity = Math.max(0, this.revolver.flashMat.opacity - dt * 8);
      this.revolver.flashLight.intensity = Math.max(0, this.revolver.flashLight.intensity - dt * 60);
      return;
    }

    // Smoothly lift/lower leather dice cup on reveal!
    if (this.tableCupPivot) {
      const targetCupY = this.cupLifted ? 1.02 : 0.762;
      const targetCupRotZ = this.cupLifted ? 0.35 : 0;
      this.tableCupPivot.position.y = THREE.MathUtils.lerp(this.tableCupPivot.position.y, targetCupY, Math.min(1, dt * 8));
      this.tableCupPivot.rotation.z = THREE.MathUtils.lerp(this.tableCupPivot.rotation.z, targetCupRotZ, Math.min(1, dt * 8));
    }

    // 2. Idle breathing + lean forward during throw/accuse/emotes
    const breath = Math.sin(time * 2.1 + this.idlePhase);
    let leanX = breath * 0.015;
    if (this.cardThrowAnim > 0) leanX += Math.sin(this.cardThrowAnim * Math.PI) * 0.14;
    if (this.accuseAnim > 0) {
      this.accuseAnim = Math.max(0, this.accuseAnim - dt * 1.1);
      leanX += Math.sin(this.accuseAnim * Math.PI) * 0.24;
    }

    // 3D Emotes (SLAM, POINT, LAUGH, SWEAT)
    let emoteJawBoost = 0;
    let emotePitchBoost = 0;
    let emoteShake = 0;
    if (this.emoteAnim) {
      this.emoteAnim.elapsed += dt;
      const k = Math.min(1, this.emoteAnim.elapsed / this.emoteAnim.duration);
      const env = Math.sin(k * Math.PI);
      if (this.emoteAnim.type === 'SLAM') {
        leanX += env * 0.28;
        this.rightArmPivot.rotation.x = -env * 0.55;
        this.leftArmPivot.rotation.x = -env * 0.55;
      } else if (this.emoteAnim.type === 'POINT') {
        leanX += env * 0.18;
        this.rightArmPivot.rotation.x = -env * 0.78;
        this.rightElbow.rotation.x = -env * 0.35;
      } else if (this.emoteAnim.type === 'LAUGH') {
        emotePitchBoost = -0.32 * env + Math.sin(this.emoteAnim.elapsed * 22) * 0.08;
        emoteJawBoost = 0.28 + Math.abs(Math.sin(this.emoteAnim.elapsed * 18)) * 0.22;
      } else if (this.emoteAnim.type === 'SWEAT') {
        emoteShake = 0.045 * env;
      }
      if (k >= 1) this.emoteAnim = null;
    }

    this.bodyPivot.position.y = 0.52 + breath * 0.009;
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, leanX, Math.min(1, dt * 10));
    this.bodyPivot.rotation.z = emoteShake ? (Math.random() - 0.5) * emoteShake : 0;

    if (this.emberMat) {
      this.emberMat.emissiveIntensity = 1.9 + Math.sin(time * 2.4 + this.idlePhase) * 0.9;
    }

    // 3. Natural eye blinking + Independent darting Pupil Tracking!
    if (time >= this.nextBlinkAt && this.blinkPhase === 0) {
      this.blinkPhase = 0.001;
      this.nextBlinkAt = time + 2.8 + Math.random() * 3.5;
    }
    let lidRot = this.rouletteAnim ? -1.05 : -0.85; // Wide fearful eyes during Roulette!
    if (this.blinkPhase > 0) {
      this.blinkPhase += dt * 7.8;
      if (this.blinkPhase >= Math.PI) {
        this.blinkPhase = 0;
      } else {
        lidRot = THREE.MathUtils.lerp(-0.85, 0.22, Math.sin(this.blinkPhase));
      }
    }
    for (const lid of this.eyelids) lid.rotation.x = lidRot;

    // Pupils lead the head turn slightly for uncanny lifelike gaze!
    const pupilYaw = THREE.MathUtils.clamp((this.targetYaw - this.currentYaw) * 0.8 + this.currentYaw * 0.15, -0.35, 0.35);
    const pupilPitch = THREE.MathUtils.clamp(this.currentPitch * 0.35, -0.2, 0.2);
    for (const p of this.pupils) {
      p.rotation.y = THREE.MathUtils.lerp(p.rotation.y, pupilYaw, Math.min(1, dt * 16));
      p.rotation.x = THREE.MathUtils.lerp(p.rotation.x, pupilPitch, Math.min(1, dt * 16));
    }

    // Furrow eyebrows intensely during accuse or roulette
    const anger = this.rouletteAnim ? 0.36 : this.accuseAnim > 0 ? 0.42 : 0.18;
    for (const b of this.brows) {
      b.mesh.rotation.z = THREE.MathUtils.lerp(b.mesh.rotation.z, b.side * -anger, Math.min(1, dt * 8));
    }

    // 4. Smooth head tracking + elastic neck stretch
    const prevYaw = this.currentYaw;
    this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, this.targetYaw, Math.min(1, dt * 11));
    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, this.targetPitch, Math.min(1, dt * 11));
    const angularSpeed = Math.abs(this.currentYaw - prevYaw) / Math.max(dt, 0.001);
    const stretch = 1 + Math.min(0.32, angularSpeed * 0.04 + Math.abs(this.currentYaw) * 0.05);

    this.neckPivot.scale.y = THREE.MathUtils.lerp(this.neckPivot.scale.y, stretch, Math.min(1, dt * 10));
    this.neckPivot.rotation.y = this.currentYaw * 0.45;
    this.headGroup.rotation.y = this.currentYaw * 0.55;
    this.headGroup.rotation.x = this.currentPitch + emotePitchBoost;
    this.headGroup.rotation.z = -this.currentYaw * 0.08;

    // 5. Voice RMS jaw lip-sync + Laugh emote
    const targetJaw = Math.max(this.mouthLevel * 0.42, emoteJawBoost);
    this.jawPivot.rotation.x = THREE.MathUtils.lerp(this.jawPivot.rotation.x, targetJaw, Math.min(1, dt * 20));

    // 6. Card throw / Fist slam on LIAR!
    if (this.cardThrowAnim > 0) {
      this.cardThrowAnim = Math.max(0, this.cardThrowAnim - dt * 2.4);
      const swing = Math.sin(this.cardThrowAnim * Math.PI);
      this.rightArmPivot.rotation.x = -swing * 0.55;
      this.rightArmPivot.rotation.y = -swing * 0.35;
      this.rightElbow.rotation.x = -swing * 0.3;
    } else if (this.accuseAnim > 0) {
      const slam = Math.sin(this.accuseAnim * Math.PI);
      this.rightArmPivot.rotation.x = -slam * 0.48;
      this.rightElbow.rotation.x = slam * 0.35;
    } else if (!this.rouletteAnim && !this.poisonAnim && !this.emoteAnim) {
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, 0, dt * 8);
      this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(this.rightArmPivot.rotation.y, 0, dt * 8);
      this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, 0, dt * 8);
      this.rightElbow.rotation.x = THREE.MathUtils.lerp(this.rightElbow.rotation.x, 0, dt * 8);
      this.leftArmPivot.rotation.x = THREE.MathUtils.lerp(this.leftArmPivot.rotation.x, 0, dt * 8);
    }

    // 6b. Poison vial drinking animation (Liar's Dice!)
    if (this.poisonAnim) {
      this.poisonAnim.elapsed += dt;
      const t = this.poisonAnim.elapsed;
      if (t < 1.2) {
        this.handPoisonVial.visible = true;
        const k = Math.min(1, t / 0.85);
        this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(0, -1.05, k);
        this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(0, 0.35, k);
        this.rightElbow.rotation.x = THREE.MathUtils.lerp(0, -0.65, k);
        this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, -0.45, k);
      } else {
        if (!this.poisonAnim.drank) {
          this.poisonAnim.drank = true;
          this.poisonAnim.onDrink?.(this.poisonAnim.fatal);
          if (this.poisonAnim.fatal) {
            this.handPoisonVial.visible = false;
            this.alive = false;
          }
        }
        if (!this.poisonAnim.fatal) {
          const k = Math.min(1, (t - 1.7) / 0.8);
          if (k > 0) {
            this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(-1.05, 0, k);
            this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(0.35, 0, k);
            this.rightElbow.rotation.x = THREE.MathUtils.lerp(-0.65, 0, k);
          }
          if (t > 2.6) {
            this.handPoisonVial.visible = false;
            this.poisonAnim = null;
          }
        }
      }
    }

    // 7. Physical Table-to-Temple Russian Roulette sequence
    if (this.rouletteAnim) {
      this.rouletteAnim.elapsed += dt;
      const t = this.rouletteAnim.elapsed;

      if (t < 0.35) {
        // Reach down to grab revolver off table
        const k = t / 0.35;
        this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(0, 0.25, k);
        this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(0, 0.18, k);
      } else if (t < 1.1) {
        if (!this.rouletteAnim.pickedUp) {
          this.rouletteAnim.pickedUp = true;
          this.revolver.group.visible = true;
          this.tableRevolver.group.visible = false;
        }
        const k = Math.min(1, (t - 0.35) / 0.7);
        const ease = 1 - Math.pow(1 - k, 3);
        this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(0.25, -1.05, ease);
        this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(0.18, 0.52, ease);
        this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(0, -0.35, ease);
        this.rightElbow.rotation.x = THREE.MathUtils.lerp(0, -0.55, ease);
        this.revolver.group.rotation.set(0.2, -1.55, 0.15);
        this.revolver.cylinder.rotation.z += dt * 18;
      } else if (t < 1.95) {
        const jitter = (Math.random() - 0.5) * 0.036;
        this.rightArmPivot.rotation.x = -1.05 + jitter;
        this.rightArmPivot.rotation.z = -0.35 + jitter;
      } else {
        if (!this.rouletteAnim.pulled) {
          this.rouletteAnim.pulled = true;
          this.rouletteAnim.onTriggerPull?.(this.rouletteAnim.fired);
          if (this.rouletteAnim.fired) {
            this.revolver.flashMat.opacity = 1;
            this.revolver.flashLight.intensity = 12;
            this.alive = false;
            this.rouletteAnim = null;
          }
        }
        if (this.rouletteAnim && !this.rouletteAnim.fired) {
          const k = Math.min(1, (t - 2.3) / 0.85);
          if (k > 0) {
            this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(-1.05, 0, k);
            this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(0.52, 0, k);
            this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(-0.35, 0, k);
            this.rightElbow.rotation.x = THREE.MathUtils.lerp(-0.55, 0, k);
          }
          if (t > 3.2) {
            this.revolver.group.visible = false;
            this.tableRevolver.group.visible = true;
            this.rouletteAnim = null;
          }
        }
      }
    }

    this.revolver.flashMat.opacity = Math.max(0, this.revolver.flashMat.opacity - dt * 10);
    this.revolver.flashLight.intensity = Math.max(0, this.revolver.flashLight.intensity - dt * 80);
  }
}
