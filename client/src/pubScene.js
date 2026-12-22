import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SEAT_POSITIONS } from '../../shared/constants.js';
import {
  getCardBackTexture,
  getCardFaceTexture,
  createFeltMaps,
  createWoodMaps,
  createBrickMaps,
  createLeatherMaps,
  createNeonSignTexture,
  createSecondaryNeonTexture,
  createSmokeCloudTexture,
  createContactShadowTexture,
  createNoirPosterTexture,
  createDartboardTexture,
  createMirrorTexture
} from './cardTextures.js';
import {
  CharacterAvatar,
  createRevolverMesh,
  createFirstPersonHands,
  createBackgroundPatron,
  createBartender,
  createDiceCupMesh,
  createPoisonVialMesh,
  createDieMesh,
  cloneBlenderProp,
  preloadBlenderProps
} from './characterBuilder.js';

const CARD_W = 0.175;
const CARD_H = 0.248;
const CARD_THICK = 0.006;

export const QUALITY_PRESETS = {
  high: { label: 'Alta (Noir+Bloom)', maxPixelRatio: 1.5, bloom: true, noirGrade: true },
  balanced: { label: '60 FPS (Noir)', maxPixelRatio: 1.25, bloom: false, noirGrade: true },
  turbo: { label: 'Turbo', maxPixelRatio: 1.0, bloom: false, noirGrade: false }
};

// Single ultra-fast Noir Cinema Shader: Filmic S-Curve + Teal/Orange Grading + 35mm Grain + Tension Chromatic Aberration
const NoirGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uGrain: { value: 0.036 },
    uChromatic: { value: 0.0 }
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uGrain;
    uniform float uChromatic;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      float dist = length(dir);
      vec2 shift = dir * uChromatic * 0.018;

      float r = texture2D(tDiffuse, vUv + shift).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - shift).b;
      vec3 col = vec3(r, g, b);

      // Subtle Teal shadows & Warm Amber highlights (Film Noir split-tone)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.92, 0.98, 1.08);
      vec3 highlightTint = vec3(1.06, 0.99, 0.90);
      col *= mix(shadowTint, highlightTint, smoothstep(0.12, 0.72, luma));

      // Filmic S-curve contrast punch
      col = mix(col, col * col * (3.0 - 2.0 * col), 0.18);

      // Subtle 35mm film grain
      float grain = (rand(vUv * vec2(800.0, 450.0) + fract(uTime * 17.3)) - 0.5) * uGrain;
      col += grain * (0.65 + dist * 0.7);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

function createCardMesh(cardType) {
  const geo = new THREE.BoxGeometry(CARD_W, CARD_H, CARD_THICK);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0xe0d0b4, roughness: 0.72 });
  const frontMat = new THREE.MeshStandardMaterial({
    map: getCardFaceTexture(cardType),
    roughness: 0.36,
    metalness: 0.04,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0
  });
  const backMat = new THREE.MeshStandardMaterial({
    map: getCardBackTexture(),
    roughness: 0.48,
    metalness: 0.08
  });

  const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat]);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.frontMat = frontMat;
  return mesh;
}

// Custom ultra-cheap GLSL fake volumetric light cone (~0.1 ms GPU!)
function createVolumetricCone() {
  const geo = new THREE.ConeGeometry(2.15, 2.75, 28, 1, true);
  geo.translate(0, -1.375, 0);

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uColor: { value: new THREE.Color(0xffbe6b) },
      uTime: { value: 0 },
      uOpacity: { value: 0.14 }
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 viewDir = normalize(vViewPos);
        float fresnel = pow(abs(dot(normalize(vNormal), viewDir)), 1.75);
        float vertical = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        float wisp = 0.85 + 0.15 * sin(vUv.x * 18.85 + uTime * 0.65) * cos(vUv.y * 9.0 - uTime * 0.45);
        float alpha = fresnel * vertical * wisp * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = 2;
  return { mesh, mat };
}

function buildDarkPubEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0a090b);

  const topLight = new THREE.Mesh(
    new THREE.CircleGeometry(1.8, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.3, 1.2) })
  );
  topLight.position.set(0, 4, 0);
  topLight.rotation.x = Math.PI / 2;
  envScene.add(topLight);

  const coolPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.38, 0.58, 0.92) })
  );
  coolPanel.position.set(5, 1.8, 0);
  coolPanel.rotation.y = -Math.PI / 2;
  envScene.add(coolPanel);

  const redPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 1.6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.1, 0.35, 0.25) })
  );
  redPanel.position.set(0, 2.5, -5);
  envScene.add(redPanel);

  const coolLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 2.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.48, 0.78) })
  );
  coolLeft.position.set(-5, 2.0, 0.5);
  coolLeft.rotation.y = Math.PI / 2;
  envScene.add(coolLeft);

  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
  return envTex;
}

