import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SEAT_POSITIONS } from '../../shared/constants.js';
import {
  getCardBackTexture,
  getCardFaceTexture,
  createFeltMaps,
  createWoodMaps,
  createNeonSignTexture,
  createSmokeCloudTexture,
  createContactShadowTexture,
  createNoirPosterTexture
} from './cardTextures.js';
import {
  CharacterAvatar,
  createRevolverMesh,
  createFirstPersonHands,
  cloneBlenderProp,
  preloadBlenderProps
} from './characterBuilder.js';

const CARD_W = 0.175;
const CARD_H = 0.248;
const CARD_THICK = 0.006;

export const QUALITY_PRESETS = {
  high: { label: 'Alta (Bloom)', maxPixelRatio: 1.5, bloom: true },
  balanced: { label: '60 FPS', maxPixelRatio: 1.25, bloom: false },
  turbo: { label: 'Turbo', maxPixelRatio: 1.0, bloom: false }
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
      uOpacity: { value: 0.13 }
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
        // Smooth edge fade (stronger in center of cone, zero at silhouette edges)
        float fresnel = pow(abs(dot(normalize(vNormal), viewDir)), 1.75);
        // Vertical attenuation (bright near bulb at vUv.y=1, fades smoothly toward table at vUv.y=0)
        float vertical = smoothstep(0.0, 0.72, vUv.y) * smoothstep(1.0, 0.88, vUv.y);
        // Subtle drifting smoke wisps inside light shaft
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

// Bake a dark moody pub environment map once at startup for crisp metallic PBR reflections (0 ms runtime!)
function buildDarkPubEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c0a0b);

  // Overhead warm lamp strip
  const topLight = new THREE.Mesh(
    new THREE.CircleGeometry(1.8, 16),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.2) })
  );
  topLight.position.set(0, 4, 0);
  topLight.rotation.x = Math.PI / 2;
  envScene.add(topLight);

  // Cool noir side bounce panel
  const coolPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 3),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.44, 0.65) })
  );
  coolPanel.position.set(5, 1.5, 0);
  coolPanel.rotation.y = -Math.PI / 2;
  envScene.add(coolPanel);

  // Red back-bar neon bounce panel
  const redPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 1.6),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(2.0, 0.35, 0.25) })
  );
  redPanel.position.set(0, 2.5, -5);
  envScene.add(redPanel);

  // Warm amber bounce on opposite wall
  const warmPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 2.5),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.28) })
  );
  warmPanel.position.set(-5, 1.8, 1);
  warmPanel.rotation.y = Math.PI / 2;
  envScene.add(warmPanel);

  const envTex = pmrem.fromScene(envScene, 0.04).texture;
  pmrem.dispose();
  return envTex;
}

