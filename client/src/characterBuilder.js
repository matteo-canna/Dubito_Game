import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CHARACTERS } from '../../shared/constants.js';

const gltfLoader = new GLTFLoader();
const loadedPropTemplates = new Map();

export async function preloadBlenderProps() {
  const files = ['revolver', 'whiskey_glass', 'ashtray'];
  await Promise.all(
    files.map(
      (name) =>
        new Promise((resolve) => {
          gltfLoader.load(
            `/models/${name}.glb`,
            (gltf) => {
              gltf.scene.traverse((child) => {
                if (child.isMesh) {
                  child.castShadow = name === 'revolver';
                  child.receiveShadow = true;
                  // Make cigarette ember glow softly under selective Bloom!
                  if (child.name.includes('Ember') && child.material) {
                    child.material.emissive = new THREE.Color(0xff3300);
                    child.material.emissiveIntensity = 2.4;
                  }
                }
              });
              loadedPropTemplates.set(name, gltf.scene);
              resolve();
            },
            undefined,
            () => resolve() // Graceful fallback if .glb missing
          );
        })
    )
  );
}

export function cloneBlenderProp(name) {
  const tpl = loadedPropTemplates.get(name);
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

  // Fallback dummy cylinder ref if Blender node wasn't matched
  if (!cylinder) {
    cylinder = new THREE.Object3D();
    group.add(cylinder);
  }

  // Bright emissive muzzle flash sphere + orange flash light (triggers Bloom!)
  const flashMat = new THREE.MeshBasicMaterial({ color: 0xffe488, transparent: true, opacity: 0 });
  const flashMesh = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 10), flashMat);
  flashMesh.position.set(0, 0.02, 0.28);
  group.add(flashMesh);

  const flashLight = new THREE.PointLight(0xffaa33, 0, 7);
  flashLight.position.set(0, 0.02, 0.3);
  group.add(flashLight);

  return { group, cylinder, flashMesh, flashMat, flashLight };
}