export class PubScene {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.qualityKey = 'balanced';
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY_PRESETS[this.qualityKey].maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.14;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b0807);
    this.scene.fog = new THREE.FogExp2(0x0b0807, 0.045);
    this.scene.environment = buildDarkPubEnvMap(this.renderer);

    this.baseFov = 58;
    this.targetFov = 58;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, window.innerWidth / window.innerHeight, 0.08, 42);
    this.camera.position.set(0, 2.2, 3.8);

    // Post-processing: RenderPass -> UnrealBloomPass -> OutputPass (ToneMap + sRGB) -> NoirGradeShader (LDR!)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
      0.34,
      0.45,
      0.82
    );
    this.bloomPass.enabled = QUALITY_PRESETS[this.qualityKey].bloom;
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());
    this.noirPass = new ShaderPass(NoirGradeShader);
    this.noirPass.enabled = QUALITY_PRESETS[this.qualityKey].noirGrade;
    this.composer.addPass(this.noirPass);

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(0, 0);
    this.tmpVec3 = new THREE.Vector3();
    this.tmpFwd = new THREE.Vector3();

    this.fpsFrames = 0;
    this.fpsLastSample = performance.now();
    this.currentFps = 60;

    this.mode = 'LOBBY';
    this.mySeatIndex = 0;
    this.myCharacterId = 'scubby';
    this.camBaseYaw = 0;
    this.dragYawOffset = 0;
    this.dragPitchOffset = 0;
    this.parallaxYaw = 0;
    this.parallaxPitch = -0.22;
    this.isRightDragging = false;
    this.lastMouse = { x: 0, y: 0 };
    this.lastLookSentAt = 0;
    this.cameraShake = 0;
    this.chromaticBurst = 0;
    this.focusOverride = null;

    this.fpRevolver = createRevolverMesh();
    this.fpRevolver.group.visible = false;
    this.fpRevolverAnim = null;
    this.camera.add(this.fpRevolver.group);

    // First-person glowing green poison vial (shown when YOU drink poison in Liar's Dice!)
    this.fpPoisonVial = createPoisonVialMesh();
    this.fpPoisonVial.visible = false;
    this.fpPoisonAnim = null;
    this.camera.add(this.fpPoisonVial);
    this.scene.add(this.camera);

    // Local Player 3D Dice Cup + 5 Real 3D Dice (Liar's Dice mode!)
    this.gameMode = 'DECK';
    this.myDiceGroup = new THREE.Group();
    this.myDiceGroup.visible = false;
    this.scene.add(this.myDiceGroup);
    this.myCupPivot = new THREE.Group();
    this.myCupPivot.position.set(0, 0.762, 0.92);
    this.myCupPivot.add(createDiceCupMesh());
    this.myDiceGroup.add(this.myCupPivot);
    this.myDiceMeshesGroup = new THREE.Group();
    this.myDiceMeshesGroup.position.set(0, 0.785, 0.92);
    this.myDiceGroup.add(this.myDiceMeshesGroup);
    this.myPoisonVials = [];
    for (let v = 0; v < 2; v++) {
      const vial = createPoisonVialMesh();
      vial.position.set(0.24 + v * 0.095, 0.762, 0.64);
      this.myDiceGroup.add(vial);
      this.myPoisonVials.push(vial);
    }
    this.peekingDice = false;
    this.myDiceSignature = '';

    this.avatars = new Map();
    this.handGroup = new THREE.Group();
    this.scene.add(this.handGroup);
    this.fpHandsMesh = null;
    this.handMeshes = [];
    this.handSignature = '';
    this.selectedCardIds = new Set();
    this.hoveredCardId = null;
    this.canSelectCards = false;

    this.handLight = new THREE.PointLight(0xffe4b8, 1.5, 2.0);
    this.handLight.position.set(0, 1.45, 0.36);
    this.handGroup.add(this.handLight);

    this.pileGroup = new THREE.Group();
    this.scene.add(this.pileGroup);
    this.flyingCards = [];
    this.revealCards = [];

    this.tablePropsGroup = new THREE.Group();
    this.scene.add(this.tablePropsGroup);
    this.lampShadeSlot = new THREE.Group();
    this.contactShadowTex = createContactShadowTexture();

    this.smokeSprites = [];
    this.ashtraySmokeSprites = [];
    this.bgPatrons = [];
    this.bartender = null;
    this.lampPivot = null;
    this.lampLight = null;
    this.volumetricCone = null;
    this.ceilingFan = null;
    this.neonLight = null;

    this.buildPubEnvironment();
    this.bindInputEvents();

    // Load all 9 Blender 4.5 .glb assets (props + 4 organic characters!) and swap seamlessly
    preloadBlenderProps().then(() => {
      this.populateTableProps();
      this.mountBlenderCageLamp();
      for (const entry of this.avatars.values()) {
        entry.avatar.refreshBlenderAssets();
      }
      this.camera.remove(this.fpRevolver.group);
      this.fpRevolver = createRevolverMesh();
      this.fpRevolver.group.visible = false;
      this.camera.add(this.fpRevolver.group);

      this.camera.remove(this.fpPoisonVial);
      this.fpPoisonVial = createPoisonVialMesh();
      this.fpPoisonVial.visible = false;
      this.camera.add(this.fpPoisonVial);

      while (this.myCupPivot.children.length) this.myCupPivot.remove(this.myCupPivot.children[0]);
      this.myCupPivot.add(createDiceCupMesh());
      for (const v of this.myPoisonVials) this.myDiceGroup.remove(v);
      this.myPoisonVials = [];
      for (let i = 0; i < 2; i++) {
        const vial = createPoisonVialMesh();
        vial.position.set(0.24 + i * 0.095, 0.762, 0.64);
        this.myDiceGroup.add(vial);
        this.myPoisonVials.push(vial);
      }
    });

    window.addEventListener('resize', () => this.onResize());
  }

  setQuality(key) {
    if (!QUALITY_PRESETS[key]) return;
    this.qualityKey = key;
    const preset = QUALITY_PRESETS[key];
    this.bloomPass.enabled = preset.bloom;
    this.noirPass.enabled = preset.noirGrade;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, preset.maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.setSize(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5));
  }

  addContactShadow(parent, x, y, z, radius = 0.14) {
    const disc = new THREE.Mesh(
      new THREE.PlaneGeometry(radius * 2, radius * 2),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.75
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, y, z);
    parent.add(disc);
  }

  mountBlenderCageLamp() {
    while (this.lampShadeSlot.children.length) {
      this.lampShadeSlot.remove(this.lampShadeSlot.children[0]);
    }
    const glbLamp = cloneBlenderProp('cage_lamp');
    if (glbLamp) {
      glbLamp.position.set(0, -1.92, 0);
      this.lampShadeSlot.add(glbLamp);
    } else {
      const shade = new THREE.Mesh(
        new THREE.ConeGeometry(0.5, 0.32, 24, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x26201c, roughness: 0.35, metalness: 0.82, side: THREE.DoubleSide })
      );
      shade.position.set(0, -1.85, 0);
      this.lampShadeSlot.add(shade);
    }
  }

  populateTableProps() {
    while (this.tablePropsGroup.children.length > 0) {
      this.tablePropsGroup.remove(this.tablePropsGroup.children[0]);
    }
    this.ashtraySmokeSprites = [];

    const brassMat = new THREE.MeshStandardMaterial({ color: 0x997333, roughness: 0.28, metalness: 0.92 });

    // 4 Recessed Brass Cup-Holder Rings + Blender Whiskey Glasses
    const glassAngles = [0.65, 2.2, 3.85, 5.4];
    for (const ang of glassAngles) {
      const gx = Math.cos(ang) * 0.96;
      const gz = Math.sin(ang) * 0.96;
      this.addContactShadow(this.tablePropsGroup, gx, 0.762, gz, 0.088);

      const holder = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.007, 8, 20), brassMat);
      holder.rotation.x = Math.PI / 2;
      holder.position.set(gx, 0.764, gz);
      this.tablePropsGroup.add(holder);

      const glbGlass = cloneBlenderProp('whiskey_glass');
      if (glbGlass) {
        glbGlass.position.set(gx, 0.762, gz);
        glbGlass.rotation.y = ang;
        this.tablePropsGroup.add(glbGlass);
      } else {
        const glass = new THREE.Mesh(
          new THREE.CylinderGeometry(0.044, 0.036, 0.095, 12),
          new THREE.MeshStandardMaterial({ color: 0xe6ad63, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.72 })
        );
        glass.position.set(gx, 0.808, gz);
        this.tablePropsGroup.add(glass);
      }
    }

    // Center Bourbon Bottle (Blender 4.5 whiskey_bottle.glb!)
    this.addContactShadow(this.tablePropsGroup, -0.44, 0.762, -0.32, 0.11);
    const glbBottle = cloneBlenderProp('whiskey_bottle');
    if (glbBottle) {
      glbBottle.position.set(-0.44, 0.762, -0.32);
      glbBottle.rotation.y = 0.45;
      this.tablePropsGroup.add(glbBottle);
    }

    // Aged Brass Ashtray + Rising Smoke Wisp (Blender 4.5 ashtray.glb!)
    this.addContactShadow(this.tablePropsGroup, 0.46, 0.762, -0.34, 0.13);
    const glbAshtray = cloneBlenderProp('ashtray');
    if (glbAshtray) {
      glbAshtray.position.set(0.46, 0.762, -0.34);
      glbAshtray.rotation.y = 0.6;
      this.tablePropsGroup.add(glbAshtray);
    } else {
      const ashtray = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.076, 0.025, 16),
        brassMat
      );
      ashtray.position.set(0.46, 0.775, -0.34);
      this.tablePropsGroup.add(ashtray);
    }

    const smokeTex = createSmokeCloudTexture();
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.15, depthWrite: false, color: 0xddd2c6 })
      );
      sp.position.set(0.46, 0.84 + s * 0.16, -0.34);
      sp.scale.set(0.11, 0.11, 1);
      this.tablePropsGroup.add(sp);
      this.ashtraySmokeSprites.push({ sprite: sp, phase: s / 3 });
    }

    // 18 Scattered Poker Chips / Tarnished Coins via InstancedMesh (1 draw call!)
    const chipGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.006, 14);
    const chipMat = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.35 });
    const chips = new THREE.InstancedMesh(chipGeo, chipMat, 18);
    const dummy = new THREE.Object3D();
    const chipPalette = [0x991b1b, 0xd97706, 0x1e3a5f, 0xd6ccb8];
    const tmpCol = new THREE.Color();
    const stacks = [
      [-0.54, 0.36, 5],
      [0.52, 0.42, 4],
      [-0.36, -0.52, 5],
      [0.34, -0.50, 4]
    ];
    let idx = 0;
    for (const [sx, sz, count] of stacks) {
      for (let k = 0; k < count && idx < 18; k++) {
        dummy.position.set(
          sx + (Math.random() - 0.5) * 0.012,
          0.765 + k * 0.0065,
          sz + (Math.random() - 0.5) * 0.012
        );
        dummy.rotation.set(0, Math.random() * Math.PI, 0);
        dummy.updateMatrix();
        chips.setMatrixAt(idx, dummy.matrix);
        tmpCol.setHex(chipPalette[(idx + k) % chipPalette.length]);
        chips.setColorAt(idx, tmpCol);
        idx++;
      }
    }
    chips.instanceMatrix.needsUpdate = true;
    chips.instanceColor.needsUpdate = true;
    this.tablePropsGroup.add(chips);
  }

  buildPubEnvironment() {
    const woodMaps = createWoodMaps(5);
    const feltMaps = createFeltMaps();
    const brickMaps = createBrickMaps(4, 2);
    const leatherMaps = createLeatherMaps();

    // 1. TEAL & ORANGE UNDERGROUND NOIR LIGHTING (1 shadow caster for 60 FPS!)
    const hemi = new THREE.HemisphereLight(0x4b658c, 0x18100c, 0.68);
    this.scene.add(hemi);

    // Swaying Industrial Wire-Cage Pendant Lamp
    this.lampPivot = new THREE.Group();
    this.lampPivot.position.set(0, 5.2, 0);
    this.scene.add(this.lampPivot);

    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 1.82, 8),
      new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.8 })
    );
    cord.position.set(0, -0.91, 0);
    this.lampPivot.add(cord);

    this.lampPivot.add(this.lampShadeSlot);
    this.mountBlenderCageLamp();

    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 12, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.9, 1.1) })
    );
    bulb.position.set(0, -1.96, 0);
    this.lampPivot.add(bulb);

    this.lampLight = new THREE.SpotLight(0xffc36e, 36, 15, Math.PI * 0.42, 0.56, 1.25);
    this.lampLight.position.set(0, -1.96, 0);
    this.lampLight.castShadow = true;
    this.lampLight.shadow.mapSize.set(1024, 1024);
    this.lampLight.shadow.bias = -0.0004;
    this.lampPivot.add(this.lampLight);

    const lampTarget = new THREE.Object3D();
    lampTarget.position.set(0, -4.46, 0);
    this.lampPivot.add(lampTarget);
    this.lampLight.target = lampTarget;

    const faceFill = new THREE.PointLight(0xffb85c, 2.7, 7.5, 1.6);
    faceFill.position.set(0, -2.58, 0);
    this.lampPivot.add(faceFill);

    this.volumetricCone = createVolumetricCone();
    this.volumetricCone.mesh.position.set(0, -1.96, 0);
    this.lampPivot.add(this.volumetricCone.mesh);

    // Crimson back-bar neon rim light + cool blue window moonlight rim!
    this.neonLight = new THREE.PointLight(0xef4444, 6.2, 12, 1.4);
    this.neonLight.position.set(0, 2.9, -5.0);
    this.scene.add(this.neonLight);

    const shelfGlow = new THREE.PointLight(0xf59e0b, 3.0, 8.5, 1.5);
    shelfGlow.position.set(0, 2.05, -5.6);
    this.scene.add(shelfGlow);

    const moonlightL = new THREE.PointLight(0x38bdf8, 3.4, 10, 1.5);
    moonlightL.position.set(-5.4, 3.1, 0.2);
    this.scene.add(moonlightL);

    // 2. UNDERGROUND BRICK PUB ARCHITECTURE + HEAVY CEILING TIMBER BEAMS
    const floorMat = new THREE.MeshStandardMaterial({
      map: woodMaps.map,
      normalMap: woodMaps.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughnessMap: woodMaps.roughnessMap,
      roughness: 0.82,
      metalness: 0.06
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshStandardMaterial({ color: 0x120c0a, roughness: 0.95 })
    );
    ceil.position.y = 5.25;
    ceil.rotation.x = Math.PI / 2;
    this.scene.add(ceil);

    // Heavy dark wooden ceiling beams
    const beamMat = new THREE.MeshStandardMaterial({ color: 0x1e110a, roughness: 0.78 });
    for (const bz of [-4.4, -2.2, 0, 2.2, 4.4]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.28, 0.26), beamMat);
      beam.position.set(0, 5.12, bz);
      this.scene.add(beam);
    }

    // Exposed weathered brick walls + dark wood wainscoting
    const brickWallMat = new THREE.MeshStandardMaterial({
      map: brickMaps.map,
      normalMap: brickMaps.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: brickMaps.roughnessMap,
      roughness: 0.92
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e120b, roughness: 0.68, metalness: 0.06 });
    const walls = [
      { pos: [0, 2.65, -6.4], rot: 0 },
      { pos: [0, 2.65, 6.4], rot: Math.PI },
      { pos: [-6.4, 2.65, 0], rot: Math.PI / 2 },
      { pos: [6.4, 2.65, 0], rot: -Math.PI / 2 }
    ];
    for (const w of walls) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 5.5), brickWallMat);
      wall.position.set(...w.pos);
      wall.rotation.y = w.rot;
      wall.receiveShadow = true;
      this.scene.add(wall);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(13.0, 1.35, 0.09), trimMat);
      panel.position.set(w.pos[0], 0.68, w.pos[2]);
      panel.rotation.y = w.rot;
      this.scene.add(panel);
    }

    for (const [px, pz] of [[-6.2, -6.2], [6.2, -6.2], [-6.2, 6.2], [6.2, 6.2]]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 0.45), beamMat);
      pillar.position.set(px, 2.7, pz);
      this.scene.add(pillar);
    }

    // 3. TALL PUB WINDOWS WITH VENETIAN BLINDS & COOL BLUE STREETLIGHT SHAFTS!
    const winGlassMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.56, 0.92) });
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    for (const side of [-1, 1]) {
      const winGroup = new THREE.Group();
      winGroup.position.set(side * 6.32, 3.05, 0.0);
      winGroup.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;

      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.05, 0.08), beamMat);
      winGroup.add(winFrame);

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 1.85), winGlassMat);
      pane.position.z = 0.045;
      winGroup.add(pane);

      // Horizontal Venetian Blind Slats
      for (let s = 0; s < 10; s++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.045, 0.06), beamMat);
        slat.position.set(0, -0.78 + s * 0.175, 0.065);
        slat.rotation.x = 0.42;
        winGroup.add(slat);
      }

      // Diagonal cool moonlight shaft angling down into the smoky room
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 4.2), shaftMat);
      shaft.position.set(0, -1.0, 1.75);
      shaft.rotation.x = -0.95;
      winGroup.add(shaft);

      this.scene.add(winGroup);
    }

    // 4. WALL DETAILS: 2 NOIR POSTERS + BRISTLE DARTBOARD + SECONDARY NEON SIGN + JUKEBOX
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x26160c, roughness: 0.5, metalness: 0.25 });
    const bulbGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, 0.7) });

    [
      { pos: [-6.32, 2.55, -2.9], rotY: Math.PI / 2, idx: 0 },
      { pos: [-6.32, 2.55, 2.9], rotY: Math.PI / 2, idx: 2 },
      { pos: [6.32, 2.55, -2.9], rotY: -Math.PI / 2, idx: 3 }
    ].forEach((p) => {
      const pg = new THREE.Group();
      pg.position.set(...p.pos);
      pg.rotation.y = p.rotY;
      pg.add(new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.32, 0.05), frameMat));
      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 1.22),
        new THREE.MeshStandardMaterial({ map: createNoirPosterTexture(p.idx), roughness: 0.72 })
      );
      art.position.z = 0.03;
      pg.add(art);
      const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), bulbGlowMat);
      sconce.position.set(0, 0.85, 0.1);
      pg.add(sconce);
      this.scene.add(pg);
    });

    // Bristle Pub Dartboard + 3 Darts on Right Brick Wall!
    const dartGroup = new THREE.Group();
    dartGroup.position.set(6.32, 2.35, 2.65);
    dartGroup.rotation.y = -Math.PI / 2;
    const board = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.05, 28),
      new THREE.MeshStandardMaterial({ map: createDartboardTexture(), roughness: 0.9 })
    );
    board.rotation.x = Math.PI / 2;
    dartGroup.add(board);
    const dartMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4, metalness: 0.6 });
    for (const [dx, dy] of [[0.03, 0.02], [-0.08, 0.12], [0.14, -0.05]]) {
      const dart = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.14, 6), dartMat);
      dart.rotation.x = -Math.PI / 2;
      dart.position.set(dx, dy, 0.09);
      dartGroup.add(dart);
    }
    this.scene.add(dartGroup);

    // Secondary Blue Neon Sign on left wall
    const openNeon = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.46),
      new THREE.MeshBasicMaterial({ map: createSecondaryNeonTexture('OPEN • DRINKS', '#38bdf8'), color: new THREE.Color(1.2, 1.3, 1.5) })
    );
    openNeon.position.set(-6.32, 3.85, -2.9);
    openNeon.rotation.y = Math.PI / 2;
    this.scene.add(openNeon);

    // Retro Glowing Jukebox tucked in the back-right corner
    const jukeGroup = new THREE.Group();
    jukeGroup.position.set(4.9, 0, -5.3);
    jukeGroup.rotation.y = -0.45;
    const jukeBody = new THREE.Mesh(new THREE.BoxGeometry(0.95, 1.65, 0.62), new THREE.MeshStandardMaterial({ color: 0x3b1a10, roughness: 0.45, metalness: 0.2 }));
    jukeBody.position.y = 0.825;
    jukeGroup.add(jukeBody);
    const jukeArch = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.47, 0.60, 18, 1, false, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x2b120b, roughness: 0.4 }));
    jukeArch.rotation.x = Math.PI / 2;
    jukeArch.rotation.z = Math.PI / 2;
    jukeArch.position.y = 1.65;
    jukeGroup.add(jukeArch);
    // Glowing amber/teal jukebox neon tubes (bloom!)
    const jukeGlowAmber = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.55, 0.04), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.1, 0.35) }));
    jukeGlowAmber.position.set(0, 1.28, 0.31);
    jukeGroup.add(jukeGlowAmber);
    const jukeGlowTeal = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.12, 0.04), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.5, 1.8) }));
    jukeGlowTeal.position.set(0, 0.85, 0.31);
    jukeGroup.add(jukeGlowTeal);
    this.scene.add(jukeGroup);

    // 5. BACK BAR COUNTER + SMUDGED ANTIQUE MIRROR + 36 INSTANCED BOTTLES + BARTENDER!
    const barWood = new THREE.MeshStandardMaterial({ color: 0x341c10, roughness: 0.52, metalness: 0.08 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.12, 0.9), barWood);
    counter.position.set(0, 0.56, -5.05);
    this.scene.add(counter);

    // Smudged antique mirror behind shelves
    const mirror = new THREE.Mesh(
      new THREE.PlaneGeometry(5.1, 1.65),
      new THREE.MeshStandardMaterial({ map: createMirrorTexture(), roughness: 0.22, metalness: 0.82 })
    );
    mirror.position.set(0, 2.25, -6.34);
    this.scene.add(mirror);

    // Main LIAR'S BAR neon sign
    const neonSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 0.78),
      new THREE.MeshBasicMaterial({ map: createNeonSignTexture(), color: new THREE.Color(1.5, 1.4, 1.4) })
    );
    neonSign.position.set(0, 3.55, -6.32);
    this.scene.add(neonSign);

    for (const sy of [1.85, 2.38]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.07, 0.38), barWood);
      shelf.position.set(0, sy, -6.1);
      this.scene.add(shelf);
    }

    // 36 Backlit Liquor Bottles via InstancedMesh (1 draw call!)
    const bottleGeo = new THREE.CylinderGeometry(0.036, 0.052, 0.32, 10);
    const bottleMat = new THREE.MeshStandardMaterial({ roughness: 0.14, metalness: 0.16, transparent: true, opacity: 0.9 });
    const bottleInst = new THREE.InstancedMesh(bottleGeo, bottleMat, 36);
    const dummy = new THREE.Object3D();
    const palette = [0x15803d, 0xd97706, 0x991b1b, 0xf59e0b, 0x0f766e, 0x7c2d12];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < 36; i++) {
      const row = i < 18 ? 0 : 1;
      const col = i % 18;
      dummy.position.set(-2.35 + col * 0.275, row === 0 ? 2.05 : 2.58, -6.1 + (col % 2) * 0.04);
      dummy.scale.set(1, 0.85 + (col % 3) * 0.12, 1);
      dummy.updateMatrix();
      bottleInst.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(palette[(col + row * 2) % palette.length]);
      bottleInst.setColorAt(i, tmpColor);
    }
    bottleInst.instanceMatrix.needsUpdate = true;
    bottleInst.instanceColor.needsUpdate = true;
    this.scene.add(bottleInst);

    // Living Bartender behind the bar!
    this.bartender = createBartender();
    this.bartender.group.position.set(0.85, 0, -5.68);
    this.scene.add(this.bartender.group);

    // 6. BACKGROUND TABLES, STOOLS & 3 SHADOWY PATRONS
    const bgTableTopGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.05, 16);
    const bgWoodMat = new THREE.MeshStandardMaterial({ color: 0x2b180e, roughness: 0.72 });
    const bgTables = new THREE.InstancedMesh(bgTableTopGeo, bgWoodMat, 3);
    const bgTableCoords = [[-4.3, -3.5], [4.3, -3.3], [-4.3, 3.6]];
    bgTableCoords.forEach(([tx, tz], i) => {
      dummy.position.set(tx, 0.74, tz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bgTables.setMatrixAt(i, dummy.matrix);

      // Seat a shadowy patron at each background pub table!
      const patron = createBackgroundPatron(i);
      patron.group.position.set(tx + (tx < 0 ? -0.65 : 0.65), 0, tz - 0.35);
      patron.group.rotation.y = tx < 0 ? 1.15 : -1.15;
      this.scene.add(patron.group);
      this.bgPatrons.push(patron);
    });
    bgTables.instanceMatrix.needsUpdate = true;
    this.scene.add(bgTables);

    const stoolGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.72, 10);
    const stoolMat = new THREE.MeshStandardMaterial({ color: 0x3a1c17, roughness: 0.75 });
    const stools = new THREE.InstancedMesh(stoolGeo, stoolMat, 6);
    for (let i = 0; i < 6; i++) {
      dummy.position.set(-2.2 + i * 0.88, 0.36, -4.18);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stools.setMatrixAt(i, dummy.matrix);
    }
    stools.instanceMatrix.needsUpdate = true;
    this.scene.add(stools);

    // 7. SLOWLY SPINNING CEILING FAN
    this.ceilingFan = new THREE.Group();
    this.ceilingFan.position.set(0, 4.88, -3.5);
    this.ceilingFan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.18, 12), trimMat));
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.025, 0.18), barWood);
      const ang = (i * Math.PI) / 2;
      blade.position.set(Math.cos(ang) * 0.62, -0.02, Math.sin(ang) * 0.62);
      blade.rotation.y = -ang;
      blade.rotation.x = 0.12;
      this.ceilingFan.add(blade);
    }
    this.scene.add(this.ceilingFan);

    // 8. CINEMA POKER TABLE WITH PADDED LEATHER ARMREST + 24 BRASS TACKS!
    const tableGroup = new THREE.Group();
    const feltTop = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.18, 0.04, 52),
      new THREE.MeshStandardMaterial({
        map: feltMaps.map,
        normalMap: feltMaps.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: feltMaps.roughnessMap,
        roughness: 0.92,
        metalness: 0.02
      })
    );
    feltTop.position.y = 0.74;
    feltTop.receiveShadow = true;
    tableGroup.add(feltTop);

    // Padded dark burgundy leather armrest rail
    const leatherRail = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.082, 18, 56),
      new THREE.MeshStandardMaterial({
        map: leatherMaps.map,
        normalMap: leatherMaps.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughnessMap: leatherMaps.roughnessMap,
        roughness: 0.42,
        metalness: 0.12
      })
    );
    leatherRail.rotation.x = Math.PI / 2;
    leatherRail.position.y = 0.75;
    leatherRail.castShadow = true;
    leatherRail.receiveShadow = true;
    tableGroup.add(leatherRail);

    // 24 Brass Upholstery Studs around the leather rail via InstancedMesh (1 draw call!)
    const studGeo = new THREE.SphereGeometry(0.014, 8, 8);
    const studMat = new THREE.MeshStandardMaterial({ color: 0xc29340, roughness: 0.24, metalness: 0.94 });
    const studs = new THREE.InstancedMesh(studGeo, studMat, 24);
    for (let i = 0; i < 24; i++) {
      const ang = (i / 24) * Math.PI * 2;
      dummy.position.set(Math.cos(ang) * 1.295, 0.76, Math.sin(ang) * 1.295);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      studs.setMatrixAt(i, dummy.matrix);
    }
    studs.instanceMatrix.needsUpdate = true;
    tableGroup.add(studs);

    const tableBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.46, 0.72, 16),
      new THREE.MeshStandardMaterial({ color: 0x24130a, roughness: 0.72 })
    );
    tableBase.position.y = 0.36;
    tableBase.castShadow = true;
    tableGroup.add(tableBase);
    this.addContactShadow(tableGroup, 0, 0.008, 0, 1.18);

    this.scene.add(tableGroup);
    this.populateTableProps();

    // 9. SOFT VOLUMETRIC BILLBOARD SMOKE CLOUDS
    const smokeTex = createSmokeCloudTexture();
    for (let i = 0; i < 18; i++) {
      const sMat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0.07 + Math.random() * 0.08,
        depthWrite: false,
        color: 0xe8d5bf
      });
      const sprite = new THREE.Sprite(sMat);
      const radius = Math.random() * 1.65;
      const angle = Math.random() * Math.PI * 2;
      sprite.position.set(Math.cos(angle) * radius, 0.95 + Math.random() * 2.4, Math.sin(angle) * radius);
      const scale = 0.85 + Math.random() * 1.1;
      sprite.scale.set(scale, scale, 1);
      this.scene.add(sprite);
      this.smokeSprites.push({
        sprite,
        speed: 0.055 + Math.random() * 0.06,
        driftPhase: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 0.25
      });
    }
  }

  bindInputEvents() {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    this.canvas.addEventListener('pointerdown', (e) => {
      if (e.button === 2 || e.pointerType === 'touch') {
        this.isRightDragging = true;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        return;
      }
      if (e.button === 0 && this.mode === 'SEATED' && this.canSelectCards) {
        this.handleCardClick(e);
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 2 || e.pointerType === 'touch') this.isRightDragging = false;
    });

    window.addEventListener('pointermove', (e) => {
      this.pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;

      if (this.mode !== 'SEATED') return;

      if (this.isRightDragging) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        this.dragYawOffset = THREE.MathUtils.clamp(this.dragYawOffset - dx * 0.0055, -1.55, 1.55);
        this.dragPitchOffset = THREE.MathUtils.clamp(this.dragPitchOffset - dy * 0.004, -0.35, 0.35);
      }

      this.parallaxYaw = -this.pointerNDC.x * 0.34;
      this.parallaxPitch = this.pointerNDC.y * 0.14 - 0.22;
    });

    this.canvas.addEventListener('dblclick', () => {
      this.dragYawOffset = 0;
      this.dragPitchOffset = 0;
    });
  }

  toggleCardSelectionById(cardId) {
    const item = this.handMeshes.find((h) => h.card.id === cardId);
    if (!item) return;

    const isDevil = item.card.type === 'DEVIL';
    if (this.selectedCardIds.has(cardId)) {
      this.selectedCardIds.delete(cardId);
    } else {
      if (isDevil) {
        this.selectedCardIds.clear();
        this.selectedCardIds.add(cardId);
      } else {
        for (const other of this.handMeshes) {
          if (other.card.type === 'DEVIL') this.selectedCardIds.delete(other.card.id);
        }
        if (this.selectedCardIds.size < 3) {
          this.selectedCardIds.add(cardId);
        }
      }
    }
    this.callbacks.onSelectionChange?.([...this.selectedCardIds]);
  }

  setSelectedCardIds(ids) {
    this.selectedCardIds = new Set(ids);
  }

  handleCardClick(e) {
    this.pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    const meshes = this.handMeshes.map((h) => h.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return;

    const hitMesh = hits[0].object;
    const item = this.handMeshes.find((h) => h.mesh === hitMesh);
    if (!item) return;
    this.toggleCardSelectionById(item.card.id);
  }

  setMode(mode, mySeatIndex = 0, myCharacterId = 'scubby', gameMode = 'DECK') {
    const modeChanged = this.mode !== mode || this.mySeatIndex !== mySeatIndex;
    this.mode = mode;
    this.gameMode = gameMode === 'DICE' ? 'DICE' : 'DECK';
    this.mySeatIndex = mySeatIndex;
    const seat = SEAT_POSITIONS[mySeatIndex] || SEAT_POSITIONS[0];
    this.camBaseYaw = Math.atan2(seat.x, seat.z);

    if (myCharacterId && myCharacterId !== this.myCharacterId) {
      this.myCharacterId = myCharacterId;
      if (this.fpHandsMesh) {
        this.handGroup.remove(this.fpHandsMesh);
        this.fpHandsMesh = null;
      }
    }

    if (mode === 'LOBBY') {
      this.focusOverride = null;
      this.targetFov = this.baseFov;
      this.fpRevolver.group.visible = false;
      this.fpPoisonVial.visible = false;
      this.myDiceGroup.visible = false;
      if (this.fpHandsMesh) this.fpHandsMesh.visible = false;
      this.clearHand();
      this.clearPile();
    } else {
      if (!this.fpHandsMesh) {
        this.fpHandsMesh = createFirstPersonHands(this.myCharacterId);
        this.handGroup.add(this.fpHandsMesh);
      }
      this.fpHandsMesh.visible = this.gameMode === 'DECK';
      this.myDiceGroup.visible = this.gameMode === 'DICE';
      this.myDiceGroup.position.set(seat.x, 0, seat.z);
      this.myDiceGroup.rotation.y = seat.yaw;

      if (modeChanged) {
        this.dragYawOffset = 0;
        this.dragPitchOffset = 0;
        this.parallaxYaw = 0;
        this.parallaxPitch = -0.22;
        this.camera.position.set(seat.x, 1.52, seat.z);
        const euler = new THREE.Euler(-0.22, this.camBaseYaw, 0, 'YXZ');
        this.camera.quaternion.setFromEuler(euler);
      }
    }
  }

  setCanSelectCards(flag) {
    this.canSelectCards = Boolean(flag);
    if (!this.canSelectCards) this.hoveredCardId = null;
  }

  syncPlayers(players, yourId) {
    const activeIds = new Set(players.map((p) => p.id));

    for (const [id, entry] of this.avatars.entries()) {
      if (!activeIds.has(id)) {
        this.scene.remove(entry.avatar.root);
        this.avatars.delete(id);
      }
    }

    for (const p of players) {
      const seat = SEAT_POSITIONS[p.seatIndex] || SEAT_POSITIONS[0];
      let entry = this.avatars.get(p.id);

      if (!entry || entry.avatar.characterId !== p.characterId) {
        if (entry) this.scene.remove(entry.avatar.root);
        const avatar = new CharacterAvatar(p.characterId, p.name);
        avatar.root.position.set(seat.x, 0, seat.z);
        avatar.root.rotation.y = seat.yaw;
        this.scene.add(avatar.root);
        entry = { avatar, seatIndex: p.seatIndex, player: p };
        this.avatars.set(p.id, entry);
      }

      entry.player = p;
      entry.seatIndex = p.seatIndex;
      entry.avatar.root.position.set(seat.x, 0, seat.z);
      entry.avatar.root.rotation.y = seat.yaw;
      entry.avatar.root.visible = !(this.mode === 'SEATED' && p.id === yourId);
      entry.avatar.setAlive(p.alive);
      entry.avatar.setGameMode(this.gameMode, p.poisonDrunk || 0);
      entry.avatar.setCardCount(this.mode === 'SEATED' && this.gameMode === 'DECK' ? p.cardCount : 0);

      if (p.id === yourId) {
        this.myPoisonVials.forEach((v, idx) => {
          v.visible = idx >= (p.poisonDrunk || 0);
        });
      }
    }
  }

  syncMyDice(diceList, targetFace = null) {
    const list = diceList || [];
    const sig = `${list.join(',')}:${targetFace ?? ''}`;
    if (sig === this.myDiceSignature) return;
    this.myDiceSignature = sig;

    while (this.myDiceMeshesGroup.children.length) {
      this.myDiceMeshesGroup.remove(this.myDiceMeshesGroup.children[0]);
    }
    const offsets = [
      [-0.068, -0.032],
      [0.0, -0.042],
      [0.068, -0.032],
      [-0.038, 0.038],
      [0.038, 0.038]
    ];
    list.forEach((val, i) => {
      const isMatch = targetFace != null && (val === targetFace || (targetFace !== 1 && val === 1));
      const die = createDieMesh(val, isMatch);
      const [ox, oz] = offsets[i % offsets.length];
      die.position.set(ox, 0, oz);
      die.rotation.y = (i * 0.6) % Math.PI;
      this.myDiceMeshesGroup.add(die);
    });
  }

  setPeekingDice(flag) {
    this.peekingDice = Boolean(flag);
  }

  clearRevealedDice() {
    for (const entry of this.avatars.values()) {
      entry.avatar.setRevealedDice([], null);
    }
    this.peekingDice = false;
  }

  animateDiceReveal(allDice, targetFace, yourId) {
    this.peekingDice = true;
    for (const [pid, diceList] of Object.entries(allDice || {})) {
      if (pid === yourId) {
        this.syncMyDice(diceList, targetFace);
      } else {
        const entry = this.avatars.get(pid);
        if (entry) entry.avatar.setRevealedDice(diceList, targetFace);
      }
    }
    const seat = SEAT_POSITIONS[this.mySeatIndex] || SEAT_POSITIONS[0];
    this.targetFov = 52;
    this.focusOverride = {
      targetPos: new THREE.Vector3(seat.x * 0.72, 1.72, seat.z * 0.72),
      lookAt: new THREE.Vector3(0, 0.82, 0),
      until: performance.now() + 3400
    };
  }

  animatePoison(targetId, seatIndex, fatal, onDrink) {
    const entry = this.avatars.get(targetId);
    const seat = SEAT_POSITIONS[seatIndex] || SEAT_POSITIONS[0];
    this.targetFov = 48;

    if (seatIndex === this.mySeatIndex) {
      this.fpPoisonVial.visible = true;
      this.fpPoisonVial.position.set(0.24, -0.26, -0.42);
      this.fpPoisonAnim = { elapsed: 0, fatal: Boolean(fatal), drank: false, onDrink };
      this.focusOverride = null;
      return;
    }

    if (entry) {
      entry.avatar.triggerPoison(fatal, (didDie) => {
        if (didDie) {
          this.cameraShake = 0.25;
          this.chromaticBurst = 1.1;
        }
        onDrink?.(didDie);
      });
    } else {
      setTimeout(() => onDrink?.(fatal), 1200);
    }

    this.focusOverride = {
      targetPos: new THREE.Vector3(seat.x * 0.14, 1.48, seat.z * 0.14),
      lookAt: new THREE.Vector3(seat.x, 1.28, seat.z),
      until: performance.now() + (fatal ? 3700 : 3000)
    };
  }

  triggerPlayerEmote(playerId, emote) {
    if (emote === 'SLAM') {
      this.cameraShake = Math.max(this.cameraShake, 0.16);
    }
    const entry = this.avatars.get(playerId);
    if (entry) entry.avatar.triggerEmote(emote);
  }

  setRemoteLook(playerId, yaw, pitch) {
    const entry = this.avatars.get(playerId);
    if (entry) entry.avatar.setLookTarget(yaw, pitch);
  }

  setPlayerSpeakingLevel(playerId, level) {
    const entry = this.avatars.get(playerId);
    if (entry) entry.avatar.setMouthOpen(level);
  }

  triggerPlayerAccuse(playerId) {
    this.chromaticBurst = 0.7;
    const entry = this.avatars.get(playerId);
    if (entry) entry.avatar.triggerAccuse();
  }

  clearHand() {
    for (const item of this.handMeshes) this.handGroup.remove(item.mesh);
    this.handMeshes = [];
    this.handSignature = '';
    this.selectedCardIds.clear();
  }

  syncHand(cards, mySeatIndex) {
    const list = cards || [];
    const sig = `${mySeatIndex}:${list.map((c) => c.id).join(',')}`;
    if (sig === this.handSignature) return;
    this.handSignature = sig;

    const validIds = new Set(list.map((c) => c.id));
    for (const id of [...this.selectedCardIds]) {
      if (!validIds.has(id)) this.selectedCardIds.delete(id);
    }

    for (const item of this.handMeshes) this.handGroup.remove(item.mesh);
    this.handMeshes = [];

    const seat = SEAT_POSITIONS[mySeatIndex] || SEAT_POSITIONS[0];
    this.handGroup.position.set(seat.x, 0, seat.z);
    this.handGroup.rotation.y = seat.yaw;

    if (this.fpHandsMesh) {
      this.fpHandsMesh.visible = list.length > 0 && this.mode === 'SEATED';
    }
    if (list.length === 0) return;

    const count = list.length;
    const spread = Math.min(0.185, 0.82 / Math.max(count, 1));

    list.forEach((card, i) => {
      const offsetIndex = i - (count - 1) / 2;
      const mesh = createCardMesh(card.type);

      const x = -offsetIndex * spread;
      const y = 1.07 - Math.abs(offsetIndex) * 0.01;
      const z = 0.72 - Math.abs(offsetIndex) * 0.016;

      const basePos = new THREE.Vector3(x, y, z);
      const baseRot = new THREE.Euler(-0.34, Math.PI + offsetIndex * 0.07, offsetIndex * 0.05);

      mesh.position.copy(basePos);
      mesh.rotation.copy(baseRot);
      this.handGroup.add(mesh);

      this.handMeshes.push({ mesh, card, basePos, baseRot });
    });
  }

  clearPile() {
    while (this.pileGroup.children.length > 0) {
      this.pileGroup.remove(this.pileGroup.children[0]);
    }
    this.flyingCards = [];
    this.revealCards = [];
  }

  animateCardsPlayed(playerId, seatIndex, count) {
    const entry = this.avatars.get(playerId);
    if (entry) entry.avatar.triggerCardThrow();

    const seat = SEAT_POSITIONS[seatIndex] || SEAT_POSITIONS[0];
    const start = new THREE.Vector3(seat.x * 0.68, 1.08, seat.z * 0.68);

    for (let i = 0; i < count; i++) {
      const mesh = createCardMesh('ACE');
      mesh.position.copy(start);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(Math.PI / 2, Math.random() * Math.PI * 2, 0);
      this.pileGroup.add(mesh);

      const end = new THREE.Vector3(
        (Math.random() - 0.5) * 0.24,
        0.77 + this.pileGroup.children.length * 0.006,
        (Math.random() - 0.5) * 0.24
      );

      this.flyingCards.push({
        mesh,
        start: start.clone(),
        end,
        delay: i * 0.09,
        elapsed: 0,
        duration: 0.42
      });
    }
  }

  animateRevealCards(cards, onCardFlip) {
    this.clearPile();
    const count = cards.length;
    const spacing = 0.25;
    const seat = SEAT_POSITIONS[this.mySeatIndex] || SEAT_POSITIONS[0];
    const angleToSeat = Math.atan2(seat.x, seat.z);

    cards.forEach((card, i) => {
      const mesh = createCardMesh(card.type);
      const x = (i - (count - 1) / 2) * spacing;
      const localPos = new THREE.Vector3(x, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), angleToSeat);

      mesh.position.set(localPos.x, 0.79, localPos.z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(Math.PI / 2, angleToSeat, 0);
      this.pileGroup.add(mesh);

      this.revealCards.push({
        mesh,
        delay: 0.4 + i * 0.45,
        elapsed: 0,
        flipped: false,
        onCardFlip
      });
    });

    this.targetFov = 50;
    this.focusOverride = {
      targetPos: new THREE.Vector3(seat.x * 0.55, 1.54, seat.z * 0.55),
      lookAt: new THREE.Vector3(0, 0.78, 0),
      until: performance.now() + 2600 + count * 450
    };
  }

  animateRoulette(targetId, seatIndex, fired, onTriggerPull) {
    const entry = this.avatars.get(targetId);
    const seat = SEAT_POSITIONS[seatIndex] || SEAT_POSITIONS[0];
    this.targetFov = 48;

    if (seatIndex === this.mySeatIndex) {
      this.fpRevolver.group.visible = true;
      this.fpRevolver.group.position.set(0.28, -0.24, -0.45);
      this.fpRevolver.group.rotation.set(0.2, -1.1, 0.1);
      this.fpRevolverAnim = {
        elapsed: 0,
        fired: Boolean(fired),
        pulled: false,
        onTriggerPull
      };
      this.focusOverride = null;
      return;
    }

    if (entry) {
      entry.avatar.triggerRoulette(fired, (didFire) => {
        if (didFire) {
          this.cameraShake = 0.45;
          this.chromaticBurst = 1.4;
        }
        onTriggerPull?.(didFire);
      });
    } else {
      setTimeout(() => {
        if (fired) {
          this.cameraShake = 0.45;
          this.chromaticBurst = 1.4;
        }
        onTriggerPull?.(fired);
      }, 1950);
    }

    const lookPos = new THREE.Vector3(seat.x, 1.28, seat.z);
    const camPos = new THREE.Vector3(seat.x * 0.12, 1.48, seat.z * 0.12);
    this.focusOverride = {
      targetPos: camPos,
      lookAt: lookPos,
      until: performance.now() + (fired ? 3900 : 3200)
    };
  }

  getProjectedSeatPositions(players, yourId) {
    const results = [];
    for (const p of players) {
      if (this.mode === 'SEATED' && p.id === yourId) continue;
      const entry = this.avatars.get(p.id);
      if (!entry) continue;

      const worldPos = entry.avatar.getHeadWorldPosition(this.tmpVec3);
      worldPos.y += 0.35;
      worldPos.project(this.camera);

      const visible = worldPos.z < 1 && worldPos.z > -1;
      const x = (worldPos.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-worldPos.y * 0.5 + 0.5) * window.innerHeight;
      results.push({ player: p, x, y, visible });
    }
    return results;
  }

  updateHover() {
    if (this.mode !== 'SEATED' || !this.canSelectCards || this.handMeshes.length === 0) {
      this.hoveredCardId = null;
      this.canvas.style.cursor = this.isRightDragging ? 'grabbing' : 'default';
      return;
    }

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.handMeshes.map((h) => h.mesh), false);
    if (hits.length > 0) {
      const item = this.handMeshes.find((h) => h.mesh === hits[0].object);
      this.hoveredCardId = item?.card.id || null;
      this.canvas.style.cursor = 'pointer';
    } else {
      this.hoveredCardId = null;
      this.canvas.style.cursor = this.isRightDragging ? 'grabbing' : 'default';
    }
  }

  animate(onFrame) {
    const loop = () => {
      requestAnimationFrame(loop);
      const dt = Math.min(this.clock.getDelta(), 0.05);
      const elapsed = this.clock.elapsedTime;
      const now = performance.now();

      this.fpsFrames += 1;
      if (now - this.fpsLastSample >= 500) {
        this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLastSample));
        this.fpsFrames = 0;
        this.fpsLastSample = now;
        this.callbacks.onFpsUpdate?.(this.currentFps);
      }

      // Gently sway pendant cage lamp & volumetric light cone
      if (this.lampPivot) {
        this.lampPivot.rotation.z = Math.sin(elapsed * 0.72) * 0.022;
        this.lampPivot.rotation.x = Math.cos(elapsed * 0.54) * 0.014;
      }
      if (this.lampLight) {
        this.lampLight.intensity = 35.5 + Math.sin(elapsed * 7.3) * 0.65 + Math.sin(elapsed * 19.1) * 0.3;
      }
      if (this.volumetricCone) {
        this.volumetricCone.mat.uniforms.uTime.value = elapsed;
      }
      if (this.neonLight) {
        const buzz = Math.sin(elapsed * 31.0) > 0.985 ? 0.6 : 1.0;
        this.neonLight.intensity = 6.2 * buzz;
      }
      if (this.ceilingFan) {
        this.ceilingFan.rotation.y += dt * 0.75;
      }

      // Living Pub animations: Bartender wiping glasses & shadowy patrons drinking/nodding
      if (this.bartender) {
        this.bartender.wipeArm.rotation.z = Math.sin(elapsed * 3.2) * 0.22;
        this.bartender.head.rotation.y = Math.sin(elapsed * 0.6) * 0.35;
      }
      for (const p of this.bgPatrons) {
        p.head.rotation.y = Math.sin(elapsed * 0.75 + p.phase) * 0.25;
        const sip = Math.max(0, Math.sin(elapsed * 0.55 + p.phase) - 0.72) * 2.4;
        p.armPivot.rotation.x = -sip * 0.55;
      }

      // Soft smoke clouds & ashtray wisps
      for (const s of this.smokeSprites) {
        s.sprite.position.y += dt * s.speed;
        s.sprite.position.x += Math.sin(elapsed * 0.5 + s.driftPhase) * dt * 0.035;
        s.sprite.material.rotation += dt * s.rotSpeed;
        if (s.sprite.position.y > 3.55) s.sprite.position.y = 0.92;
      }
      for (const a of this.ashtraySmokeSprites) {
        a.phase = (a.phase + dt * 0.32) % 1;
        a.sprite.position.y = 0.81 + a.phase * 0.42;
        a.sprite.position.x = 0.46 + Math.sin(elapsed * 1.4 + a.phase * 5) * 0.03;
        const sc = 0.06 + a.phase * 0.16;
        a.sprite.scale.set(sc, sc, 1);
        a.sprite.material.opacity = (1 - a.phase) * 0.15;
      }

      for (const entry of this.avatars.values()) {
        entry.avatar.update(dt, elapsed);
      }

      // Smoothly lift & slide aside player's own 3D leather dice cup when peeking so all 5 ivory dice shine clearly!
      if (this.myDiceGroup.visible) {
        const targetY = this.peekingDice ? 1.04 : 0.762;
        const targetX = this.peekingDice ? -0.18 : 0.0;
        const targetRot = this.peekingDice ? -0.32 : 0;
        this.myCupPivot.position.y = THREE.MathUtils.lerp(this.myCupPivot.position.y, targetY, Math.min(1, dt * 10));
        this.myCupPivot.position.x = THREE.MathUtils.lerp(this.myCupPivot.position.x, targetX, Math.min(1, dt * 10));
        this.myCupPivot.rotation.z = THREE.MathUtils.lerp(this.myCupPivot.rotation.z, targetRot, Math.min(1, dt * 10));
      }

      // First-person poison vial drinking animation
      if (this.fpPoisonAnim) {
        this.fpPoisonAnim.elapsed += dt;
        const t = this.fpPoisonAnim.elapsed;
        if (t < 1.2) {
          const k = Math.min(1, t / 0.9);
          this.fpPoisonVial.position.set(
            THREE.MathUtils.lerp(0.24, 0.04, k),
            THREE.MathUtils.lerp(-0.26, -0.05, k),
            THREE.MathUtils.lerp(-0.42, -0.22, k)
          );
          this.fpPoisonVial.rotation.z = THREE.MathUtils.lerp(0, 1.35, k);
        } else {
          if (!this.fpPoisonAnim.drank) {
            this.fpPoisonAnim.drank = true;
            this.chromaticBurst = this.fpPoisonAnim.fatal ? 1.5 : 0.7;
            if (this.fpPoisonAnim.fatal) this.cameraShake = 0.35;
            this.fpPoisonAnim.onDrink?.(this.fpPoisonAnim.fatal);
          }
          if (t > 2.4) {
            this.fpPoisonVial.visible = false;
            this.fpPoisonAnim = null;
            this.targetFov = this.baseFov;
          }
        }
      }

      // First-person revolver animation
      if (this.fpRevolverAnim) {
        this.fpRevolverAnim.elapsed += dt;
        const t = this.fpRevolverAnim.elapsed;
        if (t < 1.0) {
          const k = Math.min(1, t / 0.85);
          this.fpRevolver.group.position.set(
            THREE.MathUtils.lerp(0.32, 0.16, k),
            THREE.MathUtils.lerp(-0.34, -0.1, k),
            THREE.MathUtils.lerp(-0.55, -0.34, k)
          );
          this.fpRevolver.cylinder.rotation.z += dt * 18;
        } else if (t < 1.95) {
          this.fpRevolver.group.position.x = 0.16 + (Math.random() - 0.5) * 0.009;
          this.fpRevolver.group.position.y = -0.1 + (Math.random() - 0.5) * 0.009;
        } else {
          if (!this.fpRevolverAnim.pulled) {
            this.fpRevolverAnim.pulled = true;
            if (this.fpRevolverAnim.fired) {
              this.cameraShake = 0.55;
              this.chromaticBurst = 1.6;
              this.fpRevolver.flashMat.opacity = 1;
              this.fpRevolver.flashLight.intensity = 12;
            }
            this.fpRevolverAnim.onTriggerPull?.(this.fpRevolverAnim.fired);
          }
          if (t > 2.9) {
            this.fpRevolver.group.visible = false;
            this.fpRevolverAnim = null;
            this.targetFov = this.baseFov;
          }
        }
        this.fpRevolver.flashMat.opacity = Math.max(0, this.fpRevolver.flashMat.opacity - dt * 10);
        this.fpRevolver.flashLight.intensity = Math.max(0, this.fpRevolver.flashLight.intensity - dt * 80);
      }

      this.updateHover();
      for (const item of this.handMeshes) {
        const isSelected = this.selectedCardIds.has(item.card.id);
        const isHovered = this.hoveredCardId === item.card.id;
        const targetY = item.basePos.y + (isSelected ? 0.105 : isHovered ? 0.042 : 0);
        const targetZ = item.basePos.z + (isSelected ? 0.035 : 0);
        item.mesh.position.y = THREE.MathUtils.lerp(item.mesh.position.y, targetY, Math.min(1, dt * 15));
        item.mesh.position.z = THREE.MathUtils.lerp(item.mesh.position.z, targetZ, Math.min(1, dt * 15));

        const fm = item.mesh.userData.frontMat;
        if (fm) {
          if (isSelected) {
            fm.emissive.setHex(0xe09f3e);
            fm.emissiveIntensity = 0.28;
          } else if (isHovered) {
            fm.emissive.setHex(0xffffff);
            fm.emissiveIntensity = 0.12;
          } else {
            fm.emissiveIntensity = 0;
          }
        }
      }

      for (const fc of this.flyingCards) {
        fc.elapsed += dt;
        const t = Math.max(0, Math.min(1, (fc.elapsed - fc.delay) / fc.duration));
        if (t > 0) {
          const ease = 1 - Math.pow(1 - t, 3);
          fc.mesh.position.lerpVectors(fc.start, fc.end, ease);
          fc.mesh.position.y += Math.sin(t * Math.PI) * 0.28;
        }
      }

      for (const rc of this.revealCards) {
        rc.elapsed += dt;
        if (rc.elapsed >= rc.delay) {
          if (!rc.flipped) {
            rc.flipped = true;
            rc.onCardFlip?.();
          }
          const k = Math.min(1, (rc.elapsed - rc.delay) / 0.35);
          rc.mesh.rotation.x = THREE.MathUtils.lerp(Math.PI / 2, -Math.PI / 2, k);
          rc.mesh.position.y = 0.79 + Math.sin(k * Math.PI) * 0.16;
        }
      }

      // Camera & subtle first-person chest breathing
      if (this.mode === 'LOBBY') {
        const orbitAngle = elapsed * 0.15;
        this.camera.position.set(Math.sin(orbitAngle) * 3.6, 2.05, Math.cos(orbitAngle) * 3.6);
        this.camera.lookAt(0, 0.95, 0);
        this.targetFov = this.baseFov;
      } else {
        if (this.focusOverride && now < this.focusOverride.until) {
          this.camera.position.lerp(this.focusOverride.targetPos, Math.min(1, dt * 5.5));
          this.camera.lookAt(this.focusOverride.lookAt);
        } else {
          if (this.focusOverride) {
            this.focusOverride = null;
            this.targetFov = this.baseFov;
          }
          const seat = SEAT_POSITIONS[this.mySeatIndex] || SEAT_POSITIONS[0];
          const camBreath = Math.sin(elapsed * 1.65) * 0.008;
          const targetCamPos = new THREE.Vector3(seat.x, 1.52 + camBreath, seat.z);
          this.camera.position.lerp(targetCamPos, Math.min(1, dt * 8));

          const totalYaw = this.camBaseYaw + this.dragYawOffset + this.parallaxYaw;
          const totalPitch = THREE.MathUtils.clamp(this.dragPitchOffset + this.parallaxPitch, -0.58, 0.42);

          const euler = new THREE.Euler(totalPitch, totalYaw, 0, 'YXZ');
          const targetQuat = new THREE.Quaternion().setFromEuler(euler);
          this.camera.quaternion.slerp(targetQuat, Math.min(1, dt * 10));

          if (now - this.lastLookSentAt > 50) {
            this.lastLookSentAt = now;
            this.callbacks.onLookChange?.(this.dragYawOffset + this.parallaxYaw, totalPitch);
          }
        }

        if (this.cameraShake > 0) {
          this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
          this.camera.position.x += (Math.random() - 0.5) * this.cameraShake * 0.22;
          this.camera.position.y += (Math.random() - 0.5) * this.cameraShake * 0.22;
        }
      }

      if (Math.abs(this.camera.fov - this.targetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, this.targetFov, Math.min(1, dt * 4.5));
        this.camera.updateProjectionMatrix();
      }

      // Noir Film Grain & Chromatic Aberration burst decay
      this.chromaticBurst = Math.max(0, this.chromaticBurst - dt * 2.2);
      this.noirPass.uniforms.uTime.value = elapsed;
      this.noirPass.uniforms.uChromatic.value = this.chromaticBurst;

      this.camera.getWorldDirection(this.tmpFwd);
      onFrame?.(this.camera, this.tmpFwd);

      const preset = QUALITY_PRESETS[this.qualityKey];
      if (preset.bloom || preset.noirGrade) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    };
    loop();
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.setSize(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5));
  }
}