export class PubScene {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.qualityKey = 'high';
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY_PRESETS[this.qualityKey].maxPixelRatio));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c0908);
    this.scene.fog = new THREE.FogExp2(0x0c0908, 0.044);
    this.scene.environment = buildDarkPubEnvMap(this.renderer);

    this.baseFov = 58;
    this.targetFov = 58;
    this.camera = new THREE.PerspectiveCamera(this.baseFov, window.innerWidth / window.innerHeight, 0.08, 42);
    this.camera.position.set(0, 2.2, 3.8);

    // Post-processing pipeline (selective Bloom on emissives only!)
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(window.innerWidth * 0.5), Math.floor(window.innerHeight * 0.5)),
      0.34, // strength
      0.45, // radius
      0.82  // threshold: only bright neon, bulb, embers & muzzle flash bloom!
    );
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.clock = new THREE.Clock();
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2(0, 0);
    this.tmpVec3 = new THREE.Vector3();
    this.tmpFwd = new THREE.Vector3();

    // FPS tracking
    this.fpsFrames = 0;
    this.fpsLastSample = performance.now();
    this.currentFps = 60;

    // Camera & look state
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
    this.focusOverride = null;

    // First-person revolver (shown during YOUR Russian Roulette)
    this.fpRevolver = createRevolverMesh();
    this.fpRevolver.group.visible = false;
    this.fpRevolverAnim = null;
    this.camera.add(this.fpRevolver.group);
    this.scene.add(this.camera);

    // Dynamic entities
    this.avatars = new Map();
    this.handGroup = new THREE.Group();
    this.scene.add(this.handGroup);
    this.fpHandsMesh = null;
    this.handMeshes = [];
    this.handSignature = '';
    this.selectedCardIds = new Set();
    this.hoveredCardId = null;
    this.canSelectCards = false;

    // Subtle warm local fill on player's hand cards
    this.handLight = new THREE.PointLight(0xffe4b8, 1.5, 2.0);
    this.handLight.position.set(0, 1.45, 0.36);
    this.handGroup.add(this.handLight);

    this.pileGroup = new THREE.Group();
    this.scene.add(this.pileGroup);
    this.flyingCards = [];
    this.revealCards = [];

    this.tablePropsGroup = new THREE.Group();
    this.scene.add(this.tablePropsGroup);
    this.contactShadowTex = createContactShadowTexture();

    this.smokeSprites = [];
    this.lampPivot = null;
    this.lampLight = null;
    this.volumetricCone = null;
    this.ceilingFan = null;
    this.neonLight = null;

    this.buildPubEnvironment();
    this.bindInputEvents();

    // Load Blender 4.5 .glb props asynchronously and upgrade tabletop props seamlessly!
    preloadBlenderProps().then(() => {
      this.populateTableProps();
      // Refresh first-person revolver with Blender .glb model
      this.camera.remove(this.fpRevolver.group);
      this.fpRevolver = createRevolverMesh();
      this.fpRevolver.group.visible = false;
      this.camera.add(this.fpRevolver.group);
    });

    window.addEventListener('resize', () => this.onResize());
  }

  setQuality(key) {
    if (!QUALITY_PRESETS[key]) return;
    this.qualityKey = key;
    const preset = QUALITY_PRESETS[key];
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
        opacity: 0.72
      })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(x, y, z);
    parent.add(disc);
  }

  populateTableProps() {
    while (this.tablePropsGroup.children.length > 0) {
      this.tablePropsGroup.remove(this.tablePropsGroup.children[0]);
    }

    // 4 Whiskey glasses around the circular table (from Blender 4.5 .glb!)
    const glassAngles = [0.65, 2.2, 3.85, 5.4];
    for (const ang of glassAngles) {
      const gx = Math.cos(ang) * 0.96;
      const gz = Math.sin(ang) * 0.96;
      this.addContactShadow(this.tablePropsGroup, gx, 0.763, gz, 0.085);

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

    // Aged Brass Ashtray with resting glowing cigarette (from Blender 4.5 .glb!)
    this.addContactShadow(this.tablePropsGroup, 0.46, 0.763, -0.34, 0.13);
    const glbAshtray = cloneBlenderProp('ashtray');
    if (glbAshtray) {
      glbAshtray.position.set(0.46, 0.762, -0.34);
      glbAshtray.rotation.y = 0.6;
      this.tablePropsGroup.add(glbAshtray);
    } else {
      const ashtray = new THREE.Mesh(
        new THREE.CylinderGeometry(0.088, 0.076, 0.025, 16),
        new THREE.MeshStandardMaterial({ color: 0x8a7042, roughness: 0.3, metalness: 0.85 })
      );
      ashtray.position.set(0.46, 0.775, -0.34);
      this.tablePropsGroup.add(ashtray);
    }
  }

  buildPubEnvironment() {
    const woodMaps = createWoodMaps(5);
    const feltMaps = createFeltMaps();

    // 1. TEAL & ORANGE NOIR LIGHTING RIG (only 1 shadow caster for 60 FPS!)
    // Cool dark steel-blue ambient fill creates dramatic cinema contrast against the warm table spot
    const hemi = new THREE.HemisphereLight(0x4c6387, 0x1a110d, 0.72);
    this.scene.add(hemi);

    // Swaying Hanging Pendant Lamp Pivot anchored at ceiling (y = 5.2)
    this.lampPivot = new THREE.Group();
    this.lampPivot.position.set(0, 5.2, 0);
    this.scene.add(this.lampPivot);

    const cord = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 1.85, 8),
      new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.8 })
    );
    cord.position.set(0, -0.925, 0);
    this.lampPivot.add(cord);

    const shade = new THREE.Mesh(
      new THREE.ConeGeometry(0.5, 0.32, 24, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x26201c, roughness: 0.35, metalness: 0.82, side: THREE.DoubleSide })
    );
    shade.position.set(0, -1.85, 0);
    this.lampPivot.add(shade);

    // Bright emissive bulb (picked up cleanly by UnrealBloomPass!)
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.09, 12, 12),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.9, 1.1) })
    );
    bulb.position.set(0, -1.96, 0);
    this.lampPivot.add(bulb);

    // Single shadow-casting warm SpotLight over the table
    this.lampLight = new THREE.SpotLight(0xffc36e, 34, 15, Math.PI * 0.42, 0.58, 1.25);
    this.lampLight.position.set(0, -1.96, 0);
    this.lampLight.castShadow = true;
    this.lampLight.shadow.mapSize.set(1024, 1024);
    this.lampLight.shadow.bias = -0.0004;
    this.lampPivot.add(this.lampLight);

    const lampTarget = new THREE.Object3D();
    lampTarget.position.set(0, -4.46, 0);
    this.lampPivot.add(lampTarget);
    this.lampLight.target = lampTarget;

    // Soft warm bounce light right below the shade to sculpt faces softly
    const faceFill = new THREE.PointLight(0xffb85c, 2.8, 7.5, 1.6);
    faceFill.position.set(0, -2.6, 0);
    this.lampPivot.add(faceFill);

    // Fake Volumetric Light Cone hanging right below the lamp shade!
    this.volumetricCone = createVolumetricCone();
    this.volumetricCone.mesh.position.set(0, -1.96, 0);
    this.lampPivot.add(this.volumetricCone.mesh);

    // Back-bar crimson neon rim light (casts dramatic red rim highlights on characters!)
    this.neonLight = new THREE.PointLight(0xef4444, 6.2, 12, 1.4);
    this.neonLight.position.set(0, 2.9, -5.0);
    this.scene.add(this.neonLight);

    // Subtle warm bar counter under-shelf glow
    const shelfGlow = new THREE.PointLight(0xf59e0b, 3.2, 8.5, 1.5);
    shelfGlow.position.set(0, 2.05, -5.6);
    this.scene.add(shelfGlow);

    // 2. ROOM ARCHITECTURE (Floor, Ceiling, Walls, Wainscoting, Corner Pillars)
    const floorMat = new THREE.MeshStandardMaterial({
      map: woodMaps.map,
      normalMap: woodMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: woodMaps.roughnessMap,
      roughness: 0.85,
      metalness: 0.06
    });
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(16, 16), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    const ceil = new THREE.Mesh(
      new THREE.PlaneGeometry(16, 16),
      new THREE.MeshStandardMaterial({ color: 0x140e0c, roughness: 0.95 })
    );
    ceil.position.y = 5.25;
    ceil.rotation.x = Math.PI / 2;
    this.scene.add(ceil);

    const wallMat = new THREE.MeshStandardMaterial({ color: 0x2a1d17, roughness: 0.9 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1d120c, roughness: 0.72, metalness: 0.05 });
    const walls = [
      { pos: [0, 2.65, -6.4], rot: 0 },
      { pos: [0, 2.65, 6.4], rot: Math.PI },
      { pos: [-6.4, 2.65, 0], rot: Math.PI / 2 },
      { pos: [6.4, 2.65, 0], rot: -Math.PI / 2 }
    ];
    for (const w of walls) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(13.2, 5.5), wallMat);
      wall.position.set(...w.pos);
      wall.rotation.y = w.rot;
      wall.receiveShadow = true;
      this.scene.add(wall);

      const panel = new THREE.Mesh(new THREE.BoxGeometry(13.0, 1.35, 0.08), trimMat);
      panel.position.set(w.pos[0], 0.68, w.pos[2]);
      panel.rotation.y = w.rot;
      this.scene.add(panel);
    }

    const pillarMat = new THREE.MeshStandardMaterial({ color: 0x21140d, roughness: 0.7 });
    for (const [px, pz] of [[-6.2, -6.2], [6.2, -6.2], [-6.2, 6.2], [6.2, 6.2]]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.45, 5.4, 0.45), pillarMat);
      pillar.position.set(px, 2.7, pz);
      this.scene.add(pillar);
    }

    // 4 Framed Noir Pub Posters + glowing brass wall sconces
    const posterPlacements = [
      { pos: [-6.32, 2.55, -2.2], rotY: Math.PI / 2 },
      { pos: [-6.32, 2.55, 2.2], rotY: Math.PI / 2 },
      { pos: [6.32, 2.55, -2.2], rotY: -Math.PI / 2 },
      { pos: [6.32, 2.55, 2.2], rotY: -Math.PI / 2 }
    ];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x26160c, roughness: 0.5, metalness: 0.25 });
    const bulbGlowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.4, 0.7) });
    posterPlacements.forEach((p, idx) => {
      const posterGroup = new THREE.Group();
      posterGroup.position.set(...p.pos);
      posterGroup.rotation.y = p.rotY;

      const frame = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.32, 0.05), frameMat);
      posterGroup.add(frame);

      const art = new THREE.Mesh(
        new THREE.PlaneGeometry(0.92, 1.22),
        new THREE.MeshStandardMaterial({ map: createNoirPosterTexture(idx), roughness: 0.72 })
      );
      art.position.z = 0.03;
      posterGroup.add(art);

      // Tiny warm sconce bulb next to each poster (emissive -> blooms!)
      const sconce = new THREE.Mesh(new THREE.SphereGeometry(0.065, 8, 8), bulbGlowMat);
      sconce.position.set(0, 0.85, 0.1);
      posterGroup.add(sconce);

      this.scene.add(posterGroup);
    });

    // 3. BACK BAR COUNTER + 36 INSTANCED LIQUOR BOTTLES + NEON SIGN (1 draw call!)
    const barWood = new THREE.MeshStandardMaterial({ color: 0x361e11, roughness: 0.52, metalness: 0.08 });
    const counter = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1.12, 0.9), barWood);
    counter.position.set(0, 0.56, -5.15);
    this.scene.add(counter);

    // Bright emissive LIAR'S BAR neon sign (blooms nicely!)
    const neonSign = new THREE.Mesh(
      new THREE.PlaneGeometry(3.1, 0.78),
      new THREE.MeshBasicMaterial({ map: createNeonSignTexture(), color: new THREE.Color(1.5, 1.4, 1.4) })
    );
    neonSign.position.set(0, 3.25, -6.32);
    this.scene.add(neonSign);

    for (const sy of [1.85, 2.38]) {
      const shelf = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.07, 0.38), barWood);
      shelf.position.set(0, sy, -6.12);
      this.scene.add(shelf);
    }

    // 36 Liquor Bottles via InstancedMesh (1 draw call total!)
    const bottleGeo = new THREE.CylinderGeometry(0.036, 0.052, 0.32, 10);
    const bottleMat = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0.15, transparent: true, opacity: 0.9 });
    const bottleInst = new THREE.InstancedMesh(bottleGeo, bottleMat, 36);
    const dummy = new THREE.Object3D();
    const palette = [0x15803d, 0xd97706, 0x991b1b, 0xf59e0b, 0x0f766e, 0x7c2d12];
    const tmpColor = new THREE.Color();
    for (let i = 0; i < 36; i++) {
      const row = i < 18 ? 0 : 1;
      const col = i % 18;
      dummy.position.set(-2.35 + col * 0.275, row === 0 ? 2.05 : 2.58, -6.12 + (col % 2) * 0.04);
      dummy.scale.set(1, 0.85 + (col % 3) * 0.12, 1);
      dummy.updateMatrix();
      bottleInst.setMatrixAt(i, dummy.matrix);
      tmpColor.setHex(palette[(col + row * 2) % palette.length]);
      bottleInst.setColorAt(i, tmpColor);
    }
    bottleInst.instanceMatrix.needsUpdate = true;
    bottleInst.instanceColor.needsUpdate = true;
    this.scene.add(bottleInst);

    // 4. BACKGROUND PUB TABLES & BARSTOOLS VIA INSTANCEDMESH (2 draw calls total, no shadow overhead!)
    const bgTableTopGeo = new THREE.CylinderGeometry(0.65, 0.65, 0.05, 16);
    const bgWoodMat = new THREE.MeshStandardMaterial({ color: 0x2b180e, roughness: 0.72 });
    const bgTables = new THREE.InstancedMesh(bgTableTopGeo, bgWoodMat, 3);
    const bgTableCoords = [[-4.2, -3.5], [4.2, -3.5], [-4.3, 3.6]];
    bgTableCoords.forEach(([tx, tz], i) => {
      dummy.position.set(tx, 0.74, tz);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      bgTables.setMatrixAt(i, dummy.matrix);
    });
    bgTables.instanceMatrix.needsUpdate = true;
    this.scene.add(bgTables);

    const stoolGeo = new THREE.CylinderGeometry(0.18, 0.14, 0.72, 10);
    const stoolMat = new THREE.MeshStandardMaterial({ color: 0x3a1c17, roughness: 0.75 });
    const stools = new THREE.InstancedMesh(stoolGeo, stoolMat, 6);
    for (let i = 0; i < 6; i++) {
      dummy.position.set(-2.2 + i * 0.88, 0.36, -4.25);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      stools.setMatrixAt(i, dummy.matrix);
    }
    stools.instanceMatrix.needsUpdate = true;
    this.scene.add(stools);

    // 5. SLOWLY SPINNING CEILING FAN OVER THE BACK BAR
    this.ceilingFan = new THREE.Group();
    this.ceilingFan.position.set(0, 4.9, -3.6);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 0.18, 12), trimMat);
    this.ceilingFan.add(hub);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.025, 0.18), barWood);
      const ang = (i * Math.PI) / 2;
      blade.position.set(Math.cos(ang) * 0.62, -0.02, Math.sin(ang) * 0.62);
      blade.rotation.y = -ang;
      blade.rotation.x = 0.12;
      this.ceilingFan.add(blade);
    }
    this.scene.add(this.ceilingFan);

    // 6. MAIN CIRCULAR POKER TABLE WITH PBR NORMAL/ROUGHNESS MAPS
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

    const rimMaps = createWoodMaps(3);
    const woodRim = new THREE.Mesh(
      new THREE.TorusGeometry(1.22, 0.074, 18, 56),
      new THREE.MeshStandardMaterial({
        map: rimMaps.map,
        normalMap: rimMaps.normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        roughnessMap: rimMaps.roughnessMap,
        roughness: 0.36,
        metalness: 0.14
      })
    );
    woodRim.rotation.x = Math.PI / 2;
    woodRim.position.y = 0.745;
    woodRim.castShadow = true;
    woodRim.receiveShadow = true;
    tableGroup.add(woodRim);

    const tableBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.44, 0.72, 16),
      new THREE.MeshStandardMaterial({ color: 0x26150c, roughness: 0.72 })
    );
    tableBase.position.y = 0.36;
    tableBase.castShadow = true;
    tableGroup.add(tableBase);
    this.addContactShadow(tableGroup, 0, 0.008, 0, 1.15);

    this.scene.add(tableGroup);
    this.populateTableProps();

    // 7. SOFT VOLUMETRIC BILLBOARD SMOKE CLOUDS (replaces harsh square dots!)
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

  setMode(mode, mySeatIndex = 0, myCharacterId = 'scubby') {
    const modeChanged = this.mode !== mode || this.mySeatIndex !== mySeatIndex;
    this.mode = mode;
    this.mySeatIndex = mySeatIndex;
    this.camBaseYaw = Math.atan2(
      (SEAT_POSITIONS[mySeatIndex] || SEAT_POSITIONS[0]).x,
      (SEAT_POSITIONS[mySeatIndex] || SEAT_POSITIONS[0]).z
    );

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
      if (this.fpHandsMesh) this.fpHandsMesh.visible = false;
      this.clearHand();
      this.clearPile();
    } else {
      if (!this.fpHandsMesh) {
        this.fpHandsMesh = createFirstPersonHands(this.myCharacterId);
        this.handGroup.add(this.fpHandsMesh);
      }
      this.fpHandsMesh.visible = true;

      if (modeChanged) {
        const seat = SEAT_POSITIONS[mySeatIndex] || SEAT_POSITIONS[0];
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
    }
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

    this.targetFov = 50; // Thriller Dolly-Zoom!
    this.focusOverride = {
      targetPos: new THREE.Vector3(seat.x * 0.55, 1.54, seat.z * 0.55),
      lookAt: new THREE.Vector3(0, 0.78, 0),
      until: performance.now() + 2600 + count * 450
    };
  }

  animateRoulette(targetId, seatIndex, fired, onTriggerPull) {
    const entry = this.avatars.get(targetId);
    const seat = SEAT_POSITIONS[seatIndex] || SEAT_POSITIONS[0];
    this.targetFov = 48; // Dramatic tight tension FOV!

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
        if (didFire) this.cameraShake = 0.42;
        onTriggerPull?.(didFire);
      });
    } else {
      setTimeout(() => {
        if (fired) this.cameraShake = 0.42;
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

      // FPS sampling (twice per second)
      this.fpsFrames += 1;
      if (now - this.fpsLastSample >= 500) {
        this.currentFps = Math.round((this.fpsFrames * 1000) / (now - this.fpsLastSample));
        this.fpsFrames = 0;
        this.fpsLastSample = now;
        this.callbacks.onFpsUpdate?.(this.currentFps);
      }

      // Gently sway the hanging pendant lamp & volumetric light cone
      if (this.lampPivot) {
        this.lampPivot.rotation.z = Math.sin(elapsed * 0.72) * 0.022;
        this.lampPivot.rotation.x = Math.cos(elapsed * 0.54) * 0.014;
      }
      if (this.lampLight) {
        this.lampLight.intensity = 33.5 + Math.sin(elapsed * 7.3) * 0.65 + Math.sin(elapsed * 19.1) * 0.3;
      }
      if (this.volumetricCone) {
        this.volumetricCone.mat.uniforms.uTime.value = elapsed;
      }
      if (this.neonLight) {
        // Subtle moody neon hum/flicker
        const buzz = Math.sin(elapsed * 31.0) > 0.985 ? 0.6 : 1.0;
        this.neonLight.intensity = 6.0 * buzz;
      }
      if (this.ceilingFan) {
        this.ceilingFan.rotation.y += dt * 0.75;
      }

      // Drift soft smoke cloud sprites upward
      for (const s of this.smokeSprites) {
        s.sprite.position.y += dt * s.speed;
        s.sprite.position.x += Math.sin(elapsed * 0.5 + s.driftPhase) * dt * 0.035;
        s.sprite.material.rotation += dt * s.rotSpeed;
        if (s.sprite.position.y > 3.55) {
          s.sprite.position.y = 0.92;
        }
      }

      for (const entry of this.avatars.values()) {
        entry.avatar.update(dt, elapsed);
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

      // Hand card hover/selection lift + warm gold glow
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

      // Flying cards
      for (const fc of this.flyingCards) {
        fc.elapsed += dt;
        const t = Math.max(0, Math.min(1, (fc.elapsed - fc.delay) / fc.duration));
        if (t > 0) {
          const ease = 1 - Math.pow(1 - t, 3);
          fc.mesh.position.lerpVectors(fc.start, fc.end, ease);
          fc.mesh.position.y += Math.sin(t * Math.PI) * 0.28;
        }
      }

      // Revealed cards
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

      // Camera & smooth Dolly-Zoom FOV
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
          const targetCamPos = new THREE.Vector3(seat.x, 1.52, seat.z);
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

      this.camera.getWorldDirection(this.tmpFwd);
      onFrame?.(this.camera, this.tmpFwd);

      if (QUALITY_PRESETS[this.qualityKey].bloom) {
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
