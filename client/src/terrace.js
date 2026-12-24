import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { cloneBlenderProp } from './characterBuilder.js';
import { Regular } from './regulars.js';

// La Terrazza: il tetto del palazzo sopra lo speakeasy. Il tavolo, la lampada e il tappeto sono quelli di sempre.
const SIDE = 6.2; // metà lato del tetto

/** Colori e intensità delle luci che il locale presta alla scena. */
export const TERRACE_LIGHT = {
  hemi: [0x7d9ad6, 0x2a2430, 1.25],
  neon: [0xff3d4d, [0, 2.9, -4.2], 9],
  left: [0x86a9ff, [-4.6, 3.6, 1.4], 7.5, 3.4],
  right: [0xffb060, [4.4, 2.5, -1.4], 6.2, 2.8],
  fog: 0x1b2233,
  background: 0x0a1020
};

function canvasTexture(w, h, draw, repeat) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  return tex;
}

// sequenza fissa: il panorama è lo stesso per tutti e a ogni partita
function dice(seed) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

function buildSky() {
  const group = new THREE.Group();
  const sky = canvasTexture(16, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#070d1f');
    g.addColorStop(0.3, '#101d3d');
    g.addColorStop(0.43, '#2c3157');
    g.addColorStop(0.5, '#6e4550');
    g.addColorStop(0.55, '#8a5340');
    g.addColorStop(1, '#2a1a1c');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  group.add(new THREE.Mesh(new THREE.SphereGeometry(39, 32, 24), new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, depthWrite: false })));

  const rnd = dice(41);
  const stars = new Float32Array(420 * 3);
  for (let i = 0; i < 420; i++) {
    const a = rnd() * Math.PI * 2;
    const up = 0.16 + rnd() * 1.2;
    stars.set([Math.cos(a) * Math.cos(up) * 38, Math.sin(up) * 38, Math.sin(a) * Math.cos(up) * 38], i * 3);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(stars, 3));
  group.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.8, fog: false, depthWrite: false })));

  const face = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#fbf1d6';
    ctx.fillRect(0, 0, 256, 256);
    for (const [x, y, r, a] of [[88, 92, 40, 0.16], [150, 70, 26, 0.12], [168, 150, 46, 0.15], [92, 172, 30, 0.12], [128, 120, 18, 0.1], [60, 136, 16, 0.1]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(120,104,96,${a * 2})`);
      g.addColorStop(1, 'rgba(120,104,96,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
  });
  const moon = new THREE.Mesh(new THREE.CircleGeometry(1.55, 40), new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.5, 1.45, 1.35), fog: false }));
  moon.position.set(14.2, 6.6, -30.5);
  moon.lookAt(0, 0, 0);
  group.add(moon);
  return { group, moon };
}

function buildSkyline() {
  const facade = canvasTexture(256, 512, (ctx, w, h) => {
    const rnd = dice(7);
    ctx.fillStyle = '#141b2c';
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 16; x++) {
        const lit = rnd();
        ctx.fillStyle = lit < 0.2 ? '#ffd58a' : lit < 0.27 ? '#ffb45c' : lit < 0.31 ? '#cfe0ff' : '#1e2840';
        if (y || x) ctx.fillRect(x * 16 + 4, y * 16 + 4, 8, 10);
      }
    }
  });
  facade.wrapS = facade.wrapT = THREE.RepeatWrapping;
  const rnd = dice(19);
  const towers = [];
  const crowns = [];
  const block = (list, x, z, w, d, base, top, turn, shade) => {
    const g = new THREE.BoxGeometry(w, top - base, d);
    const uv = g.attributes.uv;
    const n = g.attributes.normal;
    const color = new Float32Array(uv.count * 3);
    const [ou, ov] = [Math.floor(rnd() * 16) / 16, Math.floor(rnd() * 32) / 32];
    for (let i = 0; i < uv.count; i++) {
      if (Math.abs(n.getY(i)) > 0.5) uv.setXY(i, 0.002, 0.998);
      else {
        const wide = Math.max(1, Math.round((Math.abs(n.getX(i)) > 0.5 ? d : w) / 0.42));
        uv.setXY(i, ou + uv.getX(i) * wide / 16, ov + uv.getY(i) * Math.round((top - base) / 0.5) / 32);
      }
      color.set([shade, shade, shade], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(color, 3));
    g.rotateY(turn);
    g.translate(x, (top + base) / 2, z);
    list.push(g);
  };
  for (let i = 0; i < 54; i++) {
    const a = (i / 54) * Math.PI * 2 + rnd() * 0.07;
    const far = 16 + rnd() * 16;
    const [x, z] = [Math.sin(a) * far, -Math.cos(a) * far];
    const w = 2.2 + rnd() * 2.4;
    // davanti alla luna i palazzi restano bassi
    const open = Math.abs(a - 0.44) < 0.24;
    const top = open ? -1 + rnd() * 1.6 : -1.5 + rnd() * 5.5 + (far - 16) * 0.16;
    const shade = 0.75 + rnd() * 0.5;
    block(towers, x, z, w, w * (0.8 + rnd() * 0.4), -24, top, -a, shade);
    if (i % 3 || open) continue;
    // i palazzi déco salgono a gradoni fino alla guglia
    block(towers, x, z, w * 0.72, w * 0.72, top, top + 1.5, -a, shade);
    block(towers, x, z, w * 0.46, w * 0.46, top + 1.5, top + 2.7, -a, shade);
    const spire = new THREE.ConeGeometry(w * 0.16, 2.4, 4);
    spire.rotateY(Math.PI / 4 - a);
    spire.translate(x, top + 3.9, z);
    crowns.push(spire);
    for (const [y, r] of [[top + 1.5, 0.37], [top + 2.7, 0.24]]) {
      const trim = new THREE.BoxGeometry(w * r * 2, 0.07, w * r * 2);
      trim.rotateY(-a);
      trim.translate(x, y, z);
      crowns.push(trim);
    }
  }
  const group = new THREE.Group();
  group.add(new THREE.Mesh(mergeGeometries(towers), new THREE.MeshBasicMaterial({ map: facade, vertexColors: true })));
  group.add(new THREE.Mesh(mergeGeometries(crowns.map((g) => g.toNonIndexed())), new THREE.MeshBasicMaterial({ color: 0xe0a24c })));
  return group;
}

function palm(leaves, trunks, x, z, size, rnd) {
  const trunk = new THREE.CylinderGeometry(0.03, 0.045, 0.7 * size, 7);
  trunk.translate(x, 0.55 + 0.35 * size, z);
  trunks.push(trunk);
  for (let i = 0; i < 13; i++) {
    const leaf = new THREE.PlaneGeometry(0.15, 1.05 * size, 2, 7);
    const p = leaf.attributes.position;
    const droop = 0.5 + rnd() * 0.5;
    for (let k = 0; k < p.count; k++) {
      const t = p.getY(k) / (1.05 * size) + 0.5;
      const w = Math.sin(Math.PI * Math.min(1, t * 0.94 + 0.05));
      p.setXYZ(k, p.getX(k) * w, t * 0.95 * size * (1 - t * 0.35 * droop), t * t * 0.75 * size * droop + Math.abs(p.getX(k)) * w * 0.7);
    }
    leaf.rotateY(i * 2.4 + rnd() * 0.4);
    leaf.translate(x, 0.55 + 0.68 * size, z);
    leaf.computeVertexNormals();
    leaves.push(leaf);
  }
}

export function buildTerrace(glowTexture) {
  const root = new THREE.Group();
  const rnd = dice(23);
  const { group: sky, moon } = buildSky();
  root.add(sky, buildSkyline());

  const stone = new THREE.MeshStandardMaterial({ color: 0x4d5763, roughness: 0.86, metalness: 0.02 });
  const coping = new THREE.MeshStandardMaterial({ color: 0xa99f8a, roughness: 0.7, metalness: 0.02 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d2226, roughness: 0.55, metalness: 0.7 });
  const brass = new THREE.MeshStandardMaterial({ color: 0xc9964a, roughness: 0.26, metalness: 0.9, envMapIntensity: 1.8 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x4a2a17, roughness: 0.66, metalness: 0.03 });
  const parts = new Map();
  const put = (geometry, material, x = 0, y = 0, z = 0) => {
    geometry.translate(x, y, z);
    if (!parts.has(material)) parts.set(material, []);
    parts.get(material).push(geometry.index ? geometry.toNonIndexed() : geometry);
  };
  const box = (material, w, h, d, x, y, z) => put(new THREE.BoxGeometry(w, h, d), material, x, y, z);

  // pavimento a ventagli, come le piastrelle dei terrazzi degli anni Venti
  const tiles = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = '#2c4147';
    ctx.fillRect(0, 0, 256, 256);
    for (let row = -1; row <= 5; row++) {
      for (let col = -1; col < 3; col++) {
        const [cx, cy] = [col * 128 + (row % 2 ? 64 : 0) + 64, row * 64];
        ['#7d7048', '#2c4147', '#34494e', '#5f5d45', '#30454a', '#293d43'].forEach((c, k) => {
          ctx.beginPath();
          ctx.arc(cx, cy, 66 - [0, 3, 15, 30, 32, 46][k], 0, Math.PI * 2);
          ctx.fillStyle = c;
          ctx.fill();
        });
      }
    }
  }, 9);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(SIDE * 2 + 0.4, SIDE * 2 + 0.4), new THREE.MeshStandardMaterial({ map: tiles, roughness: 0.52, metalness: 0.08, envMapIntensity: 1.2 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  root.add(floor);

  // parapetto con pilastrini e corrimano d'ottone
  for (const [turn, sx, sz] of [[0, 0, -SIDE], [0, 0, SIDE], [1, -SIDE, 0], [1, SIDE, 0]]) {
    const bar = (m, h, t, y) => box(m, turn ? t : SIDE * 2 + 0.4, h, turn ? SIDE * 2 + 0.4 : t, sx, y, sz);
    bar(stone, 0.78, 0.24, 0.39);
    bar(coping, 0.07, 0.36, 0.81);
    bar(brass, 0.035, 0.035, 1.12);
    for (let i = -4; i <= 4; i++) {
      const at = i * SIDE / 4;
      const [x, z] = turn ? [sx, at] : [at, sz];
      box(stone, 0.34, 0.86, 0.34, x, 0.43, z);
      box(coping, 0.4, 0.06, 0.4, x, 0.88, z);
      box(brass, 0.03, 0.26, 0.03, x, 1.02, z);
    }
  }

  // traliccio che regge la lampada del tavolo
  for (const x of [-5.7, 5.7]) box(iron, 0.12, 5.3, 0.12, x, 2.65, 0);
  box(iron, 11.5, 0.09, 0.09, 0, 5.26, 0);
  box(iron, 11.5, 0.05, 0.05, 0, 5.0, 0);
  for (let i = 0; i < 16; i++) {
    const strut = new THREE.BoxGeometry(0.03, 0.44, 0.03);
    strut.rotateZ(i % 2 ? 0.95 : -0.95);
    put(strut, iron, -5.35 + i * 0.713, 5.13, 0);
  }

  // l'insegna gigante sul tetto, con la sua impalcatura
  const sign = canvasTexture(1024, 288, (ctx, w, h) => {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '230px Limelight, Georgia, serif';
    ctx.shadowColor = '#ff1f38';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#ff2c44';
    for (const blur of [48, 22]) {
      ctx.shadowBlur = blur;
      ctx.lineWidth = 9;
      ctx.strokeText('DUBITO!', w / 2, h / 2 + 8, w - 90);
    }
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffe7c2';
    ctx.fillText('DUBITO!', w / 2, h / 2 + 8, w - 90);
  });
  const signMat = new THREE.MeshBasicMaterial({ map: sign, color: new THREE.Color(1.5, 1.4, 1.35), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const letters = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 2.08), signMat);
  letters.position.set(0, 2.82, -6.9);
  root.add(letters);
  for (const y of [1.75, 3.9]) box(iron, 7.2, 0.07, 0.07, 0, y, -7.05);
  for (let i = 0; i < 7; i++) {
    const x = -3.45 + i * 1.15;
    box(iron, 0.06, 4.2, 0.06, x, 2.1, -7.05);
    if (i === 6) continue;
    const brace = new THREE.BoxGeometry(0.035, 2.3, 0.035);
    brace.rotateZ(i % 2 ? 0.52 : -0.52);
    put(brace, iron, x + 0.575, 2.82, -7.1);
  }

  // cabina delle scale: da qui si torna al bar
  box(stone, 2.7, 2.9, 1.5, 0, 1.45, SIDE - 0.55);
  box(coping, 3.0, 0.1, 1.8, 0, 2.93, SIDE - 0.55);

  // serbatoio dell'acqua sul palazzo accanto
  for (const [x, z, s] of [[-10.5, -8.6, 1], [11.6, 7.4, 1.15]]) {
    put(new THREE.CylinderGeometry(1.15 * s, 1.2 * s, 2.0 * s, 18), wood, x, 3.1 * s, z);
    put(new THREE.ConeGeometry(1.35 * s, 0.85 * s, 18), iron, x, 4.5 * s, z);
    for (const a of [0.8, 2.4, 3.9, 5.5]) put(new THREE.CylinderGeometry(0.05, 0.05, 8, 5), iron, x + Math.cos(a) * 0.95 * s, -1.9, z + Math.sin(a) * 0.95 * s);
    for (const y of [2.5, 3.1, 3.7]) put(new THREE.TorusGeometry(1.2 * s, 0.025, 5, 22).rotateX(Math.PI / 2), iron, x, y * s, z);
  }

  // palme in vaso agli angoli e ai lati
  const leaves = [];
  const trunks = [];
  for (const [x, z, s] of [[-5.45, -5.4, 1.35], [5.45, -5.4, 1.35], [-5.45, 5.4, 1.25], [5.45, 5.4, 1.25], [-5.5, -0.75, 0.95], [5.5, 0.75, 0.95], [-2.1, 5.65, 0.9], [2.1, 5.65, 0.9]]) {
    box(stone, 0.58, 0.5, 0.58, x, 0.25, z);
    box(brass, 0.62, 0.05, 0.62, x, 0.5, z);
    box(brass, 0.6, 0.03, 0.6, x, 0.08, z);
    palm(leaves, trunks, x, z, s, rnd);
  }
  for (const g of trunks) put(g, wood);
  root.add(new THREE.Mesh(mergeGeometries(leaves), new THREE.MeshStandardMaterial({ color: 0x3f7a4c, roughness: 0.62, side: THREE.DoubleSide })));

  for (const [material, list] of parts) {
    const mesh = new THREE.Mesh(mergeGeometries(list), material);
    mesh.receiveShadow = true;
    root.add(mesh);
  }

  // fili di lampadine dal traliccio agli angoli e all'insegna
  const bulbs = [];
  const wires = [];
  for (const [from, to] of [
    [[-5.7, 5.2, 0], [-3.45, 4.2, -7.0]], [[5.7, 5.2, 0], [3.45, 4.2, -7.0]], [[-2.6, 5.2, 0], [-1.15, 4.2, -7.0]], [[2.6, 5.2, 0], [1.15, 4.2, -7.0]],
    [[-5.7, 5.2, 0], [-1.35, 2.98, SIDE - 1.3]], [[5.7, 5.2, 0], [1.35, 2.98, SIDE - 1.3]]
  ]) {
    const [a, b] = [new THREE.Vector3(...from), new THREE.Vector3(...to)];
    const n = Math.round(a.distanceTo(b) / 0.58);
    let last = null;
    for (let i = 0; i <= n; i++) {
      const p = a.clone().lerp(b, i / n);
      p.y -= Math.sin((i / n) * Math.PI) * 0.62;
      if (last) wires.push(last, p);
      last = p;
      if (i && i < n) bulbs.push(p.clone().setY(p.y - 0.07));
    }
  }
  root.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(wires), new THREE.LineBasicMaterial({ color: 0x141414 })));
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.7, 0.8), fog: false }), bulbs.length);
  bulbs.forEach((p, i) => lamps.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p)));
  root.add(lamps);
  // lampioncini sul parapetto
  const globes = [[-SIDE, -SIDE], [SIDE, -SIDE], [-SIDE, SIDE], [SIDE, SIDE], [-SIDE, 0], [SIDE, 0]].map(([x, z]) => new THREE.Vector3(x, 1.32, z));
  const globe = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 14, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.35, 0.85) }), globes.length);
  globes.forEach((p, i) => globe.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p)));
  root.add(globe);

  const halo = (points, size, opacity, color = 0xffb75e) => {
    const mat = new THREE.PointsMaterial({ map: glowTexture, color, size, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    const cloud = new THREE.Points(new THREE.BufferGeometry().setFromPoints(points), mat);
    root.add(cloud);
    return mat;
  };
  const glow = halo(bulbs, 0.55, 0.5);
  halo(globes, 1.5, 0.42);
  const moonGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture, color: 0xbfd0ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  moonGlow.position.copy(moon.position).multiplyScalar(1.04);
  moonGlow.scale.set(13, 13, 1);
  sky.add(moonGlow);
  const signGlow = halo([new THREE.Vector3(-2, 2.8, -7.2), new THREE.Vector3(0, 2.8, -7.2), new THREE.Vector3(2, 2.8, -7.2)], 5.2, 0.24, 0xff2f45);

  const place = (name, x, y, z, ry = 0) => {
    const prop = cloneBlenderProp(name);
    if (!prop) return;
    prop.position.set(x, y, z);
    prop.rotation.y = ry;
    root.add(prop);
  };
  place('speakeasy_bar_counter', 0, 0, -4.75);
  for (const x of [-2, -1.35, 1.95, 2.6]) place('bar_stool', x, 0, -3.95);
  place('speakeasy_booth', -5.3, 0, -2.75, Math.PI / 2 - 0.12);
  place('speakeasy_booth', 5.3, 0, -2.75, -Math.PI / 2 + 0.12);
  place('speakeasy_booth', -5.3, 0, 2.6, Math.PI / 2 + 0.12);
  place('speakeasy_booth', 5.3, 0, 2.9, -Math.PI / 2 - 0.12);
  for (const [x, z] of [[-4.35, -2.6], [4.35, -2.6], [-4.35, 2.55]]) {
    place('side_table', x, 0, z);
    place('whiskey_glass', x + 0.13, 0.62, z + 0.1);
  }
  place('oak_barrel', 4.5, 0, 4.7);
  place('vintage_gramophone', 4.5, 0.9, 4.7, Math.PI + 0.7);
  place('speakeasy_door', 0, 0, SIDE - 1.33, Math.PI);

  const barman = new Regular('gufo', 'barman');
  barman.root.position.set(1.05, 0, -5.32);
  const client = new Regular('coccodrillo', 'cliente');
  client.root.position.set(-1.35, 0.27, -3.82);
  client.root.rotation.y = Math.PI - 0.95;
  root.add(barman.root, client.root);

  root.updateMatrixWorld(true);
  return {
    root,
    regulars: [barman, client],
    // l'insegna ronza e ogni tanto perde un colpo
    update(elapsed, eye) {
      sky.position.copy(eye); // il cielo sta sempre alla stessa distanza
      const buzz = Math.sin(elapsed * 31) > 0.985 ? 0.45 : 1;
      signMat.color.setRGB(1.5 * buzz, 1.4 * buzz, 1.35 * buzz);
      signGlow.opacity = 0.24 * buzz;
      glow.opacity = 0.46 + Math.sin(elapsed * 1.7) * 0.05;
      return buzz;
    }
  };
}