// First-person stylized hands cradling your fanned cards at the bottom of your view!
export function createFirstPersonHands(characterId) {
  const spec = CHARACTERS.find((c) => c.id === characterId) || CHARACTERS[0];
  const group = new THREE.Group();
  const sleeveMat = mat(spec.jacketColor, 0.72, 0.1);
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

    // Thumb gently resting against card edge
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.016, 0.045, 4, 6), furMat);
    thumb.position.set(-side * 0.045, 0.035, 0.12);
    thumb.rotation.z = side * 0.55;
    armGroup.add(thumb);

    group.add(armGroup);
  }
  return group;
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

    // Blinking state
    this.eyelids = [];
    this.brows = [];
    this.nextBlinkAt = 1.5 + Math.random() * 3.5;
    this.blinkPhase = 0; // 0 = open, >0 = closing/opening

    // Cigarette ember material (if smoking character)
    this.emberMat = null;

    // Action timers
    this.cardThrowAnim = 0;
    this.accuseAnim = 0;
    this.rouletteAnim = null;

    this.buildMesh();
  }

  buildMesh() {
    const { furColor, snoutColor, jacketColor, accentColor, eyeColor } = this.spec;
    const furMat = mat(furColor, 0.84, 0.02);
    const snoutMat = mat(snoutColor, 0.78, 0.03);
    const jacketMat = mat(jacketColor, 0.7, 0.14);
    const shirtMat = mat(0xded3c1, 0.85, 0.02);
    const accentMat = mat(accentColor, 0.55, 0.22);
    const darkMat = mat(0x110e0e, 0.35, 0.25);
    const corneaMat = new THREE.MeshStandardMaterial({
      color: eyeColor,
      emissive: eyeColor,
      emissiveIntensity: 0.65,
      roughness: 0.08,
      metalness: 0.1
    });
    const pupilMat = new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05 });

    // Wooden pub chair with slatted backrest
    const chairWood = mat(0x2e1a10, 0.7, 0.06);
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

    // Sculpted broader shoulders + jacket torso
    const torsoScale = this.characterId === 'toar' ? 1.2 : this.characterId === 'bristle' ? 1.15 : this.characterId === 'foxy' ? 0.88 : 1.02;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.245 * torsoScale, 0.205 * torsoScale, 0.62, 14), jacketMat);
    torso.position.set(0, 0.34, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyPivot.add(torso);

    // Rounded shoulder pads
    for (const side of [-1, 1]) {
      const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.115 * torsoScale, 12, 10), jacketMat);
      shoulder.position.set(side * 0.235 * torsoScale, 0.57, 0.01);
      shoulder.castShadow = true;
      this.bodyPivot.add(shoulder);
    }

    // Inner dress shirt V + tie / scarf / butcher apron
    const shirtV = new THREE.Mesh(new THREE.BoxGeometry(0.16 * torsoScale, 0.34, 0.055), shirtMat);
    shirtV.position.set(0, 0.43, 0.195 * torsoScale);
    this.bodyPivot.add(shirtV);

    const tie = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.28, 0.068), accentMat);
    tie.position.set(0, 0.41, 0.2 * torsoScale);
    this.bodyPivot.add(tie);

    // Raised jacket lapels
    for (const side of [-1, 1]) {
      const lapel = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.32, 0.06), jacketMat);
      lapel.position.set(side * 0.095 * torsoScale, 0.44, 0.205 * torsoScale);
      lapel.rotation.z = side * 0.24;
      this.bodyPivot.add(lapel);
    }

    // Studded collar for Scubby
    if (this.characterId === 'scubby') {
      const collar = new THREE.Mesh(new THREE.TorusGeometry(0.115, 0.022, 8, 16), accentMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, 0.66, 0.02);
      this.bodyPivot.add(collar);
    }

    // Neck Pivot (with Liar's Bar elastic stretch!)
    this.neckPivot = new THREE.Group();
    this.neckPivot.position.set(0, 0.66, 0.02);
    this.bodyPivot.add(this.neckPivot);

    this.neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.115, 0.17, 12), furMat);
    this.neckMesh.position.set(0, 0.065, 0);
    this.neckPivot.add(this.neckMesh);

    // Head Group
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.19, 0.02);
    this.neckPivot.add(this.headGroup);

    const headGeo = this.characterId === 'toar'
      ? new THREE.BoxGeometry(0.32, 0.3, 0.31)
      : new THREE.SphereGeometry(0.19, 18, 16);
    const cranium = new THREE.Mesh(headGeo, furMat);
    cranium.scale.set(1.0, 1.04, 1.02);
    cranium.castShadow = true;
    this.headGroup.add(cranium);

    // Cheek puffs for more sculpted silhouette
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.095, 10, 10), furMat);
      cheek.position.set(side * 0.115, -0.045, 0.09);
      this.headGroup.add(cheek);
    }

    // Expressive Eyes with Glossy Cornea, Pupils, Specular Glint, Blinking Eyelids & Brows
    for (const side of [-1, 1]) {
      const socket = new THREE.Mesh(new THREE.SphereGeometry(0.046, 12, 12), darkMat);
      socket.position.set(side * 0.078, 0.038, 0.142);
      this.headGroup.add(socket);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 12), corneaMat);
      eye.position.set(side * 0.078, 0.038, 0.172);
      this.headGroup.add(eye);

      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.013, 8, 8), pupilMat);
      pupil.position.set(side * 0.078, 0.038, 0.194);
      this.headGroup.add(pupil);

      // Animated Eyelid cap
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), furMat);
      lid.position.set(side * 0.078, 0.042, 0.172);
      lid.rotation.x = -0.85; // open position
      this.headGroup.add(lid);
      this.eyelids.push(lid);

      // Expressive Brow ridge
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.082, 0.024, 0.036), darkMat);
      brow.position.set(side * 0.078, 0.086, 0.168);
      brow.rotation.z = side * -0.18;
      this.headGroup.add(brow);
      this.brows.push({ mesh: brow, side });
    }

    // Species-specific snout & ears/horns
    if (this.characterId === 'foxy') {
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.082, 0.25, 12), snoutMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, -0.02, 0.235);
      this.headGroup.add(snout);

      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), darkMat);
      nose.position.set(0, -0.015, 0.35);
      this.headGroup.add(nose);

      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.072, 0.25, 5), furMat);
        ear.position.set(side * 0.12, 0.23, -0.02);
        ear.rotation.z = side * -0.22;
        this.headGroup.add(ear);

        const earTip = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.1, 5), darkMat);
        earTip.position.set(side * 0.14, 0.31, -0.02);
        earTip.rotation.z = side * -0.22;
        this.headGroup.add(earTip);
      }
    } else if (this.characterId === 'bristle') {
      const snout = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.092, 0.12, 14), snoutMat);
      snout.rotation.x = Math.PI / 2;
      snout.position.set(0, -0.022, 0.205);
      this.headGroup.add(snout);

      for (const side of [-1, 1]) {
        const nostril = new THREE.Mesh(new THREE.SphereGeometry(0.019, 8, 8), darkMat);
        nostril.position.set(side * 0.032, -0.022, 0.262);
        this.headGroup.add(nostril);

        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.115, 0.085, 0.032), furMat);
        ear.position.set(side * 0.18, 0.115, 0.02);
        ear.rotation.z = side * -0.5;
        ear.rotation.x = 0.32;
        this.headGroup.add(ear);
      }
    } else if (this.characterId === 'toar') {
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.125, 0.17), snoutMat);
      snout.position.set(0, -0.04, 0.205);
      this.headGroup.add(snout);

      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.036, 0.0085, 10, 18), mat(0xd99026, 0.22, 0.92));
      ring.position.set(0, -0.078, 0.292);
      this.headGroup.add(ring);

      const hornMat = mat(0xeadfc8, 0.42, 0.05);
      for (const side of [-1, 1]) {
        const hornBase = new THREE.Mesh(new THREE.ConeGeometry(0.044, 0.29, 12), hornMat);
        hornBase.position.set(side * 0.22, 0.15, 0.02);
        hornBase.rotation.z = side * -0.92;
        hornBase.rotation.x = 0.26;
        this.headGroup.add(hornBase);
      }
    } else {
      // Scubby (Dog)
      const snout = new THREE.Mesh(new THREE.BoxGeometry(0.145, 0.105, 0.19), snoutMat);
      snout.position.set(0, -0.025, 0.215);
      this.headGroup.add(snout);

      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.033, 10, 10), darkMat);
      nose.position.set(0, 0.006, 0.312);
      this.headGroup.add(nose);

      for (const side of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.21, 0.095), mat(0x6b4c32, 0.85));
        ear.position.set(side * 0.185, 0.015, -0.01);
        ear.rotation.z = side * 0.28;
        this.headGroup.add(ear);
      }
    }

    // Articulated Jaw (driven by WebRTC voice RMS lip-sync!)
    this.jawPivot = new THREE.Group();
    this.jawPivot.position.set(0, -0.082, 0.08);
    this.headGroup.add(this.jawPivot);

    const jawMesh = new THREE.Mesh(new THREE.BoxGeometry(0.135, 0.046, 0.155), snoutMat);
    jawMesh.position.set(0, -0.01, 0.082);
    this.jawPivot.add(jawMesh);

    // Lit cigarette with glowing ember for Scubby & Bristle (picks up Bloom!)
    if (this.characterId === 'scubby' || this.characterId === 'bristle') {
      const cigGroup = new THREE.Group();
      cigGroup.position.set(0.055, -0.01, 0.18);
      cigGroup.rotation.set(0.15, 0.32, -0.1);

      const cigBody = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.085, 8), mat(0xf2ede0, 0.85));
      cigBody.rotation.x = Math.PI / 2;
      cigBody.position.z = 0.042;
      cigGroup.add(cigBody);

      this.emberMat = new THREE.MeshStandardMaterial({
        color: 0xff3b00,
        emissive: 0xff3b00,
        emissiveIntensity: 2.4,
        roughness: 0.4
      });
      const ember = new THREE.Mesh(new THREE.SphereGeometry(0.0062, 8, 8), this.emberMat);
      ember.position.z = 0.086;
      cigGroup.add(ember);
      this.jawPivot.add(cigGroup);
    }

    // Left Arm (resting on table)
    this.leftArmPivot = new THREE.Group();
    this.leftArmPivot.position.set(-0.27 * torsoScale, 0.56, 0.04);
    this.bodyPivot.add(this.leftArmPivot);

    const leftArm = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.058, 0.54, 12), jacketMat);
    leftArm.position.set(0, -0.18, 0.22);
    leftArm.rotation.x = -0.95;
    leftArm.castShadow = true;
    this.leftArmPivot.add(leftArm);

    const leftHand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), furMat);
    leftHand.position.set(0, -0.24, 0.47);
    this.leftArmPivot.add(leftHand);

    // Right Arm (holds cards / lifts revolver to temple!)
    this.rightArmPivot = new THREE.Group();
    this.rightArmPivot.position.set(0.27 * torsoScale, 0.56, 0.04);
    this.bodyPivot.add(this.rightArmPivot);

    const rightArm = new THREE.Mesh(new THREE.CylinderGeometry(0.066, 0.058, 0.54, 12), jacketMat);
    rightArm.position.set(0, -0.18, 0.22);
    rightArm.rotation.x = -0.95;
    rightArm.castShadow = true;
    this.rightArmPivot.add(rightArm);

    const rightHand = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 10), furMat);
    rightHand.position.set(0, -0.24, 0.47);
    this.rightArmPivot.add(rightHand);

    // Revolver in right hand (uses Blender 4.5 revolver.glb!)
    this.revolver = createRevolverMesh();
    this.revolver.group.position.set(-0.04, -0.2, 0.52);
    this.revolver.group.rotation.set(0.2, -0.4, 0);
    this.revolver.group.visible = false;
    this.rightArmPivot.add(this.revolver.group);

    // Table revolver prop resting on the table in front of the player when idle
    this.tableRevolver = createRevolverMesh();
    this.tableRevolver.group.position.set(0.32, 0.775, 0.66);
    this.tableRevolver.group.rotation.set(0, 0.85, Math.PI / 2);
    this.tableRevolver.group.scale.setScalar(0.88);
    this.root.add(this.tableRevolver.group);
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
      this.bodyPivot.rotation.set(0, 0, 0);
      this.bodyPivot.position.set(0, 0.52, -0.04);
      this.revolver.group.visible = false;
      this.tableRevolver.group.visible = true;
    }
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
      onTriggerPull
    };
    this.revolver.group.visible = true;
    this.tableRevolver.group.visible = false;
  }

  getHeadWorldPosition(out = new THREE.Vector3()) {
    return this.headGroup.getWorldPosition(out);
  }

  update(dt, time) {
    // 1. Death slump / ragdoll-inspired collapse
    if (!this.alive) {
      this.deathProgress = Math.min(1, this.deathProgress + dt * 2.4);
      const ease = 1 - Math.pow(1 - this.deathProgress, 3);
      this.bodyPivot.rotation.x = THREE.MathUtils.lerp(0, 0.94, ease);
      this.bodyPivot.rotation.z = THREE.MathUtils.lerp(0, this.deathSide * 0.38, ease);
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, 0.55, dt * 6);
      this.jawPivot.rotation.x = 0.25;
      for (const lid of this.eyelids) lid.rotation.x = 0.25; // closed eyes
      this.revolver.flashMat.opacity = Math.max(0, this.revolver.flashMat.opacity - dt * 8);
      this.revolver.flashLight.intensity = Math.max(0, this.revolver.flashLight.intensity - dt * 60);
      return;
    }

    // 2. Idle breathing + subtle lean forward during throw/accuse
    const breath = Math.sin(time * 2.1 + this.idlePhase);
    let leanX = breath * 0.015;
    if (this.cardThrowAnim > 0) leanX += Math.sin(this.cardThrowAnim * Math.PI) * 0.14;
    if (this.accuseAnim > 0) {
      this.accuseAnim = Math.max(0, this.accuseAnim - dt * 1.1);
      leanX += Math.sin(this.accuseAnim * Math.PI) * 0.22;
    }

    this.bodyPivot.position.y = 0.52 + breath * 0.009;
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, leanX, Math.min(1, dt * 10));
    this.bodyPivot.rotation.z = 0;

    // Cigarette ember breathing pulse
    if (this.emberMat) {
      this.emberMat.emissiveIntensity = 1.8 + Math.sin(time * 2.4 + this.idlePhase) * 0.9;
    }

    // 3. Natural eye blinking every 3-5.5 seconds
    if (time >= this.nextBlinkAt && this.blinkPhase === 0) {
      this.blinkPhase = 0.001;
      this.nextBlinkAt = time + 2.8 + Math.random() * 3.5;
    }
    let lidRot = -0.85;
    if (this.blinkPhase > 0) {
      this.blinkPhase += dt * 7.5;
      if (this.blinkPhase >= Math.PI) {
        this.blinkPhase = 0;
      } else {
        lidRot = THREE.MathUtils.lerp(-0.85, 0.2, Math.sin(this.blinkPhase));
      }
    }
    for (const lid of this.eyelids) {
      lid.rotation.x = lidRot;
    }

    // Furrow eyebrows intensely during accuse or roulette
    const anger = this.rouletteAnim ? 0.34 : this.accuseAnim > 0 ? 0.36 : 0.18;
    for (const b of this.brows) {
      b.mesh.rotation.z = THREE.MathUtils.lerp(b.mesh.rotation.z, b.side * -anger, Math.min(1, dt * 8));
    }

    // 4. Smooth head tracking + signature Liar's Bar elastic neck stretch!
    const prevYaw = this.currentYaw;
    this.currentYaw = THREE.MathUtils.lerp(this.currentYaw, this.targetYaw, Math.min(1, dt * 11));
    this.currentPitch = THREE.MathUtils.lerp(this.currentPitch, this.targetPitch, Math.min(1, dt * 11));
    const angularSpeed = Math.abs(this.currentYaw - prevYaw) / Math.max(dt, 0.001);
    const stretch = 1 + Math.min(0.28, angularSpeed * 0.035 + Math.abs(this.currentYaw) * 0.04);

    this.neckPivot.scale.y = THREE.MathUtils.lerp(this.neckPivot.scale.y, stretch, Math.min(1, dt * 10));
    this.neckPivot.rotation.y = this.currentYaw * 0.45;
    this.headGroup.rotation.y = this.currentYaw * 0.55;
    this.headGroup.rotation.x = this.currentPitch;
    this.headGroup.rotation.z = -this.currentYaw * 0.08;

    // 5. Voice RMS jaw lip-sync
    const targetJaw = this.mouthLevel * 0.42;
    this.jawPivot.rotation.x = THREE.MathUtils.lerp(this.jawPivot.rotation.x, targetJaw, Math.min(1, dt * 20));

    // 6. Card throw arm swipe
    if (this.cardThrowAnim > 0) {
      this.cardThrowAnim = Math.max(0, this.cardThrowAnim - dt * 2.4);
      const swing = Math.sin(this.cardThrowAnim * Math.PI);
      this.rightArmPivot.rotation.x = -swing * 0.55;
      this.rightArmPivot.rotation.y = -swing * 0.35;
    } else if (!this.rouletteAnim) {
      this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(this.rightArmPivot.rotation.x, 0, dt * 8);
      this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(this.rightArmPivot.rotation.y, 0, dt * 8);
      this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(this.rightArmPivot.rotation.z, 0, dt * 8);
    }

    // 7. Russian Roulette dramatic animation sequence
    if (this.rouletteAnim) {
      this.rouletteAnim.elapsed += dt;
      const t = this.rouletteAnim.elapsed;

      if (t < 1.0) {
        const k = Math.min(1, t / 0.85);
        const ease = 1 - Math.pow(1 - k, 3);
        this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(0, -1.25, ease);
        this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(0, 0.65, ease);
        this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(0, -0.45, ease);
        this.revolver.group.rotation.set(0.3, -1.55, 0.2);
        this.revolver.cylinder.rotation.z += dt * 18;
      } else if (t < 1.95) {
        const jitter = (Math.random() - 0.5) * 0.032;
        this.rightArmPivot.rotation.x = -1.25 + jitter;
        this.rightArmPivot.rotation.z = -0.45 + jitter;
      } else {
        if (!this.rouletteAnim.pulled) {
          this.rouletteAnim.pulled = true;
          this.rouletteAnim.onTriggerPull?.(this.rouletteAnim.fired);
          if (this.rouletteAnim.fired) {
            this.revolver.flashMat.opacity = 1;
            this.revolver.flashLight.intensity = 12;
            this.alive = false;
          }
        }
        if (!this.rouletteAnim.fired) {
          const k = Math.min(1, (t - 2.3) / 0.8);
          if (k > 0) {
            this.rightArmPivot.rotation.x = THREE.MathUtils.lerp(-1.25, 0, k);
            this.rightArmPivot.rotation.y = THREE.MathUtils.lerp(0.65, 0, k);
            this.rightArmPivot.rotation.z = THREE.MathUtils.lerp(-0.45, 0, k);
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
