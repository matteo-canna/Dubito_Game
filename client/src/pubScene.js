import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { SEAT_POSITIONS, getSeatPositions, getTableMetrics } from '../../shared/constants.js';
import {
  getCardFaceTexture,
  getCardLinenNormalMap,
  createWoodMaps,
  createBrickMaps,
  createLeatherMaps,
  createNeonSignTexture,
  createSecondaryNeonTexture,
  createSmokeCloudTexture,
  createContactShadowTexture,
  createNoirPosterTexture,
  createDartboardTexture,
  createMirrorTexture,
  createRugFringeTexture,
  createChalkboardTexture,
  createSoftGlowTexture,
  createRainyWindowTexture,
  createWhiskeyLabelTexture,
  createCeilingMaps,
  createFloorAOTexture,
  createPokerChipTexture,
  getRichWoodPbrMaps,
  getBrushedMetalPbrMaps
} from './cardTextures.js';
import {
  CharacterAvatar,
  createDiceCupMesh,
  cloneBlenderProp,
  preloadBlenderProps
} from './characterBuilder.js';
import { TERRACE_LIGHT, buildTerrace } from './terrace.js';
import { createDecoFelt, createDecoRug, createDecoWallpaper, createDrapeGeometry, getCardBackTexture, setCardBackStyle } from './decoTextures.js';
import { buildBarRegulars, buildStage, createVelvet } from './stage.js';
import { removeMeshTree, share } from './meshResources.js';
import { buildTable } from './table.js';
import { TableLife, DECK_SPOT } from './tableLife.js';

const CENTER = new THREE.Vector3(0, 0.8, 0);
const FELT_Y = 0.762; // il piano del panno
const CARD_W = 0.142;
const CARD_H = 0.204;
const CARD_THICK = 0.0042;
const CARD_CORNER_R = 0.012;

export const QUALITY_PRESETS = {
  high: { label: 'Alta (Noir+Bloom)', maxPixelRatio: 1.5, bloom: true, noirGrade: true, shadowSize: 1024 },
  balanced: { label: '60 FPS (Ottimizzato)', maxPixelRatio: 1.25, bloom: false, noirGrade: false, shadowSize: 768 },
  turbo: { label: 'Turbo (Max FPS)', maxPixelRatio: 1.0, bloom: false, noirGrade: false, shadowSize: 512 }
};

// Un solo sviluppo del colore per tutte le qualita': pellicola ACES, ombre petrolio, luci ambra.
// Senza post-processing gira dentro i materiali (costo quasi nullo), con il post nell'ultimo passaggio.
const GRADE_GLSL = `
  vec3 noirGrade(vec3 color) {
    color = ACESFilmicToneMapping(color);
    float luma = dot(color, vec3(0.299, 0.587, 0.114));
    color = mix(vec3(luma), color, 0.94);
    color *= mix(vec3(0.86, 1.02, 1.12), vec3(1.05, 1.0, 0.92), smoothstep(0.0, 0.42, luma));
    return mix(color, color * color * (3.0 - 2.0 * color), 0.16);
  }
`;
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  `${GRADE_GLSL} vec3 CustomToneMapping( vec3 color ) { return noirGrade( color ); }`
);

const NoirGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    toneMappingExposure: { value: 1.1 },
    uTime: { value: 0 },
    uGrain: { value: 0.03 },
    uChromatic: { value: 0 }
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
    #include <tonemapping_pars_fragment>

    float rand(vec2 co) {
      return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 dir = vUv - 0.5;
      vec2 shift = dir * uChromatic * 0.018;
      vec3 col = vec3(
        texture2D(tDiffuse, vUv + shift).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - shift).b
      );
      col = sRGBTransferOETF(vec4(noirGrade(col), 1.0)).rgb;
      col += (rand(vUv * vec2(800.0, 450.0) + fract(uTime * 17.3)) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `
};

let sharedCardBodyGeo = null;
let sharedCardFaceGeo = null;
let sharedCardEdgeMat = null;
let sharedCardBackMat = null;

function createRoundedCardShape(w, h, r) {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const shape = new THREE.Shape();
  shape.moveTo(-hw + r, -hh);
  shape.lineTo(hw - r, -hh);
  shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
  shape.lineTo(hw, hh - r);
  shape.quadraticCurveTo(hw, hh, hw - r, hh);
  shape.lineTo(-hw + r, hh);
  shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
  shape.lineTo(-hw, -hh + r);
  shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return shape;
}

function createRoundedCardFaceGeo(w, h, r) {
  const shape = createRoundedCardShape(w, h, r);
  const geo = new THREE.ShapeGeometry(shape, 3);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uvs[i * 2] = (pos.getX(i) + w * 0.5) / w;
    uvs[i * 2 + 1] = (pos.getY(i) + h * 0.5) / h;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

function createCardMesh(cardType) {
  // Bespoke 1924 rounded-corner linen-embossed casino card sharing cached geometries & back/edge materials!
  if (!sharedCardBodyGeo) {
    const shape = createRoundedCardShape(CARD_W, CARD_H, CARD_CORNER_R);
    sharedCardBodyGeo = new THREE.ExtrudeGeometry(shape, {
      depth: CARD_THICK,
      bevelEnabled: false,
      curveSegments: 3
    });
    share(sharedCardBodyGeo);
    sharedCardBodyGeo.translate(0, 0, -CARD_THICK * 0.5);
  }
  if (!sharedCardFaceGeo) {
    sharedCardFaceGeo = share(createRoundedCardFaceGeo(CARD_W * 0.996, CARD_H * 0.996, CARD_CORNER_R * 0.96));
  }
  const linenNormal = getCardLinenNormalMap();
  if (!sharedCardEdgeMat) {
    sharedCardEdgeMat = new THREE.MeshStandardMaterial({
      color: 0xe6d6b5,
      roughness: 0.72,
      metalness: 0.02
    });
  }
  if (!sharedCardBackMat) {
    sharedCardBackMat = new THREE.MeshStandardMaterial({
      map: getCardBackTexture(),
      normalMap: linenNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughness: 0.44,
      metalness: 0.08
    });
  }

  share(sharedCardEdgeMat);
  share(sharedCardBackMat);

  const group = new THREE.Group();
  const body = new THREE.Mesh(sharedCardBodyGeo, sharedCardEdgeMat);
  body.receiveShadow = true;
  group.add(body);

  const backPlane = new THREE.Mesh(sharedCardFaceGeo, sharedCardBackMat);
  backPlane.position.z = -CARD_THICK * 0.5 - 0.00045;
  backPlane.rotation.y = Math.PI;
  backPlane.receiveShadow = true;
  group.add(backPlane);

  const frontMat = new THREE.MeshStandardMaterial({
    map: getCardFaceTexture(cardType),
    normalMap: linenNormal,
    normalScale: new THREE.Vector2(0.26, 0.26),
    roughness: 0.34,
    metalness: 0.05,
    emissive: new THREE.Color(0x000000),
    emissiveIntensity: 0
  });
  const frontPlane = new THREE.Mesh(sharedCardFaceGeo, frontMat);
  frontPlane.position.z = CARD_THICK * 0.5 + 0.00045;
  frontPlane.receiveShadow = true;
  group.add(frontPlane);

  group.userData.frontMat = frontMat;
  group.userData.pickTarget = body;
  return group;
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
  envScene.background = new THREE.Color(0x060405);

  const topLight = new THREE.Mesh(
    new THREE.CircleGeometry(1.6, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(5.2, 3.2, 1.45) })
  );
  topLight.position.set(0, 4, 0);
  topLight.rotation.x = Math.PI / 2;
  envScene.add(topLight);

  const warmBarGlow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.5, 1.8),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 1.35, 0.45) })
  );
  warmBarGlow.position.set(0, 2.3, -5);
  envScene.add(warmBarGlow);

  const coolPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.45, 0.72, 1.25) })
  );
  coolPanel.position.set(5, 2.0, 0);
  coolPanel.rotation.y = -Math.PI / 2;
  envScene.add(coolPanel);

  const coolLeft = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, 2.2),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.38, 0.60, 1.05) })
  );
  coolLeft.position.set(-5, 2.0, 0.4);
  coolLeft.rotation.y = Math.PI / 2;
  envScene.add(coolLeft);

  const envTex = pmrem.fromScene(envScene, 0.035).texture;
  pmrem.dispose();
  return envTex;
}

export class PubScene {
  constructor(canvas, callbacks = {}) {
    this.timeScale = 1;
    this.shot = null; // inquadratura del replay
    this.cupHolder = null;
    this.cupFlight = null;
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.qualityKey = 'balanced';
    const isRetina = (window.devicePixelRatio || 1) >= 1.5;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !isRetina, powerPreference: 'high-performance' });
    this.adaptivePixelScale = 1.0;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY_PRESETS[this.qualityKey].maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.frameCounter = 0;
    this.pointerMoved = true;
    this.renderer.toneMapping = THREE.CustomToneMapping;
    this.renderer.toneMappingExposure = 1.22;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x070504);
    this.scene.fog = new THREE.FogExp2(0x0b1112, 0.036);
    this.scene.environment = buildDarkPubEnvMap(this.renderer);

    this.baseFov = 58;
    this.targetFov = 58;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, window.innerWidth / window.innerHeight, 0.08, 42);
    this.camera.position.set(0, 2.2, 3.8);

    // Post-processing: scena -> bagliore -> sviluppo del colore con grana.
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
    this.noirPass = new ShaderPass(NoirGradeShader);
    this.noirPass.material.toneMapped = false;
    this.composer.addPass(this.noirPass);

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(0, 0);
    this.tmpVec3 = new THREE.Vector3();
    this.tmpFwd = new THREE.Vector3();
    this.tmpTargetPos = new THREE.Vector3();
    this.tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    this.tmpQuat = new THREE.Quaternion();
    this.tmpLookMat = new THREE.Matrix4();
    this.tmpCamUp = new THREE.Vector3(0, 1, 0);
    this.lobbyLookTarget = new THREE.Vector3(0, 0.98, 0);
    this.heroLookTarget = new THREE.Vector3(0, 1.0, -1.2);
    this.heroLookPortrait = new THREE.Vector3(0, 1.22, -1.2);

    this.fpsFrames = 0;
    this.fpsLastSample = performance.now();
    this.currentFps = 60;

    this.mode = 'LOBBY';
    this.mySeatIndex = 0;
    this.myCharacterId = 'scubby';
    this.myVariantIndex = 0;
    this.tableSeatCount = 4;
    this.tableMetrics = getTableMetrics(4);
    this.seatPositions = SEAT_POSITIONS;
    this.feltTop = null;
    this.tableContactShadow = null;
    this.camBaseYaw = 0;
    this.dragYawOffset = 0;
    this.dragPitchOffset = 0;
    this.parallaxYaw = 0;
    this.parallaxPitch = -0.22;
    this.lookSensitivity = 1.0;
    this.isRightDragging = false;
    this.isLeftLookDragging = false;
    this.leftDownPos = null;
    this.dragReleasedAt = 0;
    this.lastMouse = { x: 0, y: 0 };
    this.lastLookSentAt = 0;
    this.cameraShake = 0;
    this.chromaticBurst = 0;
    this.focusOverride = null;

    this.scene.add(this.camera);

    this.gameMode = 'DECK';
    this.vialCount = 2;
    this.chamberCount = 6;
    this.peekingDice = false;
    this.selfFall = null; // la camera quando a cadere sei tu
    this.muzzleLight = new THREE.PointLight(0xffb35c, 0, 4.5, 1.6);
    this.scene.add(this.muzzleLight);

    this.avatars = new Map();
    this.handGroup = new THREE.Group();
    this.scene.add(this.handGroup);
    this.handMeshes = [];
    this.handSignature = '';
    this.prevHandIds = new Set();
    this.selectedCardIds = new Set();
    this.hoveredCardId = null;
    this.externalHoveredCardId = null;
    this.canSelectCards = false;

    this.handLight = new THREE.PointLight(0xffe4b8, 1.5, 2.0);
    this.handLight.position.set(0, 1.45, 0.36);
    this.handGroup.add(this.handLight);

    this.pileGroup = new THREE.Group();
    this.scene.add(this.pileGroup);
    this.pileShadow = null;
    this.activeTurnHalo = null;
    this.activeTurnTargetPos = new THREE.Vector3(0, 0.764, 0.78);
    this.activeTurnVisible = false;
    this.flyingCards = [];
    this.revealCards = [];

    this.tablePropsGroup = new THREE.Group();
    this.scene.add(this.tablePropsGroup);
    this.envPropsGroup = new THREE.Group();
    this.scene.add(this.envPropsGroup);
    this.pokerTableSlot = new THREE.Group();
    this.scene.add(this.pokerTableSlot);
    this.legacyBarGroup = null;
    this.legacyDoorGroup = null;
    this.legacyPoolLamp = null;
    this.lampShadeSlot = new THREE.Group();
    this.contactShadowTex = createContactShadowTexture();
    this.glowTexture = createSoftGlowTexture();
    this.stage = null;
    this.regulars = [];
    this.feltStyle = 'verde';
    this.viewShift = { x: 0, y: 0 };
    this.targetShift = { x: 0, y: 0 };

    this.smokeSprites = [];
    this.ashtraySmokeSprites = [];
    this.candleFlames = [];
    this.dustPoints = null;
    this.lampPivot = null;
    this.lampLight = null;
    this.wallRakeLeft = null;
    this.wallRakeRight = null;
    this.tensionLevel = 0;
    this.targetTension = 0;
    this.warmLampColor = new THREE.Color(0xffcf94);
    this.tensionLampColor = new THREE.Color(0xff6b3d);
    this.volumetricCone = null;
    this.ceilingFan = null;
    this.neonLight = null;

    this.life = new TableLife(this);
    this.venue = 'PUB';
    this.terrace = null;
    this.pubRoot = new THREE.Group();
    this.buildPubEnvironment();
    this.gatherPub();
    this.bindInputEvents();

    // Load all 38 Blender 4.5 .glb assets with real-time progress reporting for the Boot Screen!
    preloadBlenderProps((loaded, total, name) => {
      this.callbacks.onAssetProgress?.(loaded, total, name);
    }).then(() => {
      this.populateTableProps();
      this.populateEnvironmentProps();
      this.mountBlenderCageLamp();
      this.assetsReady = true;
      this.applyVenue();
      for (const entry of this.avatars.values()) {
        entry.avatar.refreshBlenderAssets();
      }
      // Pre-compile WebGL shaders before opening curtain so frame 1 of the Title Screen is already 60 FPS!
      this.renderer.shadowMap.needsUpdate = true;
      try {
        this.renderer.compile(this.scene, this.camera);
      } catch {}
      this.callbacks.onAssetsReady?.();
    });

    window.addEventListener('resize', () => this.onResize());
  }

  // Panno e dorso delle carte scelti da chi gioca.
  setCosmetics({ felt, back }) {
    if (back) setCardBackStyle(back);
    if (!felt || felt === this.feltStyle) return;
    this.feltStyle = felt;
    const maps = createDecoFelt(felt);
    const material = this.feltTop.material;
    material.map.dispose();
    material.normalMap.dispose();
    material.map = maps.map;
    material.normalMap = maps.normalMap;
  }

  // Con la grafica al minimo le comparse restano a casa; il coccodrillo al bancone sparisce se è seduto al tavolo.
  applyExtras() {
    const seated = new Set([...this.avatars.values()].map((e) => e.avatar.characterId));
    for (const regular of this.regulars) regular.root.visible = this.qualityKey !== 'turbo' && !(regular.pose === 'cliente' && seated.has('nilo'));
  }

  // Tutto ciò che è solo del bar finisce in un gruppo: tavolo, lampada e luci restano per ogni locale.
  gatherPub() {
    const shared = new Set([
      this.camera, this.hemi, this.muzzleLight, this.handGroup, this.pileGroup, this.tablePropsGroup, this.pokerTableSlot, this.lampPivot,
      this.neonLight, this.wallRakeLeft, this.wallRakeRight, this.feltTop, this.tableContactShadow, this.pileShadow, this.activeTurnHalo,
      this.dustPoints, ...this.rugParts, ...this.smokeSprites.map((s) => s.sprite)
    ]);
    for (const child of [...this.scene.children]) if (!shared.has(child)) this.pubRoot.add(child);
    this.scene.add(this.pubRoot);
    const { hemi, neonLight, wallRakeLeft: left, wallRakeRight: right } = this;
    const spot = (l) => l.position.toArray();
    this.pubLight = {
      hemi: [hemi.color.getHex(), hemi.groundColor.getHex(), hemi.intensity],
      neon: [neonLight.color.getHex(), spot(neonLight), 6.2],
      left: [left.color.getHex(), spot(left), 7.2, 3.0],
      right: [right.color.getHex(), spot(right), 6.4, 2.6],
      fog: this.scene.fog.color.getHex(),
      background: this.scene.background.getHex()
    };
    this.venueLight = this.pubLight;
  }

  /** Il locale scelto nelle regole: «PUB» o «ROOF». La terrazza si costruisce la prima volta che serve. */
  setVenue(id) {
    const next = id === 'ROOF' ? 'ROOF' : 'PUB';
    if (next === this.venue) return;
    this.venue = next;
    this.applyVenue();
  }

  applyVenue() {
    if (!this.assetsReady) return;
    const roof = this.venue === 'ROOF';
    if (roof && !this.terrace) {
      this.terrace = buildTerrace(this.glowTexture);
      this.scene.add(this.terrace.root);
    }
    this.pubRoot.visible = !roof;
    if (this.terrace) this.terrace.root.visible = roof;
    this.regulars = roof ? this.terrace.regulars : this.pubRegulars;
    const light = this.venueLight = roof ? TERRACE_LIGHT : this.pubLight;
    this.hemi.color.setHex(light.hemi[0]);
    this.hemi.groundColor.setHex(light.hemi[1]);
    this.hemi.intensity = light.hemi[2];
    for (const [lamp, [color, pos]] of [[this.neonLight, light.neon], [this.wallRakeLeft, light.left], [this.wallRakeRight, light.right]]) {
      lamp.color.setHex(color);
      lamp.position.fromArray(pos);
    }
    this.scene.fog.color.setHex(light.fog);
    this.scene.background.setHex(light.background);
    this.applyExtras();
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** Quante fiale di veleno prevede la partita (regola della stanza). */
  setVialCount(count) {
    const n = Math.max(1, Math.min(4, Number(count) || 2));
    if (n === this.vialCount) return;
    this.vialCount = n;
    for (const { avatar } of this.avatars.values()) avatar.setVialCount(n);
  }

  /** Schermata iniziale: inquadratura più vicina al personaggio scelto. */
  setCloseup(on) {
    // dal titolo si può passare dritti in partita: lo zoom non deve restare
    if (this.closeup && !on) this.targetFov = this.baseFov;
    this.closeup = Boolean(on);
    this.faceFill.intensity = on ? 11 : 6;
    this.faceFill.position.z = on ? -0.35 : 0;
  }

  /** Avanti veloce: niente cinematiche, restano solo gli esiti. */
  setFastMode(on) {
    this.fastMode = Boolean(on);
    if (this.fastMode) this.focusOverride = null;
  }

  // Sposta l'inquadratura quando un pannello copre parte dello schermo (frazioni di larghezza e altezza).
  setViewShift(x = 0, y = 0) {
    this.targetShift = { x, y };
  }

  setLookSensitivity(value) {
    this.lookSensitivity = THREE.MathUtils.clamp(Number(value) || 1.0, 0.35, 2.2);
  }

  setQuality(key) {
    if (!QUALITY_PRESETS[key]) return;
    this.qualityKey = key;
    this.adaptivePixelScale = 1.0;
    this.lowFpsStreak = 0;
    this.highFpsStreak = 0;
    const preset = QUALITY_PRESETS[key];
    this.bloomPass.enabled = preset.bloom;
    if (this.lampLight && preset.shadowSize && this.lampLight.shadow.mapSize.x !== preset.shadowSize) {
      this.lampLight.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
      if (this.lampLight.shadow.map) {
        this.lampLight.shadow.map.dispose();
        this.lampLight.shadow.map = null;
      }
    }
    this.applyExtras();
    this.applyEffectivePixelRatio();
  }

  applyEffectivePixelRatio() {
    const preset = QUALITY_PRESETS[this.qualityKey] || QUALITY_PRESETS.balanced;
    const dpr = Math.max(0.75, Math.min(window.devicePixelRatio || 1, preset.maxPixelRatio) * this.adaptivePixelScale);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.composer.setSize(window.innerWidth, window.innerHeight);
    this.bloomPass.setSize(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5));
  }

  getPerfStats() {
    return {
      fps: this.currentFps,
      quality: this.qualityKey,
      pixelRatio: Number(this.renderer.getPixelRatio().toFixed(2)),
      calls: this.renderer.info.render.calls,
      triangles: this.renderer.info.render.triangles,
      geometries: this.renderer.info.memory.geometries,
      textures: this.renderer.info.memory.textures
    };
  }

  freezeStaticMatrices(root, skipSet = null) {
    root.updateMatrixWorld(true);
    root.traverse((obj) => {
      if (obj === root) return;
      if (skipSet && skipSet.has(obj)) return;
      if (obj.name && obj.name.includes('CandleFlame')) return;
      obj.matrixAutoUpdate = false;
    });
  }

  /**
   * Batches a group of static architectural meshes by shared material into a handful of
   * merged BufferGeometries (turns ~135 wall/beam/window/pipe draw calls into ~10 draw calls!).
   */
  addBatchedStaticGroup(sourceGroup) {
    sourceGroup.updateMatrixWorld(true);
    const buckets = new Map(); // material -> { geos: [], receiveShadow: boolean }

    sourceGroup.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry || Array.isArray(obj.material)) return;
      let g = obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      if (g.index) g = g.toNonIndexed();
      // Normalize attributes so mergeGeometries never fails across Box/Plane/Cylinder
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }

      let bucket = buckets.get(obj.material);
      if (!bucket) {
        bucket = { geos: [], receiveShadow: false };
        buckets.set(obj.material, bucket);
      }
      bucket.geos.push(g);
      if (obj.receiveShadow) bucket.receiveShadow = true;
      obj.geometry.dispose();
    });

    const batchedRoot = new THREE.Group();
    for (const [mat, bucket] of buckets.entries()) {
      const merged = mergeGeometries(bucket.geos, false);
      for (const g of bucket.geos) g.dispose();
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.receiveShadow = bucket.receiveShadow;
      mesh.matrixAutoUpdate = false;
      batchedRoot.add(mesh);
    }
    batchedRoot.matrixAutoUpdate = false;
    this.scene.add(batchedRoot);
  }

  /**
   * Merges static repeated meshes inside an existing group (e.g. envPropsGroup / tablePropsGroup)
   * by shared material reference to slash ~120+ WebGL draw calls without touching shared GLB templates!
   */
  batchStaticGroupInPlace(rootGroup, skipSet = null) {
    rootGroup.updateMatrixWorld(true);
    const invRoot = new THREE.Matrix4().copy(rootGroup.matrixWorld).invert();
    const buckets = new Map();
    const kept = [];

    const isTreeVisible = (o) => {
      let cur = o;
      while (cur && cur !== rootGroup) {
        if (!cur.visible) return false;
        cur = cur.parent;
      }
      return true;
    };

    rootGroup.traverse((obj) => {
      if (obj === rootGroup) return;
      if (obj.isSprite || obj.isInstancedMesh) {
        kept.push(obj);
        return;
      }
      if (!obj.isMesh) return;
      if (!isTreeVisible(obj)) return;
      if ((skipSet && skipSet.has(obj)) || (obj.name && obj.name.includes('CandleFlame')) || Array.isArray(obj.material) || !obj.geometry) {
        kept.push(obj);
        return;
      }

      const relMat = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
      let g = obj.geometry.clone();
      g.applyMatrix4(relMat);
      if (g.index) g = g.toNonIndexed();
      for (const attrName of Object.keys(g.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          g.deleteAttribute(attrName);
        }
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }

      // Bucket by material-equivalence key AND spatial room zone so opaque PBR meshes sharing identical
      // textures & color/roughness across different .glb props collapse into 1 draw call per zone while
      // preserving frustum culling on off-camera rooms!
      const wp = new THREE.Vector3().setFromMatrixPosition(relMat);
      const zoneKey = `${wp.z < 0.2 ? 'F' : 'R'}_${wp.x < -1.5 ? 'L' : wp.x > 1.5 ? 'R' : 'C'}`;
      const m = obj.material;
      let matBucketKey = m;
      if (m && m.isMeshStandardMaterial && !m.transparent && !m.alphaMap && !m.emissiveMap) {
        const c = m.color ? m.color.getHex() : 0xffffff;
        const cq = (((c >> 16) & 0xf8) << 16) | (((c >> 8) & 0xf8) << 8) | (c & 0xf8);
        const e = m.emissive ? m.emissive.getHex() : 0;
        const rq = Math.round((m.roughness ?? 0.5) * 10);
        const mq = Math.round((m.metalness ?? 0) * 10);
        matBucketKey = `${m.map?.uuid || ''}|${m.normalMap?.uuid || ''}|${m.roughnessMap?.uuid || ''}|${cq}|${e}|${rq}|${mq}|${m.side}`;
      }
      let zoneMap = buckets.get(matBucketKey);
      if (!zoneMap) {
        zoneMap = new Map();
        buckets.set(matBucketKey, zoneMap);
      }
      let bucket = zoneMap.get(zoneKey);
      if (!bucket) {
        bucket = { mat: m, geos: [], receiveShadow: false, castShadow: false };
        zoneMap.set(zoneKey, bucket);
      }
      bucket.geos.push(g);
      if (obj.receiveShadow) bucket.receiveShadow = true;
      if (obj.castShadow) bucket.castShadow = true;
    });

    // Preserve world transforms of kept animated/sprite/instanced objects
    const keptSnapshots = kept.map((obj) => {
      const m = new THREE.Matrix4().multiplyMatrices(invRoot, obj.matrixWorld);
      return { obj, m };
    });

    while (rootGroup.children.length > 0) {
      rootGroup.remove(rootGroup.children[0]);
    }

    for (const zoneMap of buckets.values()) {
      for (const bucket of zoneMap.values()) {
        const mat = bucket.mat;
        const merged = bucket.geos.length === 1 ? bucket.geos[0] : mergeGeometries(bucket.geos, false);
        if (merged) {
          if (bucket.geos.length > 1) {
            for (const g of bucket.geos) g.dispose();
          }
          merged.computeBoundingSphere();
          const mesh = new THREE.Mesh(merged, mat);
          mesh.receiveShadow = bucket.receiveShadow;
          mesh.castShadow = bucket.castShadow;
          mesh.matrixAutoUpdate = false;
          rootGroup.add(mesh);
        } else {
          for (const g of bucket.geos) {
            const mesh = new THREE.Mesh(g, mat);
            mesh.receiveShadow = bucket.receiveShadow;
            mesh.castShadow = bucket.castShadow;
            mesh.matrixAutoUpdate = false;
            rootGroup.add(mesh);
          }
        }
      }
    }

    for (const { obj, m } of keptSnapshots) {
      m.decompose(obj.position, obj.quaternion, obj.scale);
      obj.updateMatrix();
      rootGroup.add(obj);
    }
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
    while (this.lampShadeSlot.children.length) removeMeshTree(this.lampShadeSlot.children[0]);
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
    while (this.tablePropsGroup.children.length) removeMeshTree(this.tablePropsGroup.children[0]);
    this.ashtraySmokeSprites = [];

    const metalPbr = getBrushedMetalPbrMaps();
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xb6893e,
      roughness: 0.24,
      metalness: 0.92,
      normalMap: metalPbr.normalMap,
      normalScale: new THREE.Vector2(0.4, 0.4),
      roughnessMap: metalPbr.roughnessMap,
      envMapIntensity: 2.1
    });
    // Al centro si giocano le carte, sul bordo stanno le cose di ognuno: gli oggetti comuni vivono nell'anello in mezzo.
    const spread = 1 + (this.tableMetrics.tableScale - 1) * 0.8;
    const at = (x, z) => [x * spread, z * spread];
    const [bottleX, bottleZ] = at(-0.44, -0.3);
    const [deckX, deckZ] = at(-0.52, -0.1);
    const [ashX, ashZ] = at(0.46, -0.34);
    DECK_SPOT.set(deckX, 0.792, deckZ);

    // Hero Center Bourbon Bottle (Blender 4.5 whiskey_bottle.glb + Custom 1924 Parchment Label + Gold Foil Neck Collar!)
    this.addContactShadow(this.tablePropsGroup, bottleX, 0.762, bottleZ, 0.12);
    const glbBottle = cloneBlenderProp('whiskey_bottle');
    if (glbBottle) {
      glbBottle.position.set(bottleX, 0.762, bottleZ);
      glbBottle.rotation.y = 0.45;
      this.tablePropsGroup.add(glbBottle);

      // Wrap authentic "DUBITO 1924 • KENTUCKY STRAIGHT BOURBON" parchment label & brass neck seal
      const heroLabel = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0565, 0.0565, 0.115, 20, 1, true, -Math.PI * 0.65, Math.PI * 1.3),
        new THREE.MeshStandardMaterial({
          map: createWhiskeyLabelTexture(),
          roughness: 0.72,
          metalness: 0.04,
          side: THREE.FrontSide
        })
      );
      heroLabel.position.set(bottleX, 0.875, bottleZ);
      heroLabel.rotation.y = 0.75;
      this.tablePropsGroup.add(heroLabel);

      const foilCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.022, 0.042, 14), brassMat);
      foilCollar.position.set(bottleX, 1.072, bottleZ);
      this.tablePropsGroup.add(foilCollar);
    }

    // Real 3D Stacked 1924 Dealer Card Deck (tiered crimson-backed deck + engraved brass Dealer Puck!)
    this.addContactShadow(this.tablePropsGroup, deckX, 0.762, deckZ, 0.085);
    const deckEdgeMat = new THREE.MeshStandardMaterial({ color: 0xe6d6b5, roughness: 0.70, metalness: 0.03 });
    const deckTopMat = new THREE.MeshStandardMaterial({
      map: getCardBackTexture(),
      normalMap: getCardLinenNormalMap(),
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.42,
      metalness: 0.08
    });
    const deckMats = [deckEdgeMat, deckEdgeMat, deckTopMat, deckEdgeMat, deckEdgeMat, deckEdgeMat];
    for (let layer = 0; layer < 4; layer++) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.0062, 0.15), deckMats);
      slab.position.set(deckX + (layer % 2 === 0 ? 0.0012 : -0.0012), 0.765 + layer * 0.0062, deckZ);
      slab.rotation.y = 0.36 + (layer - 1.5) * 0.025;
      this.tablePropsGroup.add(slab);
    }
    // Engraved Brass Dealer Button resting beside the deck
    const dealerPuck = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.026, 0.009, 18), brassMat);
    dealerPuck.position.set(deckX + 0.09, 0.766, deckZ + 0.06);
    this.tablePropsGroup.add(dealerPuck);
    const dealerRim = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.003, 6, 18), brassMat);
    dealerRim.rotation.x = Math.PI / 2;
    dealerRim.position.set(deckX + 0.09, 0.771, deckZ + 0.06);
    this.tablePropsGroup.add(dealerRim);

    const lighter = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.054, 0.014), brassMat);
    lighter.position.set(ashX - 0.11, 0.769, ashZ - 0.1);
    lighter.rotation.set(Math.PI / 2, 0.62, 0);
    this.tablePropsGroup.add(lighter);

    // Aged Brass Ashtray + Rising Smoke Wisp (Blender 4.5 ashtray.glb!)
    this.addContactShadow(this.tablePropsGroup, ashX, 0.762, ashZ, 0.13);
    const glbAshtray = cloneBlenderProp('ashtray');
    if (glbAshtray) {
      glbAshtray.position.set(ashX, 0.762, ashZ);
      glbAshtray.rotation.y = 0.6;
      this.tablePropsGroup.add(glbAshtray);
    } else {
      const ashtray = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.076, 0.025, 16),
        brassMat
      );
      ashtray.position.set(ashX, 0.775, ashZ);
      this.tablePropsGroup.add(ashtray);
    }

    const smokeTex = createSmokeCloudTexture();
    for (let s = 0; s < 3; s++) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: smokeTex, transparent: true, opacity: 0.15, depthWrite: false, color: 0xddd2c6 })
      );
      sp.position.set(ashX, 0.84 + s * 0.16, ashZ);
      sp.scale.set(0.11, 0.11, 1);
      this.tablePropsGroup.add(sp);
      this.ashtraySmokeSprites.push({ sprite: sp, phase: s / 3, x: ashX });
    }

    // Il piatto: pile di gettoni disordinate, qualcuno rotolato via
    const chipGeo = new THREE.CylinderGeometry(0.026, 0.026, 0.0065, 20);
    const chipMat = new THREE.MeshStandardMaterial({ map: createPokerChipTexture(), roughness: 0.40, metalness: 0.12 });
    const stacks = [[-0.5, 0.36, 7], [-0.44, 0.4, 4], [-0.53, 0.42, 2], [0.5, 0.4, 6], [0.56, 0.36, 3], [0.33, -0.5, 5], [0.27, -0.53, 3], [-0.36, 0.45, 1], [0.44, 0.47, 1], [0.21, -0.47, 1]];
    const chips = new THREE.InstancedMesh(chipGeo, chipMat, stacks.reduce((n, s) => n + s[2], 0));
    const dummy = new THREE.Object3D();
    const chipPalette = [0x991b1b, 0xd97706, 0x1e3a5f, 0xd6ccb8];
    const tmpCol = new THREE.Color();
    let idx = 0;
    stacks.forEach(([sx, sz, count], pile) => {
      const [x, z] = at(sx, sz);
      this.addContactShadow(this.tablePropsGroup, x, 0.7625, z, 0.045);
      for (let k = 0; k < count; k++) {
        dummy.position.set(x + (Math.random() - 0.5) * 0.007, 0.7655 + k * 0.0066, z + (Math.random() - 0.5) * 0.007);
        dummy.rotation.set(0, Math.random() * Math.PI, 0);
        dummy.updateMatrix();
        chips.setMatrixAt(idx, dummy.matrix);
        tmpCol.setHex(chipPalette[(pile + (k > 3 ? 1 : 0)) % chipPalette.length]);
        chips.setColorAt(idx++, tmpCol);
      }
    });
    chips.receiveShadow = true;
    this.tablePropsGroup.add(chips);

    // Batch repeated coasters, glasses, bourbon liquids & ice cubes into minimal draw calls!
    this.batchStaticGroupInPlace(this.tablePropsGroup);
  }

  populateEnvironmentProps() {
    while (this.envPropsGroup.children.length) removeMeshTree(this.envPropsGroup.children[0]);
    this.candleFlames = [];

    // 1. 6 Sculpted Blender Speakeasy Bar Stools along the back bar
    for (let i = 0; i < 6; i++) {
      const stool = cloneBlenderProp('bar_stool');
      if (stool) {
        stool.position.set(-2.25 + i * 0.90, 0, -4.16);
        stool.rotation.y = i * 0.4;
        this.envPropsGroup.add(stool);
      }
    }

    // 2. 5 Bulging Staved Oak Whiskey Barrels with Brass Spigots in corners
    const barrelPlacements = [
      { pos: [-5.42, 0, -5.32], rotY: 0.45 },
      { pos: [-4.62, 0, -5.48], rotY: 0.15 },
      { pos: [-5.02, 0.90, -5.40], rotY: 0.32 },
      { pos: [5.42, 0, 5.25], rotY: -2.4 },
      { pos: [-5.35, 0, 5.35], rotY: 2.3 }
    ];
    for (const bp of barrelPlacements) {
      const barrel = cloneBlenderProp('oak_barrel');
      if (barrel) {
        barrel.position.set(...bp.pos);
        barrel.rotation.y = bp.rotY;
        this.envPropsGroup.add(barrel);
      }
    }

    // 3. Art Deco Wurlitzer 1015 Jukebox in back-right corner
    const juke = cloneBlenderProp('wurlitzer_jukebox');
    if (juke) {
      juke.position.set(4.95, 0, -5.35);
      juke.rotation.y = -0.52;
      this.envPropsGroup.add(juke);
    }

    // 4. Polished Brass 3-Tap Beer Tower & Antique Brass Cash Register on the bar counter!
    const tap = cloneBlenderProp('beer_tap_tower');
    if (tap) {
      tap.position.set(-1.45, 1.145, -4.92);
      this.envPropsGroup.add(tap);
    }
    const reg = cloneBlenderProp('cash_register');
    if (reg) {
      reg.position.set(2.15, 1.145, -5.02);
      reg.rotation.y = -0.35;
      this.envPropsGroup.add(reg);
    }

    // 5. 5 Curved Brass Gooseneck Wall Sconces with glowing amber shades above artwork & chalkboard
    const sconceSpots = [
      { pos: [-6.30, 3.44, -2.75], rotY: Math.PI / 2 },
      { pos: [-6.30, 3.44, 2.75], rotY: Math.PI / 2 },
      { pos: [6.30, 3.44, -2.75], rotY: -Math.PI / 2 },
      { pos: [0, 3.54, 6.30], rotY: Math.PI },
      { pos: [-4.35, 3.38, -6.28], rotY: 0 }
    ];
    for (const sp of sconceSpots) {
      const sc = cloneBlenderProp('wall_sconce');
      if (sc) {
        sc.position.set(...sp.pos);
        sc.rotation.y = sp.rotY;
        this.envPropsGroup.add(sc);
      }
    }

    // 6. 4 Turned-Leg Bistro Side Tables with Brass Candelabrum, Whiskey Glasses & Bottles (lived-in speakeasy booths — zero dummy NPCs!)
    const sideCoords = [[-4.35, -3.35], [4.35, -3.25], [-4.35, 3.55], [4.35, 3.55]];
    sideCoords.forEach(([tx, tz], i) => {
      const tbl = cloneBlenderProp('side_table');
      if (tbl) {
        tbl.position.set(tx, 0, tz);
        tbl.rotation.y = i * 1.1;
        tbl.traverse((c) => {
          if (c.isMesh && c.name.includes('CandleFlame')) {
            this.candleFlames.push({ mesh: c, phase: i * 1.7 });
          }
        });
        this.envPropsGroup.add(tbl);

        // Add atmospheric tabletop whiskey glasses & spare bourbon bottle on each bistro table
        const sideGlass = cloneBlenderProp('whiskey_glass');
        if (sideGlass) {
          sideGlass.position.set(tx + (tx < 0 ? 0.18 : -0.18), 0.772, tz + 0.14);
          this.envPropsGroup.add(sideGlass);
        }
        if (i % 2 === 0) {
          const sideAsh = cloneBlenderProp('ashtray');
          if (sideAsh) {
            sideAsh.position.set(tx + (tx < 0 ? -0.16 : 0.16), 0.772, tz - 0.12);
            this.envPropsGroup.add(sideAsh);
          }
        }
      }
    });

    // 7. 4 Deep-Tufted Oxblood Leather Chesterfield Speakeasy Sofas framing the side lounge alcoves!
    const boothSpots = [
      { pos: [-5.62, 0, -3.28], rotY: Math.PI / 2 - 0.14 },
      { pos: [5.62, 0, -3.22], rotY: -Math.PI / 2 + 0.14 },
      { pos: [-5.62, 0, 3.48], rotY: Math.PI / 2 + 0.12 },
      { pos: [5.62, 0, 3.48], rotY: -Math.PI / 2 - 0.12 }
    ];
    for (const bs of boothSpots) {
      const booth = cloneBlenderProp('speakeasy_booth');
      if (booth) {
        booth.position.set(...bs.pos);
        booth.rotation.y = bs.rotY;
        this.envPropsGroup.add(booth);
      }
    }

    // 8. Vintage Brass Horn Gramophone perched prominently on the corner whiskey barrel!
    const gramo = cloneBlenderProp('vintage_gramophone');
    if (gramo) {
      gramo.position.set(-4.62, 0.90, -5.48);
      gramo.rotation.y = 0.58;
      this.envPropsGroup.add(gramo);
    }

    // 9. Antique Pendulum Wall Clock mounted on the right brick wall
    const clock = cloneBlenderProp('wall_clock');
    if (clock) {
      clock.position.set(6.32, 3.02, -4.55);
      clock.rotation.y = -Math.PI / 2;
      this.envPropsGroup.add(clock);
    }

    // 10. Turned Wooden Coat Rack with hanging Noir Fedora Hat in the left-rear corner
    const rack = cloneBlenderProp('coat_rack');
    if (rack) {
      rack.position.set(-3.95, 0, 5.85);
      rack.rotation.y = 0.9;
      this.envPropsGroup.add(rack);
    }

    // 11. 2 Wall Decor Shelves with vintage books, rare bottles & glowing oil lantern!
    const shelfSpots = [
      { pos: [-6.30, 2.02, 5.15], rotY: Math.PI / 2 },
      { pos: [2.95, 2.25, 6.30], rotY: Math.PI }
    ];
    for (const sh of shelfSpots) {
      const shelf = cloneBlenderProp('wall_shelf_decor');
      if (shelf) {
        shelf.position.set(...sh.pos);
        shelf.rotation.y = sh.rotY;
        this.envPropsGroup.add(shelf);
      }
    }

    // 12. 2 Open Mahogany Poker Chip Chests (one on bar counter, one on back side table!)
    const chest1 = cloneBlenderProp('poker_chest');
    if (chest1) {
      chest1.position.set(0.15, 1.145, -4.85);
      chest1.rotation.y = 0.22;
      this.envPropsGroup.add(chest1);
    }
    const chest2 = cloneBlenderProp('poker_chest');
    if (chest2) {
      chest2.position.set(4.18, 0.772, 3.38);
      chest2.rotation.y = -0.85;
      this.envPropsGroup.add(chest2);
    }

    // 13. Bar Counter Hero Glassware & Cocktail Setting (no stiff background dummy NPCs — pure photorealistic pub!)
    const barBottle = cloneBlenderProp('whiskey_bottle');
    if (barBottle) {
      barBottle.position.set(-0.62, 1.145, -4.92);
      barBottle.rotation.y = 0.25;
      this.envPropsGroup.add(barBottle);
    }
    for (const bx of [-0.42, -0.26, 1.25]) {
      const barGlass = cloneBlenderProp('whiskey_glass');
      if (barGlass) {
        barGlass.position.set(bx, 1.145, -4.88);
        this.envPropsGroup.add(barGlass);
      }
    }
    const barAshtray = cloneBlenderProp('ashtray');
    if (barAshtray) {
      barAshtray.position.set(1.48, 1.145, -4.84);
      this.envPropsGroup.add(barAshtray);
    }

    // 15. Vintage Speakeasy Pool Table (mahogany, green baize, colored billiard balls & cue) + green pendant shade!
    const pool = cloneBlenderProp('pool_table');
    if (pool) {
      pool.position.set(2.25, 0, 4.45);
      pool.rotation.y = Math.PI / 2;
      this.envPropsGroup.add(pool);
    }

    // 16. Floor-Standing Wood & Iron Wine/Whiskey Rack filled with 16 horizontal bottles!
    const wine = cloneBlenderProp('wine_rack');
    if (wine) {
      wine.position.set(5.98, 0, 1.75);
      wine.rotation.y = -Math.PI / 2;
      this.envPropsGroup.add(wine);
    }

    // 17. Antique 1930s One-Armed Bandit Slot Machine with illuminated reels!
    const slot = cloneBlenderProp('vintage_slot_machine');
    if (slot) {
      slot.position.set(5.85, 0, -1.55);
      slot.rotation.y = -Math.PI / 2 - 0.18;
      this.envPropsGroup.add(slot);
    }

    // 18. 3 Glowing Brass Speakeasy Floor Lamps with fringed shades creating warm pools along the walls!
    for (const [lx, lz] of [[-5.6, -4.35], [5.55, -4.45], [-5.55, 4.75]]) {
      const flamp = cloneBlenderProp('floor_lamp_noir');
      if (flamp) {
        flamp.position.set(lx, 0, lz);
        this.envPropsGroup.add(flamp);
      }
    }

    this.tableReady = true;
    this.mountTable();

    // 20. Sculpted Blender Back Bar Counter + Pilasters + Brass Footrail + Hanging Stemware Rack!
    const glbBar = cloneBlenderProp('speakeasy_bar_counter');
    if (glbBar) {
      if (this.legacyBarGroup) this.legacyBarGroup.visible = false;
      glbBar.position.set(0, 0, -5.05);
      this.envPropsGroup.add(glbBar);
    }

    // 21. Sculpted Blender Vintage Brass & Walnut Ceiling Fan (replaces box blades!)
    const glbFan = cloneBlenderProp('ceiling_fan_noir');
    if (glbFan && this.ceilingFan) {
      while (this.ceilingFan.children.length) removeMeshTree(this.ceilingFan.children[0]);
      this.ceilingFan.position.set(0, 5.20, -3.5);
      this.ceilingFan.add(glbFan);
    }

    // 22. Sculpted Blender Reinforced Speakeasy Door with iron hinges, brass peephole & knocker!
    const glbDoor = cloneBlenderProp('speakeasy_door');
    if (glbDoor) {
      if (this.legacyDoorGroup) this.legacyDoorGroup.visible = false;
      glbDoor.position.set(-2.55, 0, 6.32);
      glbDoor.rotation.y = Math.PI;
      this.envPropsGroup.add(glbDoor);
    }

    // 23. Sculpted Blender 3-Shade Green Enamel Billiard Pendant Lamp above the Pool Table!
    const glbBilLamp = cloneBlenderProp('billiard_lamp');
    if (glbBilLamp) {
      if (this.legacyPoolLamp) this.legacyPoolLamp.visible = false;
      glbBilLamp.position.set(2.25, 2.58, 4.45);
      this.envPropsGroup.add(glbBilLamp);
    }

    // 24. Art Deco Whiskey Display Cabinet with crystal decanters & stacked glasses
    const glbCab = cloneBlenderProp('whiskey_cabinet');
    if (glbCab) {
      glbCab.position.set(-0.35, 0, 5.95);
      glbCab.rotation.y = Math.PI;
      this.envPropsGroup.add(glbCab);
    }

    // 25. Bronze Stag Trophy Plaque mounted on carved wooden shield on the right/left brick walls!
    const stag1 = cloneBlenderProp('trophy_stag_head');
    if (stag1) {
      stag1.position.set(6.30, 3.22, 1.35);
      stag1.rotation.y = -Math.PI / 2;
      this.envPropsGroup.add(stag1);
    }
    const stag2 = cloneBlenderProp('trophy_stag_head');
    if (stag2) {
      stag2.position.set(-6.30, 3.22, -4.35);
      stag2.rotation.y = Math.PI / 2;
      this.envPropsGroup.add(stag2);
    }

    if (this.stage) removeMeshTree(this.stage.root);
    this.stage = buildStage(this.glowTexture);
    this.pubRoot.add(this.stage.root);
    for (const regular of this.pubRegulars || []) removeMeshTree(regular.root);
    const barRegulars = buildBarRegulars();
    for (const regular of barRegulars) this.pubRoot.add(regular.root);
    this.regulars = this.pubRegulars = [...this.stage.regulars, ...barRegulars];
    this.applyExtras();

    // Batch all static repeated Blender environment props by shared material (slashes ~120+ draw calls for 45–60 FPS!)
    const animatedSkip = new Set();
    for (const cf of this.candleFlames) animatedSkip.add(cf.mesh);
    this.batchStaticGroupInPlace(this.envPropsGroup, animatedSkip);
  }

  mountTable() {
    if (!this.tableReady) return;
    while (this.pokerTableSlot.children.length) removeMeshTree(this.pokerTableSlot.children[0]);
    this.pokerTableSlot.add(buildTable(this.tableMetrics.tableScale));
    this.freezeStaticMatrices(this.pokerTableSlot);
  }

  buildPubEnvironment() {
    const woodMaps = createWoodMaps(6);
    const feltMaps = createDecoFelt(this.feltStyle);
    const brickMaps = createBrickMaps(4, 2);
    const rugMaps = createDecoRug();
    const ceilingMaps = createCeilingMaps(5);
    const richWoodPbr = getRichWoodPbrMaps();
    const metalPbr = getBrushedMetalPbrMaps();
    const rainyWinTex = createRainyWindowTexture();

    // 1. DRAMATIC CHIAROSCURO SPEAKEASY LIGHTING (1 shadow caster + 3 warm raking bounce lights so 1024px brick & hardwood normal maps pop!)
    const hemi = this.hemi = new THREE.HemisphereLight(0x6f93a8, 0x2c1a12, 0.92);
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

    const initShadow = QUALITY_PRESETS[this.qualityKey]?.shadowSize || 768;
    this.lampLight = new THREE.SpotLight(0xffbe64, 46, 15, Math.PI * 0.39, 0.62, 1.32);
    this.lampLight.position.set(0, -1.96, 0);
    this.lampLight.castShadow = true;
    this.lampLight.shadow.mapSize.set(initShadow, initShadow);
    this.lampLight.shadow.bias = -0.0005;
    this.lampPivot.add(this.lampLight);

    const lampTarget = new THREE.Object3D();
    lampTarget.position.set(0, -4.46, 0);
    this.lampPivot.add(lampTarget);
    this.lampLight.target = lampTarget;

    const faceFill = this.faceFill = new THREE.PointLight(0xffc88c, 6, 5.5, 1.5);
    faceFill.position.set(0, -3.35, 0);
    this.lampPivot.add(faceFill);

    this.volumetricCone = createVolumetricCone();
    this.volumetricCone.mesh.position.set(0, -1.96, 0);
    this.lampPivot.add(this.volumetricCone.mesh);

    // Warm amber-crimson back-bar glow illuminating the turned glass bottles & brass rail!
    this.neonLight = new THREE.PointLight(0xea6a38, 9.6, 13.5, 1.42);
    this.neonLight.position.set(0, 2.55, -4.85);
    this.scene.add(this.neonLight);

    // Raking warm amber sconce/floor-lamp fill lights on BOTH sides so 1024px brick walls, slot machine, dartboard & hardwood planks shine in 3D relief!
    const wallRakeLeft = new THREE.PointLight(0xffa44c, 7.2, 12.5, 1.5);
    wallRakeLeft.position.set(-3.9, 2.9, 0.1);
    this.scene.add(wallRakeLeft);
    this.wallRakeLeft = wallRakeLeft;

    const wallRakeRight = new THREE.PointLight(0xff9c44, 6.4, 12.0, 1.52);
    wallRakeRight.position.set(4.25, 2.35, -0.85);
    this.scene.add(wallRakeRight);
    this.wallRakeRight = wallRakeRight;

    // 2. PHOTOREALISTIC SPEAKEASY ARCHITECTURE: 1024px AGED HARDWOOD FLOOR, WOVEN PERSIAN RUG, PRESSED-TIN CEILING & WAINSCOTING
    const floorMat = new THREE.MeshStandardMaterial({
      map: woodMaps.map,
      normalMap: woodMaps.normalMap,
      normalScale: new THREE.Vector2(1.55, 1.55),
      roughnessMap: woodMaps.roughnessMap,
      roughness: 0.72,
      metalness: 0.08,
      envMapIntensity: 1.48
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Baked Floor Perimeter Ambient Occlusion shadow (grounds walls, booths, barrels & bar naturally into floorboards!)
    const floorAO = new THREE.Mesh(
      new THREE.PlaneGeometry(13.6, 13.6),
      new THREE.MeshBasicMaterial({
        map: createFloorAOTexture(),
        transparent: true,
        opacity: 0.72,
        depthWrite: false
      })
    );
    floorAO.rotation.x = -Math.PI / 2;
    floorAO.position.y = 0.002;
    this.scene.add(floorAO);

    // Ornate 1024px Hand-Knotted Vintage Persian Tabriz Rug (with woven wool normal map, grounded drop shadow & cotton fringe tassels!)
    const rugMat = new THREE.MeshStandardMaterial({
      map: rugMaps.map,
      normalMap: rugMaps.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.95,
      metalness: 0.02,
      envMapIntensity: 0.72
    });
    const rugW = 5.6;
    const rugD = 5.6;
    // Tight realistic shadow rim right under the Persian rug's thickness (grounds the woven edge cleanly onto oak planks!)
    const rugDropShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(rugW + 0.09, rugD + 0.09),
      new THREE.MeshBasicMaterial({
        color: 0x050302,
        transparent: true,
        opacity: 0.48,
        depthWrite: false
      })
    );
    rugDropShadow.rotation.x = -Math.PI / 2;
    rugDropShadow.position.y = 0.0032;
    this.scene.add(rugDropShadow);

    const rug = new THREE.Mesh(new THREE.BoxGeometry(rugW, 0.014, rugD), rugMat);
    rug.position.y = 0.009;
    rug.receiveShadow = true;
    this.scene.add(rug);
    this.rugParts = [rugDropShadow, rug];

    // Authentic cream hand-knotted linen fringe strips along left & right edges of the Persian rug + entrance runner!
    const fringeTex = createRugFringeTexture();
    const fringeMat = new THREE.MeshStandardMaterial({
      map: fringeTex,
      transparent: true,
      alphaTest: 0.14,
      roughness: 0.94,
      metalness: 0.0,
      side: THREE.DoubleSide
    });
    const fringeGroup = new THREE.Group();
    const fringeLen = 0.15;
    for (const side of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(rugD, fringeLen), fringeMat);
      strip.rotation.x = -Math.PI / 2;
      strip.rotation.z = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      strip.position.set(side * (rugW * 0.5 + fringeLen * 0.46), 0.0055, 0);
      strip.receiveShadow = true;
      fringeGroup.add(strip);
    }

    const entranceRunner = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.011, 3.65), rugMat);
    entranceRunner.position.set(-2.55, 0.007, 4.35);
    entranceRunner.receiveShadow = true;
    this.scene.add(entranceRunner);

    for (const end of [-1, 1]) {
      const rStrip = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.12), fringeMat);
      rStrip.rotation.x = -Math.PI / 2;
      rStrip.rotation.z = end > 0 ? 0 : Math.PI;
      rStrip.position.set(-2.55, 0.005, 4.35 + end * (3.65 * 0.5 + 0.055));
      rStrip.receiveShadow = true;
      fringeGroup.add(rStrip);
    }
    this.addBatchedStaticGroup(fringeGroup);

    // Pressed-tin 1924 cellar ceiling (textured + embossed normal map!)
    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshStandardMaterial({
        map: ceilingMaps.map,
        normalMap: ceilingMaps.normalMap,
        normalScale: new THREE.Vector2(1.35, 1.35),
        roughness: 0.68,
        metalness: 0.26,
        envMapIntensity: 1.05
      })
    );
    ceil.position.y = 5.25;
    ceil.rotation.x = Math.PI / 2;
    this.scene.add(ceil);

    // Static architectural geometry container — merged by material at end of build for ~10 draw calls total!
    const staticArch = new THREE.Group();

    // Rich 2D PBR-textured Walnut/Mahogany architectural wood & Brushed Brass/Iron trims!
    const beamMat = new THREE.MeshStandardMaterial({
      color: 0x3b2214,
      map: richWoodPbr.map,
      normalMap: richWoodPbr.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: richWoodPbr.roughnessMap,
      roughness: 0.68,
      metalness: 0.06,
      envMapIntensity: 1.15
    });
    const darkWalnutMat = new THREE.MeshStandardMaterial({
      color: 0x4c2917,
      map: richWoodPbr.map,
      normalMap: richWoodPbr.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: richWoodPbr.roughnessMap,
      roughness: 0.50,
      metalness: 0.08,
      envMapIntensity: 1.32
    });
    const brassDecorMat = new THREE.MeshStandardMaterial({
      color: 0xc29240,
      normalMap: metalPbr.normalMap,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughnessMap: metalPbr.roughnessMap,
      roughness: 0.26,
      metalness: 0.92,
      envMapIntensity: 2.05
    });
    const ironMat = new THREE.MeshStandardMaterial({
      color: 0x1d1d20,
      normalMap: metalPbr.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: metalPbr.roughnessMap,
      roughness: 0.42,
      metalness: 0.84,
      envMapIntensity: 1.45
    });

    for (const bz of [-4.4, -2.2, 0, 2.2, 4.4]) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(13.2, 0.28, 0.26), beamMat);
      beam.position.set(0, 5.12, bz);
      staticArch.add(beam);

      // Diagonal timber knee-braces with wrought-iron straps tying beams to side walls (true cellar tavern vaulting!)
      for (const sx of [-1, 1]) {
        const brace = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.20, 0.20), darkWalnutMat);
        brace.position.set(sx * 5.88, 4.62, bz);
        brace.rotation.z = sx * 0.78;
        staticArch.add(brace);
        const strap = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.24, 0.24), ironMat);
        strap.position.set(sx * 5.65, 4.82, bz);
        strap.rotation.z = sx * 0.78;
        staticArch.add(strap);
      }
    }
    for (const bx of [-4.2, -1.4, 1.4, 4.2]) {
      const joist = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.16, 13.0), beamMat);
      joist.position.set(bx, 5.16, 0);
      staticArch.add(joist);
    }

    // Photorealistic 1024px weathered brick walls + PBR oiled mahogany wainscoting, baseboard plinth, brass inlay & pilasters!
    const brickWallMat = new THREE.MeshStandardMaterial({
      map: brickMaps.map,
      normalMap: brickMaps.normalMap,
      normalScale: new THREE.Vector2(1.85, 1.85),
      roughnessMap: brickMaps.roughnessMap,
      roughness: 0.90,
      metalness: 0.03,
      envMapIntensity: 0.85
    });
    const wallpaperMat = new THREE.MeshStandardMaterial({
      map: createDecoWallpaper(),
      roughness: 0.62,
      metalness: 0.12,
      envMapIntensity: 0.9
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x351c0f,
      map: richWoodPbr.map,
      normalMap: richWoodPbr.normalMap,
      normalScale: new THREE.Vector2(0.9, 0.9),
      roughnessMap: richWoodPbr.roughnessMap,
      roughness: 0.58,
      metalness: 0.07,
      envMapIntensity: 1.22
    });
    const walls = [
      { pos: [0, 2.65, -6.4], rot: 0 },
      { pos: [0, 2.65, 6.4], rot: Math.PI },
      { pos: [-6.4, 2.65, 0], rot: Math.PI / 2 },
      { pos: [6.4, 2.65, 0], rot: -Math.PI / 2 }
    ];
    for (const w of walls) {
      const wg = new THREE.Group();
      wg.position.set(w.pos[0], 0, w.pos[2]);
      wg.rotation.y = w.rot;

      const wall = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 5.5), w.rot === 0 ? brickWallMat : wallpaperMat);
      wall.position.y = 2.65;
      wall.receiveShadow = true;
      wg.add(wall);

      // Molded lower wainscoting backing
      const panel = new THREE.Mesh(new THREE.BoxGeometry(13.0, 1.42, 0.08), trimMat);
      panel.position.set(0, 0.71, 0.04);
      wg.add(panel);

      // Stepped baseboard plinth along the floor (grounds every wall realistically!)
      const baseboard = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.16, 0.13), beamMat);
      baseboard.position.set(0, 0.08, 0.065);
      wg.add(baseboard);

      // Sculpted dado chair rail + thin brass inlay trim strip
      const chairRail = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.09, 0.15), darkWalnutMat);
      chairRail.position.set(0, 1.44, 0.075);
      wg.add(chairRail);
      const railBrass = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.016, 0.16), brassDecorMat);
      railBrass.position.set(0, 1.38, 0.08);
      wg.add(railBrass);

      const crown = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.20, 0.18), beamMat);
      crown.position.set(0, 5.14, 0.09);
      wg.add(crown);

      // Recessed double-molded wainscoting bays with vertical stiles & brass corner studs
      for (let k = -5.4; k <= 5.4; k += 1.35) {
        const outerMold = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.94, 0.03), darkWalnutMat);
        outerMold.position.set(k, 0.76, 0.092);
        wg.add(outerMold);
        const innerField = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.80, 0.045), trimMat);
        innerField.position.set(k, 0.76, 0.094);
        wg.add(innerField);
      }

      // Fluted timber pilasters with molded bases, capitals & brass collar bands
      for (const px of [-3.9, 3.9]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.32, 5.2, 0.24), beamMat);
        pil.position.set(px, 2.6, 0.12);
        wg.add(pil);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.30), darkWalnutMat);
        base.position.set(px, 0.12, 0.14);
        wg.add(base);
        const cap = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.18, 0.32), darkWalnutMat);
        cap.position.set(px, 4.94, 0.14);
        wg.add(cap);
        const collar = new THREE.Mesh(new THREE.BoxGeometry(0.37, 0.045, 0.28), brassDecorMat);
        collar.position.set(px, 4.82, 0.13);
        wg.add(collar);
      }
      staticArch.add(wg);
    }

    for (const [px, pz] of [[-6.2, -6.2], [6.2, -6.2], [-6.2, 6.2], [6.2, 6.2]]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.48, 5.4, 0.48), beamMat);
      pillar.position.set(px, 2.7, pz);
      staticArch.add(pillar);
    }

    // 3. TALL PUB WINDOWS WITH RAINY MIDNIGHT ALLEY BOKEH, WARM WOOD VENETIAN BLINDS & PLEATED VELVET DRAPES!
    const winGlassMat = new THREE.MeshBasicMaterial({ map: rainyWinTex, color: new THREE.Color(1.3, 1.45, 1.6) });
    const drapeMat = createVelvet(0x6d1420);
    const shaftMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.045,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    // Solo a destra: a sinistra c'e' il palco.
    for (const side of [1]) {
      const winGroup = new THREE.Group();
      winGroup.position.set(side * 6.32, 3.05, 0.0);
      winGroup.rotation.y = side === -1 ? Math.PI / 2 : -Math.PI / 2;

      const winFrame = new THREE.Mesh(new THREE.BoxGeometry(1.92, 2.22, 0.12), darkWalnutMat);
      winGroup.add(winFrame);

      // Molded projecting wooden windowsill
      const sill = new THREE.Mesh(new THREE.BoxGeometry(2.12, 0.08, 0.22), darkWalnutMat);
      sill.position.set(0, -1.12, 0.07);
      winGroup.add(sill);

      const pane = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 1.94), winGlassMat);
      pane.position.z = 0.064;
      winGroup.add(pane);

      // Refined thinner angled wood Venetian blind slats (lets the rainy city glow peek through naturally!)
      for (let s = 0; s < 13; s++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(1.60, 0.028, 0.052), beamMat);
        slat.position.set(0, -0.84 + s * 0.14, 0.082);
        slat.rotation.x = 0.56;
        winGroup.add(slat);
      }

      // Curtain rod + brass finials + pleated crimson velvet drapes flanking each window
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 2.52, 8), brassDecorMat);
      rod.rotation.z = Math.PI / 2;
      rod.position.set(0, 1.18, 0.13);
      winGroup.add(rod);
      for (const ds of [-1, 1]) {
        const finial = new THREE.Mesh(new THREE.SphereGeometry(0.036, 8, 8), brassDecorMat);
        finial.position.set(ds * 1.28, 1.18, 0.13);
        winGroup.add(finial);
        const drape = new THREE.Mesh(createDrapeGeometry(0.62, 2.9, 5, 0.05, 0.42), drapeMat);
        drape.position.set(ds * 1.0, -0.26, 0.16);
        winGroup.add(drape);
      }

      // Diagonal cool moonlight shaft angling down into the smoky room
      const shaft = new THREE.Mesh(new THREE.PlaneGeometry(1.55, 4.2), shaftMat);
      shaft.position.set(0, -1.0, 1.75);
      shaft.rotation.x = -0.95;
      winGroup.add(shaft);

      staticArch.add(winGroup);
    }

    // 4. WALL ART, CHALKBOARD MENU, DARTBOARD, NEON, COPPER PIPES & OVERHEAD GLASS RACK
    const frameMat = new THREE.MeshStandardMaterial({
      color: 0x4a2915,
      map: richWoodPbr.map,
      normalMap: richWoodPbr.normalMap,
      normalScale: new THREE.Vector2(0.8, 0.8),
      roughness: 0.42,
      metalness: 0.15,
      envMapIntensity: 1.35
    });
    const copperMat = new THREE.MeshStandardMaterial({
      color: 0x9c552d,
      normalMap: metalPbr.normalMap,
      roughnessMap: metalPbr.roughnessMap,
      roughness: 0.30,
      metalness: 0.90,
      envMapIntensity: 1.9
    });

    // Industrial speakeasy copper pipes running along ceiling edges & down corner walls!
    for (const side of [-1, 1]) {
      const pipeH = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 12.6, 10), copperMat);
      pipeH.rotation.x = Math.PI / 2;
      pipeH.position.set(side * 6.08, 4.78, 0);
      staticArch.add(pipeH);
      const pipeV = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 4.8, 10), copperMat);
      pipeV.position.set(side * 6.08, 2.4, -5.85);
      staticArch.add(pipeV);
    }

    // Flush batched walls, beams, wainscoting, windows & copper pipes into ~10 merged draw calls!
    this.addBatchedStaticGroup(staticArch);

    // Overhead wrought-iron & mahogany stemware rack + Bar counter fallback (replaced cleanly by Blender speakeasy_bar_counter.glb!)
    this.legacyBarGroup = new THREE.Group();
    this.scene.add(this.legacyBarGroup);

    const rackGroup = new THREE.Group();
    rackGroup.position.set(0, 3.35, -5.02);
    rackGroup.add(new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.06, 0.72), darkWalnutMat));
    for (const rx of [-1.85, 1.85]) {
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1.85, 8), ironMat);
      hanger.position.set(rx, 0.92, 0);
      rackGroup.add(hanger);
    }
    const stemMat = new THREE.MeshStandardMaterial({ color: 0xe8e2d8, roughness: 0.12, metalness: 0.15, transparent: true, opacity: 0.55 });
    for (let gi = 0; gi < 10; gi++) {
      const gx = -1.62 + gi * 0.36;
      const cup = new THREE.Mesh(new THREE.ConeGeometry(0.048, 0.11, 10, 1, true), stemMat);
      cup.position.set(gx, -0.14, 0.08);
      rackGroup.add(cup);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 6), stemMat);
      stem.position.set(gx, -0.06, 0.08);
      rackGroup.add(stem);
    }
    this.legacyBarGroup.add(rackGroup);

    [
      { pos: [-6.30, 2.55, -2.75], rotY: Math.PI / 2, idx: 0 },
      { pos: [-6.30, 2.55, 2.75], rotY: Math.PI / 2, idx: 2 },
      { pos: [6.30, 2.55, -2.75], rotY: -Math.PI / 2, idx: 1 },
      { pos: [0, 2.65, 6.30], rotY: Math.PI, idx: 3 }
    ].forEach((p) => {
      const pg = new THREE.Group();
      pg.position.set(...p.pos);
      pg.rotation.y = p.rotY;
      pg.add(new THREE.Mesh(new THREE.BoxGeometry(1.08, 1.38, 0.06), frameMat));
      const innerRim = new THREE.Mesh(new THREE.BoxGeometry(0.98, 1.28, 0.07), brassDecorMat);
      pg.add(innerRim);
      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 1.22),
        new THREE.MeshStandardMaterial({
          map: createNoirPosterTexture(p.idx),
          roughness: 0.22,
          metalness: 0.10,
          envMapIntensity: 1.35
        })
      );
      art.position.z = 0.04;
      pg.add(art);
      this.scene.add(pg);
    });

    // Vintage Chalkboard Menu & House Rules near the bar!
    const chalkGroup = new THREE.Group();
    chalkGroup.position.set(-4.35, 2.55, -6.28);
    chalkGroup.add(new THREE.Mesh(new THREE.BoxGeometry(1.76, 1.32, 0.06), frameMat));
    const chalkFace = new THREE.Mesh(
      new THREE.PlaneGeometry(1.62, 1.18),
      new THREE.MeshStandardMaterial({ map: createChalkboardTexture(), roughness: 0.92 })
    );
    chalkFace.position.z = 0.036;
    chalkGroup.add(chalkFace);
    this.scene.add(chalkGroup);

    // Bristle Pub Dartboard + wooden cabinet + 3 Darts on Right Brick Wall!
    const dartGroup = new THREE.Group();
    dartGroup.position.set(6.30, 2.38, 2.65);
    dartGroup.rotation.y = -Math.PI / 2;
    const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.06, 1.06, 0.06), darkWalnutMat);
    cabinet.position.z = -0.02;
    dartGroup.add(cabinet);
    const board = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.42, 0.05, 28),
      new THREE.MeshStandardMaterial({ map: createDartboardTexture(), roughness: 0.9 })
    );
    board.rotation.x = Math.PI / 2;
    board.position.z = 0.03;
    dartGroup.add(board);
    const dartMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4, metalness: 0.6 });
    for (const [dx, dy] of [[0.03, 0.02], [-0.08, 0.12], [0.14, -0.05]]) {
      const dart = new THREE.Mesh(new THREE.ConeGeometry(0.015, 0.14, 6), dartMat);
      dart.rotation.x = -Math.PI / 2;
      dart.position.set(dx, dy, 0.11);
      dartGroup.add(dart);
    }
    this.scene.add(dartGroup);

    // Secondary Blue Neon Sign on left wall
    const openNeon = new THREE.Mesh(
      new THREE.PlaneGeometry(1.5, 0.46),
      new THREE.MeshBasicMaterial({ map: createSecondaryNeonTexture('SPEAKEASY • OPEN', '#38bdf8'), color: new THREE.Color(1.2, 1.3, 1.5) })
    );
    openNeon.position.set(-6.30, 3.92, -2.75);
    openNeon.rotation.y = Math.PI / 2;
    this.scene.add(openNeon);

    // 5. SPEAKEASY BACK BAR COUNTER + BRASS FOOTRAIL + BACKLIT SHELVES + 54 BOTTLES + BARTENDER!
    const barWood = new THREE.MeshStandardMaterial({ color: 0x361c10, roughness: 0.48, metalness: 0.1 });
    const barTopMat = new THREE.MeshStandardMaterial({ color: 0x221008, roughness: 0.24, metalness: 0.18 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(6.4, 1.08, 0.86), barWood);
    counter.position.set(0, 0.54, -5.05);
    this.legacyBarGroup.add(counter);

    const counterTop = new THREE.Mesh(new THREE.BoxGeometry(6.65, 0.07, 1.04), barTopMat);
    counterTop.position.set(0, 1.11, -5.02);
    this.legacyBarGroup.add(counterTop);

    // Molded front bar panels + gleaming brass footrail
    for (let bx = -2.4; bx <= 2.4; bx += 1.2) {
      const fPanel = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.72, 0.04), darkWalnutMat);
      fPanel.position.set(bx, 0.56, -4.60);
      this.legacyBarGroup.add(fPanel);
    }
    const footRail = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 6.2, 10), brassDecorMat);
    footRail.rotation.z = Math.PI / 2;
    footRail.position.set(0, 0.18, -4.45);
    this.legacyBarGroup.add(footRail);

    // Ornate Back-Bar Hutch + Framed Smudged Antique Mirror + Warm Backlit Bottle Strips
    const mirrorFrame = new THREE.Mesh(new THREE.BoxGeometry(5.5, 2.05, 0.10), darkWalnutMat);
    mirrorFrame.position.set(0, 2.38, -6.36);
    this.scene.add(mirrorFrame);

    const mirror = new THREE.Mesh(
      new THREE.PlaneGeometry(5.15, 1.78),
      new THREE.MeshStandardMaterial({ map: createMirrorTexture(), roughness: 0.20, metalness: 0.85 })
    );
    mirror.position.set(0, 2.38, -6.30);
    this.scene.add(mirror);

    // Main "DUBITO!" neon sign with dark iron backing box
    const neonBacking = new THREE.Mesh(new THREE.BoxGeometry(3.26, 0.90, 0.08), ironMat);
    neonBacking.position.set(0, 3.82, -6.34);
    this.scene.add(neonBacking);
    const neonSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.12, 0.78),
      new THREE.MeshBasicMaterial({ map: createNeonSignTexture(), color: new THREE.Color(1.45, 1.35, 1.3) })
    );
    neonSign.position.set(0, 3.82, -6.29);
    this.scene.add(neonSign);

    const warmStripMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 1.15, 0.42) });
    for (const sy of [1.62, 2.15, 2.68]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.06, 0.36), barWood);
      shelf.position.set(0, sy, -6.12);
      this.scene.add(shelf);
      const glowStrip = new THREE.Mesh(new THREE.BoxGeometry(5.0, 0.025, 0.025), warmStripMat);
      glowStrip.position.set(0, sy + 0.04, -6.28);
      this.scene.add(glowStrip);
    }

    // 54 Turned-Glass Liquor Bottles (LatheGeometry silhouette + vintage labels + gold/cork caps = 3 draw calls total!)
    const bottleProfile = [
      new THREE.Vector2(0.001, 0.0),
      new THREE.Vector2(0.044, 0.0),
      new THREE.Vector2(0.047, 0.014),
      new THREE.Vector2(0.046, 0.165),
      new THREE.Vector2(0.041, 0.205),
      new THREE.Vector2(0.021, 0.238),
      new THREE.Vector2(0.017, 0.296),
      new THREE.Vector2(0.020, 0.308),
      new THREE.Vector2(0.016, 0.312)
    ];
    const bottleGeo = new THREE.LatheGeometry(bottleProfile, 8);
    const bottleMat = new THREE.MeshStandardMaterial({
      roughness: 0.06,
      metalness: 0.22,
      envMapIntensity: 2.6
    });
    const bottleInst = new THREE.InstancedMesh(bottleGeo, bottleMat, 54);

    // Vintage parchment labels wrapped around bottle bellies (1 draw call!)
    const labelGeo = new THREE.CylinderGeometry(0.0472, 0.0472, 0.082, 8, 1, true);
    const labelMat = new THREE.MeshStandardMaterial({
      color: 0xd9c6a0,
      roughness: 0.78,
      metalness: 0.04
    });
    const labelInst = new THREE.InstancedMesh(labelGeo, labelMat, 54);

    // Foil/cork bottle caps (1 draw call!)
    const capGeo = new THREE.CylinderGeometry(0.0185, 0.0185, 0.036, 7);
    const capMat = new THREE.MeshStandardMaterial({
      color: 0xc2923c,
      roughness: 0.28,
      metalness: 0.85,
      envMapIntensity: 1.8
    });
    const capInst = new THREE.InstancedMesh(capGeo, capMat, 54);

    const dummy = new THREE.Object3D();
    // Authentic dark spirits glass palette (aged emerald, dark bourbon amber, cognac mahogany, burgundy wine, smoked olive)
    const palette = [0x0f3b1e, 0x6e3609, 0x3f0c0e, 0x85440b, 0x162b1c, 0x451b09, 0x5c2b0a];
    const labelPalette = [0xe4d4b2, 0xd8b884, 0xcab99b, 0xdfcaa0, 0xc9ae82];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < 54; i++) {
      const row = Math.floor(i / 18);
      const col = i % 18;
      const shelfY = [1.65, 2.18, 2.71][row];
      const sx = 0.86 + (col % 3) * 0.08;
      const sy = 0.84 + ((col + row * 2) % 4) * 0.09;
      const bx = -2.36 + col * 0.276 + ((row % 2) * 0.03 - 0.015);
      const bz = -6.10 + (col % 2) * 0.045;

      dummy.position.set(bx, shelfY, bz);
      dummy.scale.set(sx, sy, sx);
      dummy.rotation.set(0, ((col * 17 + row * 7) % 10) * 0.12, 0);
      dummy.updateMatrix();
      bottleInst.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(palette[(col + row * 3) % palette.length]);
      bottleInst.setColorAt(i, tmpColor);

      dummy.position.set(bx, shelfY + 0.098 * sy, bz);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      labelInst.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(labelPalette[(col + row) % labelPalette.length]);
      labelInst.setColorAt(i, tmpColor);

      dummy.position.set(bx, shelfY + 0.305 * sy, bz);
      dummy.scale.set(sx, sy, sx);
      dummy.updateMatrix();
      capInst.setMatrixAt(i, dummy.matrix);
    }
    bottleInst.instanceMatrix.needsUpdate = true;
    bottleInst.instanceColor.needsUpdate = true;
    bottleInst.matrixAutoUpdate = false;
    labelInst.instanceMatrix.needsUpdate = true;
    labelInst.instanceColor.needsUpdate = true;
    labelInst.matrixAutoUpdate = false;
    capInst.instanceMatrix.needsUpdate = true;
    capInst.matrixAutoUpdate = false;
    this.scene.add(bottleInst);
    this.scene.add(labelInst);
    this.scene.add(capInst);

    // Soft additive warm atmospheric glow sprites around focal wall sconces, neon & bistro table candles (0 extra GPU lights!)
    const glowTex = this.glowTexture;
    const glowSpots = [
      { pos: [-6.12, 3.44, -2.75], scale: 1.55, color: 0xffb357, opacity: 0.34 },
      { pos: [6.12, 3.44, -2.75], scale: 1.55, color: 0xffb357, opacity: 0.34 },
      { pos: [0, 3.82, -6.12], scale: 2.6, color: 0xef4444, opacity: 0.24 },
      { pos: [4.95, 1.42, -5.20], scale: 1.85, color: 0xf59e0b, opacity: 0.28 },
      // Warm candle halos floating over the 4 intimate corner bistro tables
      { pos: [-4.35, 1.04, -3.35], scale: 0.95, color: 0xffae42, opacity: 0.36 },
      { pos: [4.35, 1.04, -3.25], scale: 0.95, color: 0xffae42, opacity: 0.36 },
      { pos: [-4.35, 1.04, 3.55], scale: 0.95, color: 0xffae42, opacity: 0.36 },
      { pos: [4.35, 1.04, 3.55], scale: 0.95, color: 0xffae42, opacity: 0.36 }
    ];
    for (const gs of glowSpots) {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: gs.color,
          transparent: true,
          opacity: gs.opacity,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      sp.position.set(...gs.pos);
      sp.scale.set(gs.scale, gs.scale, 1);
      sp.matrixAutoUpdate = false;
      sp.updateMatrix();
      this.scene.add(sp);
    }

    // Hanging 1924 Edison Filament Bulbs along the back-bar canopy (merged via staticArch into 3 draw calls!)
    const edisonStaticGroup = new THREE.Group();
    const edisonCordMat = new THREE.MeshStandardMaterial({ color: 0x161210, roughness: 0.8 });
    const edisonBulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.55, 0.65) });
    for (let ei = 0; ei < 5; ei++) {
      const ex = -2.2 + ei * 1.1;
      const drop = 0.55 + (ei % 2) * 0.18;
      const eCord = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, drop, 6), edisonCordMat);
      eCord.position.set(ex, 3.62 - drop * 0.5, -4.92);
      edisonStaticGroup.add(eCord);
      const eSocket = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.06, 8), brassDecorMat);
      eSocket.position.set(ex, 3.62 - drop, -4.92);
      edisonStaticGroup.add(eSocket);
      const eBulb = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), edisonBulbMat);
      eBulb.scale.set(0.85, 1.35, 0.85);
      eBulb.position.set(ex, 3.62 - drop - 0.065, -4.92);
      edisonStaticGroup.add(eBulb);

      const eHalo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTex,
          color: 0xffb14d,
          transparent: true,
          opacity: 0.38,
          blending: THREE.AdditiveBlending,
          depthWrite: false
        })
      );
      eHalo.position.set(ex, 3.62 - drop - 0.065, -4.92);
      eHalo.scale.set(0.68, 0.68, 1);
      eHalo.matrixAutoUpdate = false;
      eHalo.updateMatrix();
      this.scene.add(eHalo);
    }
    this.addBatchedStaticGroup(edisonStaticGroup);

    // Overhead green billiard pendant lamp above the rear pool table + Heavy Reinforced Speakeasy Entrance Door with peephole!
    const poolLampGroup = new THREE.Group();
    poolLampGroup.position.set(2.25, 2.58, 4.45);
    const greenShadeMat = new THREE.MeshStandardMaterial({ color: 0x14532d, roughness: 0.3, metalness: 0.5, side: THREE.DoubleSide });
    const poolBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.45, 8), brassDecorMat);
    poolBar.rotation.z = Math.PI / 2;
    poolLampGroup.add(poolBar);
    for (const px of [-0.52, 0.52]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2.55, 6), ironMat);
      chain.position.set(px, 1.28, 0);
      poolLampGroup.add(chain);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.16, 14, 1, true), greenShadeMat);
      cone.position.set(px, -0.06, 0);
      poolLampGroup.add(cone);
      const pbulb = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.0) }));
      pbulb.position.set(px, -0.10, 0);
      poolLampGroup.add(pbulb);
    }
    this.legacyPoolLamp = poolLampGroup;
    this.scene.add(poolLampGroup);

    // Heavy Reinforced Speakeasy Door on the rear wall (swaps cleanly to Blender speakeasy_door.glb!)
    const doorGroup = new THREE.Group();
    doorGroup.position.set(-2.55, 0, 6.28);
    doorGroup.rotation.y = Math.PI;
    const doorFrame = new THREE.Mesh(new THREE.BoxGeometry(1.42, 2.52, 0.14), beamMat);
    doorFrame.position.y = 1.26;
    doorGroup.add(doorFrame);
    const doorSlab = new THREE.Mesh(new THREE.BoxGeometry(1.22, 2.38, 0.10), darkWalnutMat);
    doorSlab.position.set(0, 1.19, 0.03);
    doorGroup.add(doorSlab);
    for (const hy of [0.55, 1.85]) {
      const hinge = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.04), ironMat);
      hinge.position.set(-0.38, hy, 0.08);
      doorGroup.add(hinge);
    }
    const peep = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.05), brassDecorMat);
    peep.position.set(0, 1.72, 0.08);
    doorGroup.add(peep);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.042, 10, 8), brassDecorMat);
    knob.position.set(0.44, 1.05, 0.11);
    doorGroup.add(knob);
    this.legacyDoorGroup = doorGroup;
    this.scene.add(doorGroup);

    // 6. ENVIRONMENT PROPS MOUNT (Blender side_table, bar_stool, oak_barrel, wurlitzer_jukebox, wall_sconce, beer_tap_tower, cash_register — zero background dummy NPCs!)
    this.populateEnvironmentProps();

    // 7. SLOWLY SPINNING CEILING FAN
    this.ceilingFan = new THREE.Group();
    this.ceilingFan.position.set(0, 4.88, -3.5);
    this.ceilingFan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.18, 12), brassDecorMat));
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.025, 0.18), barWood);
      const ang = (i * Math.PI) / 2;
      blade.position.set(Math.cos(ang) * 0.62, -0.02, Math.sin(ang) * 0.62);
      blade.rotation.y = -ang;
      blade.rotation.x = 0.12;
      this.ceilingFan.add(blade);
    }
    this.scene.add(this.ceilingFan);

    // 8. BESPOKE CLANDESTINE SPEAKEASY POKER TABLE (Dubito! PBR Felt + Blender table_rail.glb)
    const feltTop = new THREE.Mesh(
      new THREE.CylinderGeometry(1.14, 1.14, 0.036, 56),
      new THREE.MeshStandardMaterial({
        map: feltMaps.map,
        normalMap: feltMaps.normalMap,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughness: 0.92,
        metalness: 0.02
      })
    );
    feltTop.position.y = 0.742;
    feltTop.rotation.y = Math.PI / 2;
    feltTop.receiveShadow = true;
    this.feltTop = feltTop;
    this.scene.add(feltTop);
    this.addContactShadow(this.scene, 0, 0.010, 0, 1.32);
    this.tableContactShadow = this.scene.children[this.scene.children.length - 1];

    // Soft center pile felt contact shadow (grounds played & revealed cards cleanly onto the green baize!)
    this.pileShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.56, 0.56),
      new THREE.MeshBasicMaterial({
        map: this.contactShadowTex,
        transparent: true,
        opacity: 0.48,
        depthWrite: false
      })
    );
    this.pileShadow.rotation.x = -Math.PI / 2;
    this.pileShadow.position.set(0, 0.763, 0);
    this.pileShadow.visible = false;
    this.scene.add(this.pileShadow);

    // Gilded Active-Turn Felt Halo Ring (1 draw call, glides softly toward whichever player holds the turn!)
    const haloGeo = new THREE.RingGeometry(0.11, 0.165, 32);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xf5b942,
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    this.activeTurnHalo = new THREE.Mesh(haloGeo, haloMat);
    this.activeTurnHalo.rotation.x = -Math.PI / 2;
    this.activeTurnHalo.position.set(0, 0.764, 0.78);
    this.activeTurnHalo.visible = false;
    this.scene.add(this.activeTurnHalo);

    this.populateTableProps();

    // 9. SOFT VOLUMETRIC BILLBOARD SMOKE CLOUDS (7 soft clouds = crisp atmosphere with 60% less alpha overdraw!)
    const smokeTex = createSmokeCloudTexture();
    for (let i = 0; i < 7; i++) {
      const sMat = new THREE.SpriteMaterial({
        map: smokeTex,
        transparent: true,
        opacity: 0.045 + Math.random() * 0.04,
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

    // 10. FLOATING GOLDEN DUST MOTES DRIFTING INSIDE THE OVERHEAD LAMP CONE (~0.04ms GPU!)
    const moteCount = 72;
    const motePos = new Float32Array(moteCount * 3);
    for (let i = 0; i < moteCount; i++) {
      const r = Math.sqrt(Math.random()) * 2.1;
      const a = Math.random() * Math.PI * 2;
      motePos[i * 3] = Math.cos(a) * r;
      motePos[i * 3 + 1] = 0.85 + Math.random() * 2.4;
      motePos[i * 3 + 2] = Math.sin(a) * r;
    }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
    const moteMat = new THREE.PointsMaterial({
      color: 0xffd58a,
      map: glowTex,
      size: 0.062,
      transparent: true,
      opacity: 0.52,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    this.dustPoints = new THREE.Points(moteGeo, moteMat);
    this.scene.add(this.dustPoints);
  }

  recenterCamera(immediate = false) {
    this.dragYawOffset = 0;
    this.dragPitchOffset = 0;
    this.parallaxYaw = 0;
    this.parallaxPitch = -0.22;
    this.isRightDragging = false;
    this.isLeftLookDragging = false;
    this.leftDownPos = null;
    if (immediate && this.mode === 'SEATED') {
      const seat = this.getSeatPos(this.mySeatIndex);
      this.camera.position.set(seat.x, 1.52, seat.z);
      this.tmpEuler.set(-0.22, this.camBaseYaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(this.tmpEuler);
    }
  }

  bindInputEvents() {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    const stopDragging = () => {
      if (this.isRightDragging || this.isLeftLookDragging) {
        this.dragReleasedAt = performance.now();
      }
      this.isRightDragging = false;
      this.isLeftLookDragging = false;
      this.leftDownPos = null;
    };

    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.mode !== 'SEATED') return;
      if (e.button === 2 || e.pointerType === 'touch') {
        this.isRightDragging = true;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        return;
      }
      if (e.button === 0) {
        // Track left-down on canvas so dragging empty space also pans smoothly (great for Mac trackpads!),
        // while a clean tap/click selects a 3D card as usual.
        this.leftDownPos = { x: e.clientX, y: e.clientY };
        this.lastMouse = { x: e.clientX, y: e.clientY };
        this.isLeftLookDragging = false;
      }
    });

    window.addEventListener('pointerup', (e) => {
      if (e.button === 0 && this.leftDownPos && !this.isLeftLookDragging && this.mode === 'SEATED' && this.canSelectCards) {
        this.handleCardClick(e);
      }
      stopDragging();
    });

    window.addEventListener('pointercancel', stopDragging);
    window.addEventListener('blur', stopDragging);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) stopDragging();
    });

    window.addEventListener('pointermove', (e) => {
      this.pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      this.pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
      this.pointerMoved = true;

      if (this.mode !== 'SEATED') return;

      // Bulletproof stuck-drag guard: if no mouse buttons are physically held, stop dragging immediately!
      if (e.pointerType === 'mouse' && e.buttons === 0 && (this.isRightDragging || this.isLeftLookDragging || this.leftDownPos)) {
        stopDragging();
      }

      // Activate smooth left-drag lookaround on Mac trackpad/mouse only after 7px movement away from cards
      if (this.leftDownPos && !this.isLeftLookDragging && (e.buttons & 1)) {
        const dist = Math.hypot(e.clientX - this.leftDownPos.x, e.clientY - this.leftDownPos.y);
        if (dist > 7 && !this.hoveredCardId) {
          this.isLeftLookDragging = true;
        }
      }

      if (this.isRightDragging || this.isLeftLookDragging) {
        const dx = e.clientX - this.lastMouse.x;
        const dy = e.clientY - this.lastMouse.y;
        this.lastMouse = { x: e.clientX, y: e.clientY };
        const sens = this.lookSensitivity;
        this.dragYawOffset = THREE.MathUtils.clamp(this.dragYawOffset - dx * 0.0048 * sens, -1.35, 1.35);
        this.dragPitchOffset = THREE.MathUtils.clamp(this.dragPitchOffset - dy * 0.0034 * sens, -0.26, 0.30);
        return;
      }

      // Only apply subtle natural head-parallax when pointer is over the 3D scene (never tilt into floor while clicking HUD!)
      if (e.target === this.canvas) {
        this.parallaxYaw = -this.pointerNDC.x * 0.18 * this.lookSensitivity;
        this.parallaxPitch = this.pointerNDC.y * 0.08 * this.lookSensitivity - 0.22;
      } else {
        this.parallaxYaw *= 0.85;
        this.parallaxPitch = THREE.MathUtils.lerp(this.parallaxPitch, -0.22, 0.2);
      }
    });

    this.canvas.addEventListener('dblclick', () => {
      this.recenterCamera(false);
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
    item.selectPop = 1.0;
    this.callbacks.onSelectionChange?.([...this.selectedCardIds]);
  }

  setSelectedCardIds(ids) {
    this.selectedCardIds = new Set(ids);
  }

  setExternalHoverCardId(cardId) {
    this.externalHoveredCardId = cardId || null;
  }

  setTensionMode(active) {
    this.targetTension = active ? 1 : 0;
  }

  handleCardClick(e) {
    this.pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
    this.pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNDC, this.camera);

    const meshes = this.handMeshes.map((h) => h.mesh.userData.pickTarget || h.mesh);
    const hits = this.raycaster.intersectObjects(meshes, false);
    if (hits.length === 0) return;

    const hitMesh = hits[0].object;
    const item = this.handMeshes.find((h) => h.mesh === hitMesh || h.mesh.userData.pickTarget === hitMesh);
    if (!item) return;
    this.toggleCardSelectionById(item.card.id);
  }

  getSeatPos(seatIndex) {
    return this.seatPositions[seatIndex] || this.seatPositions[0] || SEAT_POSITIONS[0];
  }

  setTableSeatCount(seatCount = 4) {
    const count = Math.max(2, Math.min(12, Number(seatCount) || 4));
    if (count === this.tableSeatCount) return;
    this.tableSeatCount = count;
    this.tableMetrics = getTableMetrics(count);
    this.seatPositions = getSeatPositions(count);

    const sc = this.tableMetrics.tableScale;
    if (this.feltTop) this.feltTop.scale.set(sc, 1, sc);
    this.mountTable();
    if (this.tableReady) this.populateTableProps();
    if (this.tableContactShadow) this.tableContactShadow.scale.set(sc, sc, 1);
    if (this.lampLight) {
      this.lampLight.angle = count > 4 ? 0.96 : 0.78;
    }
    this.handSignature = '';
  }

  setMode(mode, mySeatIndex = 0, myCharacterId = 'scubby', gameMode = 'DECK', tableSeatCount = 4, myVariantIndex = 0) {
    this.setTableSeatCount(tableSeatCount);
    const modeChanged = this.mode !== mode || this.mySeatIndex !== mySeatIndex;
    this.mode = mode;
    this.gameMode = gameMode;
    if (gameMode !== 'CUP') this.cupHolder = null;
    this.mySeatIndex = mySeatIndex;
    const seat = this.getSeatPos(mySeatIndex);
    this.camBaseYaw = Math.atan2(seat.x, seat.z);
    this.feltTop.rotation.y = this.camBaseYaw + Math.PI / 2;

    if (
      (myCharacterId && myCharacterId !== this.myCharacterId) ||
      myVariantIndex !== this.myVariantIndex
    ) {
      this.myCharacterId = myCharacterId || this.myCharacterId;
      this.myVariantIndex = Number(myVariantIndex) || 0;
    }

    if (mode === 'LOBBY' || mode === 'SPECTATE') {
      this.focusOverride = null;
      this.targetFov = this.baseFov;
      this.selfFall = null;
      this.clearHand();
      if (mode === 'LOBBY') this.clearPile();
    } else {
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

  syncPlayers(players, yourId, tableSeatCount = null, currentTurnId = null) {
    const slotCount = tableSeatCount || (players.length > 4 ? players.length : 4);
    this.setTableSeatCount(slotCount);
    const activeIds = new Set(players.map((p) => p.id));

    for (const [id, entry] of this.avatars.entries()) {
      if (!activeIds.has(id)) {
        entry.avatar.dispose();
        this.avatars.delete(id);
      }
    }

    const allowCharShadows = players.length <= 6;
    const avScale = this.tableMetrics.avatarScale;

    for (const p of players) {
      const seat = this.getSeatPos(p.seatIndex);
      const variantIdx = Number(p.variantIndex) || 0;
      let entry = this.avatars.get(p.id);

      if (!entry || entry.avatar.characterId !== p.characterId || entry.avatar.variantIndex !== variantIdx) {
        entry?.avatar.dispose();
        const avatar = new CharacterAvatar(p.characterId, p.name, variantIdx);
        avatar.root.position.set(seat.x, 0, seat.z);
        avatar.root.rotation.y = seat.yaw;
        avatar.setVialCount(this.vialCount);
        avatar.onImpact = (force) => this.life.kick(force);
        this.scene.add(avatar.root);
        entry = { avatar, seatIndex: p.seatIndex, player: p };
        this.avatars.set(p.id, entry);
        // chi entra in sala saluta il tavolo
        if (this.mode === 'LOBBY') avatar.act('hello');
      }

      entry.player = p;
      entry.seatIndex = p.seatIndex;
      entry.avatar.root.position.set(seat.x, 0, seat.z);
      entry.avatar.root.rotation.y = seat.yaw;
      const self = this.mode === 'SEATED' && p.id === yourId;
      // le tue mani convivono con le carte che tieni, disegnate a grandezza naturale
      const scale = self ? 1 : avScale;
      entry.avatar.root.scale.setScalar(scale);
      entry.avatar.setTableHeight(FELT_Y / scale);
      entry.avatar.setShadowCasting(allowCharShadows && !self);
      if (entry.avatar.self !== self) entry.avatar.setSelf(self);
      if (self && p.alive) {
        this.selfFall = null;
        entry.avatar.root.visible = true;
      }
      entry.avatar.setAlive(p.alive);
      entry.avatar.setActiveTurn(Boolean(currentTurnId && p.id === currentTurnId));
      entry.avatar.setGameMode(this.gameMode, p.poisonDrunk || 0);
      entry.avatar.setChambers(Math.min(p.chambersFired || 0, this.chamberCount), this.chamberCount);
      entry.avatar.setCardCount(this.mode !== 'LOBBY' && this.gameMode === 'DECK' ? p.cardCount : 0);
    }

    this.applyExtras();

    // Smoothly glide the gilded active-turn felt halo toward whichever OPPONENT currently holds the turn!
    const turnPlayer = currentTurnId && currentTurnId !== yourId ? players.find((pl) => pl.id === currentTurnId) : null;
    if (turnPlayer && this.mode !== 'LOBBY') {
      const ts = this.getSeatPos(turnPlayer.seatIndex);
      const rad = Math.hypot(ts.x, ts.z) || 1;
      const haloDist = Math.min(0.84 * (this.tableMetrics?.tableScale || 1.0), rad * 0.56);
      this.activeTurnTargetPos.set((ts.x / rad) * haloDist, 0.764, (ts.z / rad) * haloDist);
      this.activeTurnVisible = true;
    } else {
      this.activeTurnVisible = false;
    }
  }

  get myAvatar() {
    for (const { avatar } of this.avatars.values()) if (avatar.self) return avatar;
    return null;
  }

  syncMyDice(diceList, targetFace = null) {
    this.myAvatar?.showDice(diceList || [], targetFace);
  }

  setPeekingDice(flag) {
    this.peekingDice = Boolean(flag);
    this.myAvatar?.setPeek(this.peekingDice);
  }

  clearRevealedDice() {
    for (const { avatar } of this.avatars.values()) if (!avatar.self) avatar.setRevealedDice([], null);
    this.setPeekingDice(false);
  }

  animateDiceReveal(allDice, targetFace, yourId) {
    this.setPeekingDice(true);
    for (const [pid, diceList] of Object.entries(allDice || {})) {
      if (pid === yourId) {
        this.syncMyDice(diceList, targetFace);
      } else {
        const entry = this.avatars.get(pid);
        if (entry) entry.avatar.setRevealedDice(diceList, targetFace);
      }
    }
    const mySeat = this.getSeatPos(this.mySeatIndex);
    this.dragYawOffset = 0;
    this.dragPitchOffset = 0;
    this.targetFov = 50;
    this.focusOverride = {
      targetPos: new THREE.Vector3(mySeat.x * 0.80, 1.64, mySeat.z * 0.80),
      lookAt: new THREE.Vector3(0, 0.80, 0),
      until: performance.now() + 3400
    };
  }

  /**
   * Un bicchiere per tutto il tavolo: scivola sul panno fino a chi deve decidere.
   * dice: i dadi che si possono vedere; lifted null lascia il bicchiere com'è (si sta scoprendo).
   */
  syncCup(holderId, dice, lifted) {
    if (holderId !== this.cupHolder) {
      const from = this.avatars.get(this.cupHolder)?.avatar;
      const to = this.avatars.get(holderId)?.avatar;
      this.cupHolder = holderId;
      const start = from?.cup.getWorldPosition(new THREE.Vector3());
      this.dropCupFlight();
      for (const [id, { avatar }] of this.avatars) if (id !== holderId) avatar.setCup(false);
      if (from && to && !this.fastMode) {
        const mesh = createDiceCupMesh();
        mesh.scale.setScalar(from.root.scale.x);
        mesh.position.copy(start);
        this.scene.add(mesh);
        const end = to.root.localToWorld(new THREE.Vector3(0, to.tableY, to.cupZ));
        this.cupFlight = { mesh, from: start, to: end, t: 0, scale: [from.root.scale.x, to.root.scale.x], avatar: to };
      } else to?.setCup(true);
    }
    this.cupView = { dice: dice || [], lifted };
    this.showCup();
  }

  dropCupFlight() {
    if (!this.cupFlight) return;
    removeMeshTree(this.cupFlight.mesh);
    this.cupFlight = null;
  }

  showCup() {
    const avatar = !this.cupFlight && this.avatars.get(this.cupHolder)?.avatar;
    if (!avatar) return;
    avatar.setCup(true);
    avatar.showDice(this.cupView.dice);
    if (this.cupView.lifted !== null) avatar.cupWanted = this.cupView.lifted;
  }

  updateCupFlight(dt) {
    const f = this.cupFlight;
    if (!f) return;
    f.t = Math.min(1, f.t + dt / 0.55);
    const k = f.t * f.t * (3 - 2 * f.t);
    f.mesh.position.lerpVectors(f.from, f.to, k);
    f.mesh.position.y += Math.sin(k * Math.PI) * 0.02;
    f.mesh.scale.setScalar(THREE.MathUtils.lerp(...f.scale, k));
    f.mesh.rotation.z = Math.sin(k * Math.PI) * 0.1;
    if (f.t < 1) return;
    this.dropCupFlight();
    this.showCup();
  }

  shakeCup(playerId) {
    const avatar = this.avatars.get(playerId)?.avatar;
    if (!avatar) return;
    avatar.cupWanted = avatar.cupLifted = false;
    if (!this.fastMode) avatar.act('shake');
  }

  /** Chi ha dubitato alza il bicchiere che ha davanti. */
  animateCupReveal(holderId, dice) {
    this.dropCupFlight();
    this.cupHolder = holderId;
    this.cupView = { dice, lifted: null };
    this.showCup();
    const entry = this.avatars.get(holderId);
    if (!entry) return;
    const { avatar } = entry;
    const lift = () => {
      avatar.cupWanted = avatar.cupLifted = true;
      if (!this.fastMode) avatar.motion.play('unveil', { cover: false });
    };
    if (this.fastMode) { lift(); return; }
    this.life.after(0.85, lift);
    const at = avatar.root.localToWorld(new THREE.Vector3(0, avatar.tableY, avatar.cupZ));
    const mySeat = this.getSeatPos(this.mySeatIndex);
    this.dragYawOffset = this.dragPitchOffset = 0;
    if (avatar.self) return;
    this.targetFov = 42;
    this.focusOverride = { targetPos: new THREE.Vector3(mySeat.x * 0.7, 1.7, mySeat.z * 0.7), lookAt: at, until: performance.now() + 3000 };
  }

  animatePoison(targetId, seatIndex, fatal, onDrink) {
    if (this.fastMode) {
      onDrink?.(fatal);
      return;
    }
    const entry = this.avatars.get(targetId);
    const seat = this.getSeatPos(seatIndex);
    this.targetFov = 48;

    const mine = this.mode === 'SEATED' && seatIndex === this.mySeatIndex;
    if (entry) {
      entry.avatar.triggerPoison(fatal, (didDie) => {
        this.chromaticBurst = didDie ? 1.4 : mine ? 0.7 : 0;
        if (didDie) this.cameraShake = mine ? 0.35 : 0.25;
        if (didDie && mine) this.selfFall = { t: 0, kind: 'poison' };
        onDrink?.(didDie);
      });
      this.attend(targetId, entry.avatar.getHeadWorldPosition(new THREE.Vector3()), 2.6);
    } else {
      this.life.after(1.2, () => onDrink?.(fatal));
    }
    if (mine) {
      this.focusOverride = null;
      return;
    }

    const mySeat = this.getSeatPos(this.mySeatIndex);
    this.dragYawOffset = 0;
    this.dragPitchOffset = 0;
    // Stay grounded at your seat with a smooth lean-in & gaze pan onto the opponent (never teleports across the table!)
    this.focusOverride = {
      targetPos: new THREE.Vector3(mySeat.x * 0.78, 1.54, mySeat.z * 0.78),
      lookAt: new THREE.Vector3(seat.x * 0.92, 1.24, seat.z * 0.92),
      until: performance.now() + (fatal ? 3700 : 3000)
    };
  }

  triggerPlayerEmote(playerId, emote) {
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

  triggerPlayerAccuse(playerId, accusedId = null) {
    this.chromaticBurst = 0.7;
    const target = this.avatars.get(accusedId)?.avatar.getHeadWorldPosition(new THREE.Vector3());
    this.avatars.get(playerId)?.avatar.triggerAccuse(target);
    const from = this.avatars.get(playerId)?.avatar.getHeadWorldPosition(new THREE.Vector3());
    if (from) this.attend(playerId, from, 0.9);
    this.attend(null, CENTER, 1.8, 1.1);
  }

  /** Tutti gli altri guardano un punto, ognuno col suo tempo di reazione. */
  attend(exceptId, point, seconds, delay = 0) {
    for (const [id, { avatar }] of this.avatars) {
      if (id !== exceptId) avatar.lookAt(point, seconds, delay + Math.random() * 0.35);
    }
  }

  /** Una reazione di chi è seduto: caught, gloat, cheers, hello… */
  react(playerId, name, delay = 0) {
    if (this.fastMode) return;
    this.life.after(delay, () => this.avatars.get(playerId)?.avatar.react(name));
  }

  /** Barman, pianista, cliente e palco reagiscono a 'shot', 'liar' o 'win'. */
  reactRoom(event) {
    if (!this.fastMode) this.life.react(event);
  }

  /** Inizio giro: il mazzo distribuisce le carte, oppure tutti scuotono i dadi. */
  startRound() {
    // un attimo dopo: lo stato con i nuovi posti deve essere già arrivato
    if (!this.fastMode) this.life.after(0.06, () => this.dealRound());
  }

  dealRound() {
    if (this.mode === 'LOBBY') return;
    let order = 0;
    for (const { avatar, seatIndex } of this.avatars.values()) {
      if (!avatar.alive) continue;
      if (this.gameMode !== 'DECK') {
        if (avatar.hasCup) avatar.act('shake');
        continue;
      }
      if (avatar.self) continue;
      const seat = this.getSeatPos(seatIndex);
      const r = Math.hypot(seat.x, seat.z);
      const reach = 1 - (0.64 * avatar.root.scale.x) / r;
      const wait = this.life.deal(new THREE.Vector3(seat.x * reach, FELT_Y, seat.z * reach), seat.yaw, order++);
      avatar.triggerDeal(wait);
    }
  }

  clearHand() {
    for (const item of this.handMeshes) removeMeshTree(item.mesh);
    this.handMeshes = [];
    this.handSignature = '';
    if (this.myAvatar) this.myAvatar.selfCards = 0;
    this.prevHandIds.clear();
    this.selectedCardIds.clear();
    this.externalHoveredCardId = null;
  }

  syncHand(cards, mySeatIndex) {
    const list = cards || [];
    const sig = `${mySeatIndex}:${list.map((c) => c.id).join(',')}`;
    if (sig === this.handSignature) return;
    this.handSignature = sig;

    const prevPosMap = new Map();
    const prevRotMap = new Map();
    for (const item of this.handMeshes) {
      prevPosMap.set(item.card.id, item.mesh.position.clone());
      prevRotMap.set(item.card.id, item.mesh.rotation.clone());
      removeMeshTree(item.mesh);
    }
    const prevCount = this.handMeshes.length;
    const isFreshDeal =
      list.length > 0 &&
      (prevCount === 0 || list.length > prevCount || list.every((c) => !this.prevHandIds.has(c.id)));

    const validIds = new Set(list.map((c) => c.id));
    this.prevHandIds = validIds;
    for (const id of [...this.selectedCardIds]) {
      if (!validIds.has(id)) this.selectedCardIds.delete(id);
    }
    this.handMeshes = [];

    const seat = this.getSeatPos(mySeatIndex);
    this.handGroup.position.set(seat.x, 0, seat.z);
    this.handGroup.rotation.y = seat.yaw;

    if (this.myAvatar) this.myAvatar.selfCards = this.mode === 'SEATED' ? list.length : 0;
    if (list.length === 0) return;

    const count = list.length;
    // Golden ergonomic card fan: 100% ABOVE the slim bottom brass dock AND 100% BELOW the center played pile!
    const fit = Math.min(1, (window.innerWidth / window.innerHeight) * 1.05);
    const spread = Math.min(0.144, 0.68 / Math.max(count, 1)) * fit;
    const seatRadius = Math.hypot(seat.x, seat.z);

    list.forEach((card, i) => {
      const offsetIndex = i - (count - 1) / 2;
      const mesh = createCardMesh(card.type);

      const x = -offsetIndex * spread;
      const arcDrop = offsetIndex * offsetIndex * 0.0075;
      // Exact golden height for both 4:3 and 16:10 widescreen: 100% ABOVE #hud-hand-tray while leaving center pile clear!
      const y = 1.142 - arcDrop;
      // Subtle stepped depth so overlapping fanned cards layer cleanly left-to-right with zero z-fighting
      const z = 0.735 - Math.abs(offsetIndex) * 0.011 - i * 0.0042;

      const basePos = new THREE.Vector3(x, y, z);
      const baseRot = new THREE.Euler(-0.23, Math.PI + offsetIndex * 0.074, offsetIndex * 0.068);

      let dealFromPos = null;
      let dealFromRot = null;
      if (isFreshDeal) {
        dealFromPos = new THREE.Vector3((i - (count - 1) / 2) * 0.025, 0.80 + i * 0.005, seatRadius);
        dealFromRot = new THREE.Euler(Math.PI * 0.48, Math.PI + (i - (count - 1) / 2) * 0.24, 0);
        mesh.position.copy(dealFromPos);
        mesh.rotation.copy(dealFromRot);
      } else if (prevPosMap.has(card.id)) {
        mesh.position.copy(prevPosMap.get(card.id));
        mesh.rotation.copy(prevRotMap.get(card.id));
      } else {
        mesh.position.copy(basePos);
        mesh.rotation.copy(baseRot);
      }

      this.handGroup.add(mesh);

      this.handMeshes.push({
        mesh,
        card,
        index: i,
        basePos,
        baseRot,
        dealFromPos,
        dealFromRot,
        dealDelay: isFreshDeal ? i * 0.075 : 0,
        dealDuration: 0.44,
        dealElapsed: 0,
        dealDone: !isFreshDeal
      });
    });
  }

  clearPile() {
    while (this.pileGroup.children.length) removeMeshTree(this.pileGroup.children[0]);
    this.flyingCards = [];
    this.revealCards = [];
    this.pileEpoch = (this.pileEpoch || 0) + 1;
  }

  animateCardsPlayed(playerId, seatIndex, count) {
    const avatar = this.avatars.get(playerId)?.avatar;
    const epoch = this.pileEpoch;
    // le carte partono quando la mano le lascia; se nel frattempo il mucchio è stato scoperto non servono più
    const release = () => {
      if (epoch === this.pileEpoch) this.throwCards(seatIndex, count, avatar?.packetPosition());
    };
    if (this.fastMode || !avatar?.triggerCardThrow(count, release)) this.throwCards(seatIndex, count);
    this.attend(playerId, CENTER, 0.9, 0.35);
    if (avatar) this.attend(playerId, avatar.getHeadWorldPosition(new THREE.Vector3()), 1.1, 1.1);
  }

  throwCards(seatIndex, count, from = null) {
    this.cameraShake = Math.max(this.cameraShake, 0.022);
    const seat = this.getSeatPos(seatIndex);
    const baseAngle = Math.atan2(-seat.x, -seat.z);

    for (let i = 0; i < count; i++) {
      const mesh = createCardMesh('ACE');
      const fanSpread = (i - (count - 1) / 2) * 0.065;
      const start = new THREE.Vector3(
        (from?.x ?? seat.x * 0.6) + Math.cos(baseAngle) * fanSpread * 0.4,
        (from?.y ?? 0.95) + i * 0.003,
        (from?.z ?? seat.z * 0.6) - Math.sin(baseAngle) * fanSpread * 0.4
      );
      const startYaw = baseAngle + (Math.random() - 0.5) * 0.4;
      const spinDir = Math.random() > 0.5 ? 1 : -1;
      const endYaw = startYaw + spinDir * (Math.PI * 1.45 + Math.random() * 1.25);

      mesh.position.copy(start);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(Math.PI / 2 - 0.44, startYaw, 0);
      this.pileGroup.add(mesh);

      const pileIdx = this.pileGroup.children.length;
      const end = new THREE.Vector3(
        (Math.random() - 0.5) * 0.22 + fanSpread * 0.45,
        0.77 + pileIdx * 0.0052,
        (Math.random() - 0.5) * 0.22
      );

      this.flyingCards.push({
        mesh,
        start,
        end,
        startYaw,
        endYaw,
        bankSign: spinDir,
        arcHeight: 0.12 + Math.random() * 0.05,
        delay: i * 0.05,
        elapsed: 0,
        duration: 0.42
      });
    }
  }

  animateRevealCards(cards, onCardFlip) {
    this.clearPile();
    const count = cards.length;
    const spacing = Math.min(0.245, 0.76 / Math.max(count, 1));
    const seat = this.getSeatPos(this.mySeatIndex);
    const angleToSeat = Math.atan2(seat.x, seat.z);

    cards.forEach((card, i) => {
      const mesh = createCardMesh(card.type);
      const offset = i - (count - 1) / 2;
      const x = offset * spacing;
      const arcZ = -Math.abs(offset) * 0.032;
      const targetPos = new THREE.Vector3(x, 0, arcZ).applyAxisAngle(new THREE.Vector3(0, 1, 0), angleToSeat);
      targetPos.y = 0.79;

      const startPos = new THREE.Vector3(
        (Math.random() - 0.5) * 0.04,
        0.785 + i * 0.006,
        (Math.random() - 0.5) * 0.04
      );
      const startYaw = angleToSeat + (Math.random() - 0.5) * 0.75;
      const targetYaw = angleToSeat - offset * 0.08;

      mesh.position.copy(startPos);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.set(Math.PI / 2, startYaw, 0);
      this.pileGroup.add(mesh);

      this.revealCards.push({
        mesh,
        startPos,
        targetPos,
        startYaw,
        targetYaw,
        fanDuration: 0.36,
        delay: 0.48 + i * 0.44,
        elapsed: 0,
        flipped: false,
        onCardFlip
      });
    });

    this.dragYawOffset = 0;
    this.dragPitchOffset = 0;
    this.targetFov = 51;
    // Gentle lean-in over the rim of the table (never clips through your hand!) looking smoothly onto the fanned reveal cards
    this.focusOverride = {
      targetPos: new THREE.Vector3(seat.x * 0.82, 1.62, seat.z * 0.82),
      lookAt: new THREE.Vector3(0, 0.79, 0),
      until: performance.now() + 2700 + count * 450
    };
  }

  animateRoulette(targetId, seatIndex, fired, onTriggerPull) {
    if (this.fastMode) {
      onTriggerPull?.(fired);
      return;
    }
    const entry = this.avatars.get(targetId);
    const seat = this.getSeatPos(seatIndex);
    this.targetFov = 48;

    const mine = this.mode === 'SEATED' && seatIndex === this.mySeatIndex;
    const outcome = (didFire) => {
      if (didFire) {
        this.cameraShake = mine ? 0.55 : 0.45;
        this.chromaticBurst = mine ? 1.6 : 1.4;
        this.life.gunshot();
        this.reactRoom('shot');
        const head = entry?.avatar.getHeadWorldPosition(new THREE.Vector3());
        if (head) {
          this.muzzleLight.position.copy(head).setY(head.y + 0.1);
          this.muzzleLight.intensity = 26;
          for (const [id, { avatar }] of this.avatars) {
            if (id === targetId || avatar.self) continue;
            const side = avatar.root.worldToLocal(head.clone()).x;
            avatar.react('flinch', { away: side > 0 ? -0.5 : 0.5 });
            avatar.lookAt(head, 2.2, 0.8);
          }
        }
        if (mine) this.selfFall = { t: 0, kind: 'shot' };
      }
      onTriggerPull?.(didFire);
    };
    if (entry) {
      entry.avatar.triggerRoulette(fired, outcome);
      this.attend(targetId, entry.avatar.getHeadWorldPosition(new THREE.Vector3()), 2.6);
    } else {
      this.life.after(1.95, () => outcome(fired));
    }
    if (mine) {
      this.focusOverride = null;
      return;
    }

    const mySeat = this.getSeatPos(this.mySeatIndex);
    this.dragYawOffset = 0;
    this.dragPitchOffset = 0;
    this.targetFov = 46;
    // Stay seated on your side of the table with a smooth lean-in & gentle zoom onto the opponent's head + revolver!
    const lookPos = new THREE.Vector3(seat.x * 0.92, 1.24, seat.z * 0.92);
    const camPos = new THREE.Vector3(mySeat.x * 0.76, 1.54, mySeat.z * 0.76);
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
    if (!this.pointerMoved) return;
    this.pointerMoved = false;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const hits = this.raycaster.intersectObjects(this.handMeshes.map((h) => h.mesh.userData.pickTarget || h.mesh), false);
    if (hits.length > 0) {
      const item = this.handMeshes.find((h) => h.mesh === hits[0].object || h.mesh.userData.pickTarget === hits[0].object);
      this.hoveredCardId = item?.card.id || null;
      this.canvas.style.cursor = 'pointer';
    } else {
      this.hoveredCardId = null;
      this.canvas.style.cursor = this.isRightDragging ? 'grabbing' : 'default';
    }
  }

  /* ---------- Il momento decisivo, rifatto al rallentatore ---------- */

  startReplay({ players, gameMode, seats, challengerId, accusedId, payload }) {
    this.setFastMode(false);
    this.cameraShake = 0;
    this.selfFall = null;
    this.setMode('SPECTATE', 0, null, gameMode, seats);
    this.clearPile();
    this.clearRevealedDice();
    this.syncPlayers(players.map((p) => ({ ...p, cardCount: Math.max(1, p.cardCount) })), null, seats);
    for (const { avatar } of this.avatars.values()) avatar.root.visible = true;
    if (gameMode === 'CUP') { this.cupHolder = null; this.syncCup(challengerId, null, false); }
    this.setTensionMode(true);
    this.faceShot(accusedId, 0.95, 0.4);
    if (payload.cards) this.life.after(0.15, () => this.animateCardsPlayed(accusedId, this.avatars.get(accusedId)?.seatIndex ?? 0, payload.cards.length));
    this.life.after(0.85, () => this.faceShot(challengerId, 1.05, -0.45));
  }

  replayReveal({ payload, gameMode, challengerId }, onFlip) {
    this.timeScale = 0.8;
    if (gameMode === 'DICE') {
      this.animateDiceReveal(payload.allDice, payload.face, null);
      this.shot = { pos: new THREE.Vector3(0.5, 2.5, 1.5 * (this.tableMetrics?.tableScale || 1)), look: new THREE.Vector3(0, 0.78, 0), push: 0.05, fov: 46, cut: true };
      return;
    }
    if (gameMode === 'CUP') {
      this.timeScale = 1;
      this.animateCupReveal(challengerId, payload.dice);
      const { avatar } = this.avatars.get(challengerId) || {};
      const at = avatar.root.localToWorld(new THREE.Vector3(0, avatar.tableY, avatar.cupZ));
      this.shot = { pos: at.clone().multiplyScalar(0.25).setY(1.45), look: at, push: 0.12, fov: 38, cut: true };
      return;
    }
    // le carte si aprono verso il posto 0: la camera ci sta sopra
    this.animateRevealCards(payload.cards, onFlip);
    const seat = this.getSeatPos(this.mySeatIndex);
    const dir = new THREE.Vector3(seat.x, 0, seat.z).normalize();
    this.shot = { pos: dir.multiplyScalar(0.62).setY(1.42), look: new THREE.Vector3(0, 0.79, 0), push: 0.1, fov: 46, cut: true };
  }

  replayRisk({ kind, targetId, seatIndex }, onEnd) {
    this.timeScale = 0.72;
    if (this.gameMode === 'DECK') this.clearPile();
    this.faceShot(targetId, 1.1, 0.5, 0.1);
    const end = () => {
      this.timeScale = 0.32;
      onEnd();
      // chi cade si accascia verso la camera: si stacca e lo si guarda da lontano
      this.life.after(0.16, () => {
        if (!this.shot) return;
        this.timeScale = 0.7;
        const seat = this.getSeatPos(seatIndex);
        const out = new THREE.Vector3(seat.x, 0, seat.z);
        const pos = out.clone().multiplyScalar(-0.75).add(new THREE.Vector3(out.z, 0, -out.x).multiplyScalar(0.55)).setY(2.05);
        this.shot = { pos, look: out.multiplyScalar(0.72).setY(0.95), push: 0.05, fov: 44, cut: true };
      });
    };
    if (kind === 'shot') this.animateRoulette(targetId, seatIndex, true, end);
    else this.animatePoison(targetId, seatIndex, true, end);
  }

  /** Primo piano: la camera sta dalla parte del tavolo, di sbieco, e si avvicina piano. */
  faceShot(playerId, distance, side, push = 0.06) {
    const head = this.avatars.get(playerId)?.avatar.getHeadWorldPosition(new THREE.Vector3());
    if (!head) return;
    const back = new THREE.Vector3(-head.x, 0, -head.z).normalize();
    const pos = head.clone().addScaledVector(back, distance).add(new THREE.Vector3(back.z, 0, -back.x).multiplyScalar(side)).setY(head.y + 0.06);
    this.shot = { pos, look: head.clone().setY(head.y - 0.08), push, fov: 40, cut: true };
  }

  stopReplay() {
    this.shot = null;
    this.timeScale = 1;
    this.targetFov = this.baseFov;
    this.focusOverride = null;
    this.setTensionMode(false);
    this.clearPile();
    this.clearRevealedDice();
    this.cupHolder = null;
    this.dropCupFlight();
    for (const { avatar } of this.avatars.values()) { avatar.setCup(false); avatar.resetActions(); }
  }

  animate(onFrame) {
    const loop = () => {
      requestAnimationFrame(loop);
      const real = Math.min(this.clock.getDelta(), 0.15);
      const dt = real * this.timeScale;
      const elapsed = this.clock.elapsedTime;
      const now = performance.now();

      this.fpsFrames += 1;
      if (now - this.fpsLastSample >= 500) {
        this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLastSample));
        this.fpsFrames = 0;
        this.fpsLastSample = now;
        this.callbacks.onFpsUpdate?.(this.currentFps);

        // Adaptive FPS Guard: keep gameplay smoothly >= 30 FPS and push toward stable 60 FPS without stutter!
        if (this.currentFps > 0 && this.currentFps < 30) {
          this.lowFpsStreak += 1;
          this.highFpsStreak = 0;
          if (this.lowFpsStreak >= 6) {
            this.lowFpsStreak = 0;
            if (this.bloomPass.enabled) {
              this.bloomPass.enabled = false;
            } else if (this.adaptivePixelScale > 0.76) {
              this.adaptivePixelScale = Math.max(0.76, Number((this.adaptivePixelScale - 0.12).toFixed(2)));
              this.applyEffectivePixelRatio();
            }
          }
        } else if (this.currentFps >= 55 && this.adaptivePixelScale < 1.0) {
          this.highFpsStreak += 1;
          this.lowFpsStreak = 0;
          if (this.highFpsStreak >= 10) {
            this.highFpsStreak = 0;
            this.adaptivePixelScale = Math.min(1.0, Number((this.adaptivePixelScale + 0.12).toFixed(2)));
            this.applyEffectivePixelRatio();
          }
        } else {
          this.lowFpsStreak = 0;
          this.highFpsStreak = 0;
        }
      }

      // Gently sway pendant cage lamp & volumetric light cone
      if (this.lampPivot) {
        this.lampPivot.rotation.z = Math.sin(elapsed * 0.72) * 0.022 + this.life.lamp.z;
        this.lampPivot.rotation.x = Math.cos(elapsed * 0.54) * 0.014 + this.life.lamp.x;
      }
      if (this.lampLight) {
        this.tensionLevel = THREE.MathUtils.lerp(this.tensionLevel, this.targetTension, Math.min(1, dt * 3.2));
        const flicker = Math.sin(elapsed * 7.3) * 0.65 + Math.sin(elapsed * 19.1) * 0.3;
        this.lampLight.intensity = THREE.MathUtils.lerp(34, 43.0, this.tensionLevel) + flicker;
        this.lampLight.color.lerpColors(this.warmLampColor, this.tensionLampColor, this.tensionLevel);
        const baseAngle = this.tableSeatCount > 4 ? 0.96 : 0.78;
        this.lampLight.angle = THREE.MathUtils.lerp(baseAngle, Math.max(0.56, baseAngle - 0.20), this.tensionLevel);
      }
      if (this.wallRakeLeft) {
        this.wallRakeLeft.intensity = THREE.MathUtils.lerp(this.venueLight.left[2], this.venueLight.left[3], this.tensionLevel);
      }
      if (this.wallRakeRight) {
        this.wallRakeRight.intensity = THREE.MathUtils.lerp(this.venueLight.right[2], this.venueLight.right[3], this.tensionLevel);
      }
      if (this.volumetricCone) {
        this.volumetricCone.mat.uniforms.uTime.value = elapsed;
      }
      if (this.neonLight) {
        const buzz = this.venue === 'ROOF' && this.terrace ? this.terrace.update(elapsed, this.camera.position) : Math.sin(elapsed * 31.0) > 0.985 ? 0.6 : 1.0;
        this.neonLight.intensity = this.venueLight.neon[2] * buzz;
      }
      if (this.ceilingFan) {
        this.ceilingFan.rotation.y += dt * 0.75;
      }

      this.life.update(dt);
      this.updateCupFlight(dt);
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 190);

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
        a.sprite.position.x = a.x + Math.sin(elapsed * 1.4 + a.phase * 5) * 0.03;
        const sc = 0.06 + a.phase * 0.16;
        a.sprite.scale.set(sc, sc, 1);
        a.sprite.material.opacity = (1 - a.phase) * 0.15;
      }

      for (const entry of this.avatars.values()) {
        entry.avatar.update(dt, elapsed);
      }

      for (const regular of this.regulars) regular.update(dt, elapsed);

      for (const cf of this.candleFlames) {
        const flick = 0.9 + Math.sin(elapsed * 9.5 + cf.phase) * 0.14 + Math.cos(elapsed * 16.2 + cf.phase) * 0.08;
        cf.mesh.scale.set(0.8 * flick, 1.45 * flick, 0.8 * flick);
      }

      if (this.dustPoints) {
        this.dustPoints.rotation.y = elapsed * 0.04;
        this.dustPoints.position.y = Math.sin(elapsed * 0.55) * 0.08;
      }

      if (this.pileShadow) {
        this.pileShadow.visible = this.pileGroup.children.length > 0;
      }

      if (this.activeTurnHalo) {
        this.activeTurnHalo.visible = this.activeTurnVisible;
        if (this.activeTurnVisible) {
          this.activeTurnHalo.position.lerp(this.activeTurnTargetPos, Math.min(1, dt * 7.5));
          const pulse = 1.0 + Math.sin(elapsed * 3.4) * 0.08;
          this.activeTurnHalo.scale.set(pulse, pulse, 1);
          this.activeTurnHalo.material.opacity = 0.24 + Math.sin(elapsed * 3.4) * 0.11;
        }
      }

      const me = this.myAvatar;
      if (me) me.handDip = THREE.MathUtils.lerp(me.handDip, this.focusOverride ? 0.18 : 0, Math.min(1, dt * 12));

      this.updateHover();
      const activeHoverId = this.externalHoveredCardId || this.hoveredCardId;
      const hoveredIdx = activeHoverId ? this.handMeshes.findIndex((h) => h.card.id === activeHoverId) : -1;
      const handBreath = Math.sin(elapsed * 1.65) * 0.0038;

      for (let i = 0; i < this.handMeshes.length; i++) {
        const item = this.handMeshes[i];
        if (!item.dealDone && item.dealFromPos) {
          item.dealElapsed += dt;
          const rawT = (item.dealElapsed - item.dealDelay) / item.dealDuration;
          if (rawT <= 0) {
            item.mesh.position.copy(item.dealFromPos);
            item.mesh.rotation.copy(item.dealFromRot);
            continue;
          }
          const t = Math.min(1, rawT);
          const ease = 1 - Math.pow(1 - t, 3);
          item.mesh.position.lerpVectors(item.dealFromPos, item.basePos, ease);
          item.mesh.position.y += Math.sin(t * Math.PI) * 0.14;
          item.mesh.rotation.x = THREE.MathUtils.lerp(item.dealFromRot.x, item.baseRot.x, ease);
          item.mesh.rotation.y = THREE.MathUtils.lerp(item.dealFromRot.y, item.baseRot.y, ease);
          item.mesh.rotation.z = THREE.MathUtils.lerp(item.dealFromRot.z, item.baseRot.z, ease);
          if (t >= 1) item.dealDone = true;
          continue;
        }

        const isSelected = this.selectedCardIds.has(item.card.id);
        const isHovered = activeHoverId === item.card.id;
        if (item.selectPop > 0) {
          item.selectPop = Math.max(0, item.selectPop - dt * 5.2);
        }
        const popBoost = item.selectPop ? Math.sin(item.selectPop * Math.PI) * 0.028 : 0;

        // Neighbor cards smoothly part left/right when another card is hovered!
        let partX = 0;
        if (hoveredIdx >= 0 && hoveredIdx !== i) {
          const dir = i < hoveredIdx ? 1 : -1; // +X local is viewer-left, -X local is viewer-right
          const dist = Math.abs(i - hoveredIdx);
          partX = dir * (dist === 1 ? 0.036 : 0.018);
        }

        const targetX = item.basePos.x + partX;
        // Smoothly tuck your own 3D cards down out of the way during Reveal/Roulette/Poison focus so center drama stays 100% unobstructed!
        const focusDip = this.focusOverride ? -0.18 : 0;
        const targetY = item.basePos.y + handBreath + focusDip + (isSelected ? 0.082 : isHovered ? 0.060 : 0) + popBoost;
        // Pull hovered/selected card slightly TOWARD the camera (smaller local Z) so it pops cleanly in front!
        const targetZ = item.basePos.z - (isHovered ? 0.048 : isSelected ? 0.032 : 0);
        const targetRotX = isHovered ? -0.14 : isSelected ? -0.17 : item.baseRot.x;
        const targetRotY = isHovered ? Math.PI : item.baseRot.y;
        const targetRotZ = isHovered ? 0 : isSelected ? item.baseRot.z * 0.35 : item.baseRot.z;

        const lerpK = Math.min(1, dt * 15);
        item.mesh.position.x = THREE.MathUtils.lerp(item.mesh.position.x, targetX, lerpK);
        item.mesh.position.y = THREE.MathUtils.lerp(item.mesh.position.y, targetY, lerpK);
        item.mesh.position.z = THREE.MathUtils.lerp(item.mesh.position.z, targetZ, lerpK);
        item.mesh.rotation.x = THREE.MathUtils.lerp(item.mesh.rotation.x, targetRotX, lerpK);
        item.mesh.rotation.y = THREE.MathUtils.lerp(item.mesh.rotation.y, targetRotY, lerpK);
        item.mesh.rotation.z = THREE.MathUtils.lerp(item.mesh.rotation.z, targetRotZ, lerpK);

        const fm = item.mesh.userData.frontMat;
        if (fm) {
          if (isSelected) {
            fm.emissive.setHex(0xd99632);
            fm.emissiveIntensity = 0.24;
          } else if (isHovered) {
            fm.emissive.setHex(0xfff1d2);
            fm.emissiveIntensity = 0.14;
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
          fc.mesh.position.y += Math.sin(t * Math.PI) * (fc.arcHeight || 0.32);
          // Wrist-flick spin + aerodynamic bank roll settling crisply onto the green baize
          fc.mesh.rotation.y = THREE.MathUtils.lerp(fc.startYaw, fc.endYaw, ease);
          fc.mesh.rotation.x = THREE.MathUtils.lerp(Math.PI / 2 - 0.44, Math.PI / 2, ease);
          fc.mesh.rotation.z = Math.sin(t * Math.PI) * (fc.bankSign || 1) * 0.32;
        }
      }

      for (const rc of this.revealCards) {
        rc.elapsed += dt;
        // Phase 1: Fan cards out smoothly from center pile into an arc facing the player
        const fanT = Math.min(1, rc.elapsed / (rc.fanDuration || 0.36));
        const fanEase = 1 - Math.pow(1 - fanT, 3);
        rc.mesh.position.x = THREE.MathUtils.lerp(rc.startPos.x, rc.targetPos.x, fanEase);
        rc.mesh.position.z = THREE.MathUtils.lerp(rc.startPos.z, rc.targetPos.z, fanEase);
        rc.mesh.rotation.y = THREE.MathUtils.lerp(rc.startYaw, rc.targetYaw, fanEase);

        // Phase 2: Dramatic lift & cubic-eased 180° flip reveal!
        if (rc.elapsed >= rc.delay) {
          if (!rc.flipped) {
            rc.flipped = true;
            this.cameraShake = Math.max(this.cameraShake, 0.042);
            rc.onCardFlip?.();
          }
          const rawK = Math.min(1, (rc.elapsed - rc.delay) / 0.42);
          const k = rawK * rawK * (3 - 2 * rawK);
          rc.mesh.rotation.x = THREE.MathUtils.lerp(Math.PI / 2, -Math.PI / 2, k);
          rc.mesh.rotation.z = Math.sin(k * Math.PI) * 0.16;
          rc.mesh.position.y = rc.targetPos.y + Math.sin(k * Math.PI) * 0.22;
        } else {
          rc.mesh.position.y = THREE.MathUtils.lerp(rc.startPos.y, rc.targetPos.y, fanEase);
        }
      }

      if (this.shot) {
        const { shot } = this;
        if (shot.cut) {
          shot.cut = false;
          this.camera.position.copy(shot.pos);
          this.camera.fov = shot.fov;
          this.camera.updateProjectionMatrix();
        }
        this.targetFov = shot.fov;
        this.camera.position.lerp(shot.look, Math.min(1, real * shot.push));
        this.camera.lookAt(shot.look);
      } else if (this.mode === 'LOBBY' || this.mode === 'SPECTATE') {
        // In lobby la camera ondeggia davanti al bancone; da spettatore gira piano intorno al tavolo.
        const watching = this.mode === 'SPECTATE';
        const far = this.tableMetrics?.cameraDistFactor || 1.0;
        const portrait = this.camera.aspect < 0.8;
        const orbitAngle = watching ? elapsed * 0.12 : Math.sin(elapsed * 0.16) * (this.closeup ? 0.2 : 0.32);
        const near = this.closeup && !portrait;
        const dist = (watching ? 3.25 : portrait ? (this.closeup ? 3.1 : 4.1) : near ? 1.5 : 3.7) * far;
        const camY = watching ? 2.25 : near ? 1.5 : 1.85 * far;
        if (this.focusOverride && now < this.focusOverride.until) {
          this.camera.position.lerp(this.focusOverride.targetPos, Math.min(1, dt * 4.2));
          this.tmpLookMat.lookAt(this.camera.position, this.focusOverride.lookAt, this.tmpCamUp);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          this.camera.quaternion.slerp(this.tmpQuat, Math.min(1, dt * 5.2));
        } else {
          this.focusOverride = null;
          this.tmpTargetPos.set(Math.sin(orbitAngle) * dist, camY, Math.cos(orbitAngle) * dist);
          this.camera.position.lerp(this.tmpTargetPos, Math.min(1, dt * 4.5));
          this.tmpLookMat.lookAt(this.camera.position, near ? this.heroLookTarget : this.closeup ? this.heroLookPortrait : this.lobbyLookTarget, this.tmpCamUp);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          this.camera.quaternion.slerp(this.tmpQuat, Math.min(1, dt * 5.5));
          this.targetFov = near ? 36 : this.baseFov;
        }
      } else {
        if (this.focusOverride && now < this.focusOverride.until) {
          // Smooth cinema position lerp + silky quaternion slerp (ZERO jarring instant camera snap!)
          this.camera.position.lerp(this.focusOverride.targetPos, Math.min(1, dt * 3.8));
          this.tmpLookMat.lookAt(this.camera.position, this.focusOverride.lookAt, this.tmpCamUp);
          this.tmpQuat.setFromRotationMatrix(this.tmpLookMat);
          this.camera.quaternion.slerp(this.tmpQuat, Math.min(1, dt * 4.8));
        } else {
          if (this.focusOverride) {
            this.focusOverride = null;
            this.targetFov = this.baseFov;
          }
          // After releasing a look-around drag, gently auto-recenter back to the poker table after a 0.9s grace pause!
          if (!this.isRightDragging && !this.isLeftLookDragging && now - this.dragReleasedAt > 900) {
            const recenterK = Math.min(1, dt * 3.2);
            this.dragYawOffset = THREE.MathUtils.lerp(this.dragYawOffset, 0, recenterK);
            this.dragPitchOffset = THREE.MathUtils.lerp(this.dragPitchOffset, 0, recenterK);
            if (Math.abs(this.dragYawOffset) < 0.002) this.dragYawOffset = 0;
            if (Math.abs(this.dragPitchOffset) < 0.002) this.dragPitchOffset = 0;
          }

          const seat = this.getSeatPos(this.mySeatIndex);
          const camBreath = Math.sin(elapsed * 1.65) * 0.008;
          this.tmpTargetPos.set(seat.x, 1.52 + camBreath, seat.z);
          this.camera.position.lerp(this.tmpTargetPos, Math.min(1, dt * 6.5));

          const totalYaw = this.camBaseYaw + this.dragYawOffset + this.parallaxYaw;
          const totalPitch = THREE.MathUtils.clamp(this.dragPitchOffset + this.parallaxPitch, -0.52, 0.36);

          this.tmpEuler.set(totalPitch, totalYaw, 0, 'YXZ');
          this.tmpQuat.setFromEuler(this.tmpEuler);
          this.camera.quaternion.slerp(this.tmpQuat, Math.min(1, dt * 8.5));
          if (this.selfFall) this.fallCamera(dt, seat);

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

      const shift = this.viewShift;
      if (Math.abs(shift.x - this.targetShift.x) + Math.abs(shift.y - this.targetShift.y) > 0.0005) {
        const k = Math.min(1, dt * 4);
        shift.x += (this.targetShift.x - shift.x) * k;
        shift.y += (this.targetShift.y - shift.y) * k;
        this.applyViewShift();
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
      // Smart shadow refresh (every 3rd frame in balanced/turbo, every 2nd in high) cuts shadow pass GPU cost by ~67%!
      this.frameCounter += 1;
      const shadowInterval = this.qualityKey === 'high' ? 2 : 3;
      if (this.frameCounter % shadowInterval === 0) {
        this.renderer.shadowMap.needsUpdate = true;
      }

      const useComposer = preset.bloom || preset.noirGrade || this.chromaticBurst > 0.02;
      if (useComposer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (typeof window !== 'undefined') {
        window.__DUBITO_PERF__ = this.getPerfStats();
      }
    };
    loop();
  }

  /** Sei fuori: la testa finisce sul panno (o all'indietro, col veleno), poi torni a guardare gli altri. */
  fallCamera(dt, seat) {
    const f = this.selfFall;
    f.t += dt;
    const down = THREE.MathUtils.smoothstep(f.t, f.kind === 'poison' ? 0.5 : 0.08, f.kind === 'poison' ? 1.3 : 0.62);
    const back = THREE.MathUtils.smoothstep(f.t, 2.3, 3.4);
    const k = down * (1 - back);
    if (f.kind === 'poison') {
      this.tmpTargetPos.set(seat.x * 1.09, 1.3, seat.z * 1.09);
      this.tmpEuler.set(0.75, this.camBaseYaw + 0.2, 0.3, 'YXZ');
    } else {
      const bounce = Math.sin(THREE.MathUtils.clamp((f.t - 0.6) / 0.3, 0, 1) * Math.PI) * 0.035;
      this.tmpTargetPos.set(seat.x * 0.64, 0.9 + bounce, seat.z * 0.64);
      this.tmpEuler.set(0.02, this.camBaseYaw + 0.3, 1.25, 'YXZ');
    }
    this.camera.position.lerp(this.tmpTargetPos, k);
    this.tmpQuat.setFromEuler(this.tmpEuler);
    this.camera.quaternion.slerp(this.tmpQuat, k);
    if (f.t > 3.4) {
      this.selfFall = null;
      if (this.myAvatar) this.myAvatar.root.visible = false;
    }
  }

  applyViewShift() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.setViewOffset(w, h, -this.viewShift.x * w, -this.viewShift.y * h, w, h);
  }

  onResize() {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.applyViewShift();
    this.applyEffectivePixelRatio();
  }
}
