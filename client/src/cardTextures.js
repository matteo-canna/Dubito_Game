import * as THREE from 'three';

const cardCache = new Map();

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d') };
}

function addParchmentNoise(ctx, w, h, alpha = 0.08) {
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * w;
    const y = Math.random() * h;
    const r = Math.random() * 2.2;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(60,35,15,${alpha})` : `rgba(255,245,220,${alpha * 0.7})`;
    ctx.fillRect(x, y, r, r);
  }
}

// Convert a grayscale height canvas into a tangent-space Normal Map (zero external files!)
function heightCanvasToNormalTexture(heightCanvas, strength = 2.0, repeat = 1) {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d');
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const { canvas: dstCanvas, ctx: dstCtx } = makeCanvas(w, h);
  const dstImg = dstCtx.createImageData(w, h);
  const dst = dstImg.data;

  const sample = (x, y) => {
    const cx = (x + w) % w;
    const cy = (y + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
      const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((-dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  dstCtx.putImageData(dstImg, 0, 0);

  const tex = new THREE.CanvasTexture(dstCanvas);
  if (repeat > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  return tex;
}

export function getCardBackTexture() {
  if (cardCache.has('BACK')) return cardCache.get('BACK');
  const { canvas, ctx } = makeCanvas(512, 720);

  const grad = ctx.createRadialGradient(256, 360, 40, 256, 360, 420);
  grad.addColorStop(0, '#5e1414');
  grad.addColorStop(1, '#1d0707');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 720);

  addParchmentNoise(ctx, 512, 720, 0.1);

  ctx.strokeStyle = '#d4a054';
  ctx.lineWidth = 14;
  ctx.strokeRect(22, 22, 468, 676);

  ctx.strokeStyle = 'rgba(212,160,84,0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(42, 42, 428, 636);

  ctx.strokeStyle = 'rgba(212,160,84,0.14)';
  ctx.lineWidth = 2;
  for (let i = -720; i < 720; i += 36) {
    ctx.beginPath();
    ctx.moveTo(i, 44);
    ctx.lineTo(i + 640, 676);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 640, 44);
    ctx.lineTo(i, 676);
    ctx.stroke();
  }

  ctx.fillStyle = '#180707';
  ctx.beginPath();
  ctx.arc(256, 360, 96, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e0a958';
  ctx.lineWidth = 6;
  ctx.stroke();

  ctx.fillStyle = '#e0a958';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Dubito!', 256, 356, 158);
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillStyle = '#ef4444';
  ctx.fillText('♦', 256, 404);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cardCache.set('BACK', tex);
  return tex;
}

export function getCardFaceTexture(type) {
  if (cardCache.has(type)) return cardCache.get(type);
  const { canvas, ctx } = makeCanvas(512, 720);

  const isDevil = type === 'DEVIL';
  const isJoker = type === 'JOKER';

  if (isDevil) {
    const g = ctx.createRadialGradient(256, 360, 30, 256, 360, 420);
    g.addColorStop(0, '#520808');
    g.addColorStop(1, '#120303');
    ctx.fillStyle = g;
  } else if (isJoker) {
    const g = ctx.createRadialGradient(256, 360, 30, 256, 360, 420);
    g.addColorStop(0, '#2e1645');
    g.addColorStop(1, '#11091c');
    ctx.fillStyle = g;
  } else {
    const g = ctx.createRadialGradient(256, 360, 50, 256, 360, 460);
    g.addColorStop(0, '#efe0c0');
    g.addColorStop(0.75, '#d5bd91');
    g.addColorStop(1, '#ae9264');
    ctx.fillStyle = g;
  }
  ctx.fillRect(0, 0, 512, 720);
  addParchmentNoise(ctx, 512, 720, isDevil ? 0.14 : 0.11);

  // Subtle aged thumb smudge near corners for worn pub deck realism
  if (!isDevil && !isJoker) {
    const smudge = ctx.createRadialGradient(420, 620, 10, 420, 620, 110);
    smudge.addColorStop(0, 'rgba(82,52,24,0.18)');
    smudge.addColorStop(1, 'rgba(82,52,24,0)');
    ctx.fillStyle = smudge;
    ctx.fillRect(280, 480, 232, 240);
  }

  const frameColor = isDevil ? '#ef4444' : isJoker ? '#c084fc' : '#2a1d14';
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 12;
  ctx.strokeRect(24, 24, 464, 672);

  ctx.strokeStyle = isDevil ? 'rgba(239,68,68,0.45)' : isJoker ? 'rgba(192,132,252,0.45)' : 'rgba(130,85,35,0.45)';
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, 428, 636);

  const config = {
    ACE: { corner: 'A', emblem: '♠', label: 'ASSO', color: '#1b1614', accent: '#991b1b' },
    KING: { corner: 'K', emblem: '♚', label: 'RE', color: '#8f1d1d', accent: '#b45309' },
    QUEEN: { corner: 'Q', emblem: '♛', label: 'REGINA', color: '#991b1b', accent: '#be185d' },
    JOKER: { corner: '★', emblem: '🃏', label: 'JOLLY', color: '#e9d5ff', accent: '#a855f7' },
    DEVIL: { corner: 'Ψ', emblem: '☠', label: 'DIAVOLO', color: '#fca5a5', accent: '#dc2626' }
  }[type] || { corner: '?', emblem: '?', label: type, color: '#111', accent: '#333' };

  ctx.fillStyle = config.color;
  ctx.font = 'bold 80px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(config.corner, 56, 52);

  ctx.save();
  ctx.translate(512 - 56, 720 - 52);
  ctx.rotate(Math.PI);
  ctx.fillText(config.corner, 0, 0);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = config.accent;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(256, 330, 128, 0, Math.PI * 2);
  ctx.stroke();

  if (isDevil) {
    ctx.fillStyle = 'rgba(220,38,38,0.22)';
    ctx.fill();
  } else if (isJoker) {
    ctx.fillStyle = 'rgba(168,85,247,0.2)';
    ctx.fill();
  }

  ctx.fillStyle = config.color;
  ctx.font = '155px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(config.emblem, 256, 338);
  ctx.restore();

  ctx.fillStyle = config.accent;
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(config.label, 256, 520);

  if (isJoker) {
    ctx.fillStyle = 'rgba(233,213,255,0.85)';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText('VALE COME QUALSIASI CARTA', 256, 566);
  } else if (isDevil) {
    ctx.fillStyle = '#fecaca';
    ctx.font = 'bold 21px sans-serif';
    ctx.fillText('GIOCA DA SOLA • TRAPPOLA MORTALE', 256, 566);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cardCache.set(type, tex);
  return tex;
}

// Rich PBR Green Baize Felt with whiskey glass rings, burns, wear, Normal + Roughness maps
export function createFeltMaps() {
  const size = 512;
  const { canvas: albedoCanvas, ctx } = makeCanvas(size, size);
  const { canvas: heightCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(size, size);

  const g = ctx.createRadialGradient(256, 256, 18, 256, 256, 265);
  g.addColorStop(0, '#19452f');
  g.addColorStop(0.55, '#103121');
  g.addColorStop(0.86, '#0a2015');
  g.addColorStop(1, '#06130c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#dcdcdc'; // High roughness baize cloth
  rCtx.fillRect(0, 0, size, size);

  // Woven baize micro-grain
  for (let i = 0; i < 12000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const bright = Math.random() > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.075)';
    ctx.fillRect(x, y, 2, 2);

    const hv = bright ? 155 : 100;
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  // Whiskey glass wet ring stains (darker albedo + lower roughness = subtle wet sheen!)
  const stains = [
    [135, 160, 22],
    [378, 175, 20],
    [350, 355, 23],
    [172, 368, 19]
  ];
  for (const [sx, sy, sr] of stains) {
    ctx.strokeStyle = 'rgba(20, 14, 8, 0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.stroke();

    rCtx.strokeStyle = 'rgb(115, 115, 115)';
    rCtx.lineWidth = 5;
    rCtx.beginPath();
    rCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    rCtx.stroke();
  }

  // Subtle cigarette burn mark
  const burn = ctx.createRadialGradient(318, 212, 1, 318, 212, 9);
  burn.addColorStop(0, 'rgba(12,8,5,0.75)');
  burn.addColorStop(0.5, 'rgba(42,26,12,0.4)');
  burn.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = burn;
  ctx.fillRect(306, 200, 24, 24);

  // Ornate faded gold betting rings + subtle vintage "DUBITO!" center crest
  ctx.strokeStyle = 'rgba(218, 168, 92, 0.38)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 256, 186, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(218, 168, 92, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(256, 256, 176, 0, Math.PI * 2);
  ctx.stroke();

  // Art Deco corner tick marks on outer ring
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 170, 256 + Math.sin(a) * 170);
    ctx.lineTo(256 + Math.cos(a) * 192, 256 + Math.sin(a) * 192);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(218, 168, 92, 0.28)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(256, 256, 86, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(224, 178, 102, 0.16)';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DUBITO!', 256, 252);
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText('♠  ♦  ♣  ♥', 256, 282);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.4, 1);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);

  return { map, normalMap, roughnessMap };
}

// Rich PBR Aged Hardwood Floor Planks with board tone variation, knots, scratches, Normal + Roughness maps
export function createWoodMaps(repeat = 5) {
  const size = 512;
  const { canvas: albedoCanvas, ctx } = makeCanvas(size, size);
  const { canvas: heightCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(size, size);

  ctx.fillStyle = '#1d100a';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, size, size);

  const plankH = 64;
  for (let row = 0; row < size / plankH; row++) {
    const py = row * plankH;
    const plankShift = (row % 2) * 240 + (row % 3) * 85;
    const toneOffset = ((row * 37) % 18) - 9;
    const roughBase = 108 + ((row * 29) % 44);

    for (let y = py; y < py + plankH; y += 2) {
      const ly = y - py;
      const wave =
        Math.sin((y + plankShift) * 0.09) * 8 +
        Math.sin(y * 0.31 + row) * 4 +
        (Math.random() - 0.5) * 6;
      const base = Math.max(12, 24 + toneOffset + wave * 0.72);
      ctx.fillStyle = `rgb(${Math.round(base + 22)}, ${Math.round(base + 7)}, ${Math.round(Math.max(4, base - 4))})`;
      ctx.fillRect(0, y, size, 2);

      const hv = Math.max(0, Math.min(255, Math.round(128 + wave * 3.8)));
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(0, y, size, 2);

      // Subtle glossy wear along plank center, rougher at seams
      const edgeWear = Math.abs(ly - plankH * 0.5) / (plankH * 0.5);
      const rv = Math.max(58, Math.min(230, Math.round(roughBase + edgeWear * 42 - wave * 2.1)));
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(0, y, size, 2);
    }

    // Horizontal plank groove
    ctx.fillStyle = 'rgba(4, 2, 1, 0.86)';
    ctx.fillRect(0, py, size, 3);
    hCtx.fillStyle = 'rgb(14, 14, 14)';
    hCtx.fillRect(0, py, size, 3);
    rCtx.fillStyle = 'rgb(245, 245, 245)';
    rCtx.fillRect(0, py, size, 3);

    // Vertical end-butt joint + aged iron nail heads
    const jx = (plankShift + 110) % size;
    ctx.fillStyle = 'rgba(5, 2, 1, 0.82)';
    ctx.fillRect(jx, py, 3, plankH);
    hCtx.fillStyle = 'rgb(18, 18, 18)';
    hCtx.fillRect(jx, py, 3, plankH);
    for (const ny of [py + 14, py + plankH - 14]) {
      ctx.fillStyle = 'rgba(10, 8, 7, 0.85)';
      ctx.beginPath();
      ctx.arc((jx + 10) % size, ny, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle boot scuffs & floor scratches
  for (let i = 0; i < 48; i++) {
    const sx = Math.random() * size;
    const sy = Math.random() * size;
    const len = 14 + Math.random() * 44;
    const ang = (Math.random() - 0.5) * 0.35;
    ctx.strokeStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(145,102,68,0.10)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.6, repeat);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);

  return { map, normalMap, roughnessMap };
}

export function createNeonSignTexture() {
  const { canvas, ctx } = makeCanvas(1024, 256);
  ctx.fillStyle = '#080505';
  ctx.fillRect(0, 0, 1024, 256);

  ctx.strokeStyle = '#ff3b3b';
  ctx.lineWidth = 10;
  ctx.shadowColor = '#ef4444';
  ctx.shadowBlur = 32;
  ctx.strokeRect(20, 20, 984, 216);

  ctx.font = 'bold 120px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff3c4';
  ctx.shadowColor = '#f59e0b';
  ctx.shadowBlur = 38;
  ctx.fillText('DUBITO!', 512, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Soft translucent radial cloud for volumetric smoke billboards
export function createSmokeCloudTexture() {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  const puffs = [
    [128, 128, 110, 0.24],
    [98, 118, 72, 0.16],
    [156, 136, 76, 0.16],
    [124, 96, 64, 0.14]
  ];
  for (const [x, y, r, alpha] of puffs) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, `rgba(225, 215, 202, ${alpha})`);
    g.addColorStop(0.55, `rgba(190, 178, 165, ${alpha * 0.45})`);
    g.addColorStop(1, 'rgba(180, 170, 160, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Fake static Ambient Occlusion contact shadow disc (0.0 ms runtime cost!)
export function createContactShadowTexture() {
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  g.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
  g.addColorStop(0.55, 'rgba(0, 0, 0, 0.34)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(canvas);
}

// Vintage framed noir pub posters for the background walls
export function createNoirPosterTexture(variant = 0) {
  const { canvas, ctx } = makeCanvas(384, 512);
  const themes = [
    { bg: '#261a12', accent: '#d97706', title: 'OLD BOURBON', sub: 'DISTILLERIA 1924', icon: '🥃' },
    { bg: '#241214', accent: '#dc2626', title: 'DUBITO!', sub: 'NON FIDARTI DI NESSUNO', icon: '☠' },
    { bg: '#161b24', accent: '#e0a958', title: 'ULTIMO GIRO', sub: 'JAZZ CLUB SOTTERRANEO', icon: '♠' },
    { bg: '#1f1610', accent: '#b45309', title: 'CARTA DIAVOLO', sub: 'TRAPPOLA MORTALE', icon: 'Ψ' }
  ];
  const th = themes[variant % themes.length];

  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, 384, 512);
  addParchmentNoise(ctx, 384, 512, 0.11);

  ctx.strokeStyle = th.accent;
  ctx.lineWidth = 8;
  ctx.strokeRect(20, 20, 344, 472);
  ctx.lineWidth = 2;
  ctx.strokeRect(34, 34, 316, 444);

  ctx.fillStyle = th.accent;
  ctx.font = '128px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(th.icon, 192, 225);

  ctx.fillStyle = '#efe2c8';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(th.title, 192, 365);

  ctx.fillStyle = th.accent;
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(th.sub, 192, 412);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Weathered Underground Pub Exposed Brick Wall (Albedo + Normal + Roughness)
export function createBrickMaps(repeatX = 4, repeatY = 2) {
  const size = 512;
  const { canvas: albedoCanvas, ctx } = makeCanvas(size, size);
  const { canvas: heightCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(size, size);

  // Dark aged mortar base
  ctx.fillStyle = '#1b1411';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(40,40,40)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(235,235,235)';
  rCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const bh = size / rows;
  const bw = size / cols;
  const mortar = 5;

  for (let r = 0; r < rows; r++) {
    const offset = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const x = c * bw + offset + mortar * 0.5;
      const y = r * bh + mortar * 0.5;
      const w = bw - mortar;
      const h = bh - mortar;

      const tone = 30 + Math.floor(Math.random() * 24);
      const red = tone + 22 + Math.floor(Math.random() * 14);
      const green = tone + 1;
      const blue = Math.max(10, tone - 8);
      ctx.fillStyle = `rgb(${red},${green},${blue})`;
      ctx.fillRect(x, y, w, h);

      // Damp cellar soot/grime variation inside each brick
      ctx.fillStyle = Math.random() > 0.42 ? 'rgba(0,0,0,0.32)' : 'rgba(210,155,110,0.08)';
      ctx.fillRect(x + 2, y + 2, w - 4, h - 4);

      const hv = 175 + Math.floor(Math.random() * 45);
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x + 2, y + 2, w - 4, h - 4);

      const rv = 170 + Math.floor(Math.random() * 55);
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, w, h);
    }
  }

  // Fine brick grit
  for (let i = 0; i < 4500; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.fillStyle = Math.random() > 0.5 ? 'rgba(0,0,0,0.12)' : 'rgba(255,215,180,0.05)';
    ctx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 2.8, 1);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeatX, repeatY);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);

  return { map, normalMap, roughnessMap };
}

// Dark Worn Padded Leather (Albedo + Normal + Roughness) for poker table armrest
export function createLeatherMaps() {
  const size = 256;
  const { canvas: albedoCanvas, ctx } = makeCanvas(size, size);
  const { canvas: heightCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(size, size);

  ctx.fillStyle = '#2d1310';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = 'rgb(128,128,128)';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = 'rgb(108,108,108)'; // Glossy worn leather sheen
  rCtx.fillRect(0, 0, size, size);

  // Organic pebble leather cells
  for (let i = 0; i < 1800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 2 + Math.random() * 4;
    const shade = Math.random() > 0.5 ? 1 : -1;
    ctx.fillStyle = shade > 0 ? 'rgba(95,40,30,0.22)' : 'rgba(12,4,3,0.26)';
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();

    const hv = shade > 0 ? 168 : 92;
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.beginPath();
    hCtx.arc(x, y, rad, 0, Math.PI * 2);
    hCtx.fill();

    const rv = shade > 0 ? 92 : 148;
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, rad, rad);
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(8, 2);

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.9, 1);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(8, 2);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(8, 2);

  return { map, normalMap, roughnessMap };
}

// Vintage Bristle Pub Dartboard
export function createDartboardTexture() {
  const { canvas, ctx } = makeCanvas(512, 512);
  const cx = 256;
  const cy = 256;

  ctx.fillStyle = '#0e0c0a';
  ctx.beginPath();
  ctx.arc(cx, cy, 250, 0, Math.PI * 2);
  ctx.fill();

  const segs = 20;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2 - Math.PI / 2 - Math.PI / segs;
    const a1 = a0 + (Math.PI * 2) / segs;
    const even = i % 2 === 0;

    // Main pie wedge
    ctx.fillStyle = even ? '#141210' : '#dfd2b3';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 195, a0, a1);
    ctx.closePath();
    ctx.fill();

    // Double ring
    ctx.strokeStyle = even ? '#b91c1c' : '#15803d';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, 188, a0, a1);
    ctx.stroke();

    // Triple ring
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(cx, cy, 118, a0, a1);
    ctx.stroke();
  }

  // Bullseye
  ctx.fillStyle = '#15803d';
  ctx.beginPath();
  ctx.arc(cx, cy, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  ctx.arc(cx, cy, 13, 0, Math.PI * 2);
  ctx.fill();

  // Wire numbers
  const nums = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
  ctx.fillStyle = '#e7dac2';
  ctx.font = 'bold 22px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  nums.forEach((n, i) => {
    const a = (i / segs) * Math.PI * 2 - Math.PI / 2;
    ctx.fillText(String(n), cx + Math.cos(a) * 222, cy + Math.sin(a) * 222);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Smudged Foggy Antique Back-Bar Mirror
export function createMirrorTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#221c18');
  g.addColorStop(0.35, '#3b2e26');
  g.addColorStop(0.55, '#1e1917');
  g.addColorStop(0.8, '#362620');
  g.addColorStop(1, '#181412');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);

  // Dusty foggy streaks
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 256;
    const r = 18 + Math.random() * 44;
    const sm = ctx.createRadialGradient(x, y, 2, x, y, r);
    sm.addColorStop(0, 'rgba(210,185,155,0.09)');
    sm.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sm;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Hairline crack on corner
  ctx.strokeStyle = 'rgba(255,245,230,0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(430, 0);
  ctx.lineTo(458, 48);
  ctx.lineTo(492, 82);
  ctx.lineTo(512, 95);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSecondaryNeonTexture(text = 'OPEN • DRINKS', glowColor = '#38bdf8') {
  const { canvas, ctx } = makeCanvas(512, 160);
  ctx.fillStyle = '#07080a';
  ctx.fillRect(0, 0, 512, 160);

  ctx.strokeStyle = glowColor;
  ctx.lineWidth = 6;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 22;
  ctx.strokeRect(14, 14, 484, 132);

  ctx.font = 'bold 54px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#e0f2fe';
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 26;
  ctx.fillText(text, 256, 82);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


// Crisp Vintage Ivory / Gold 3D Dice Face Texture (1..6, with 1 styled as crimson/gold wildcard star!)
const dieFaceCache = new Map();
export function getDieFaceTexture(face, highlight = false) {
  const key = `${face}_${highlight ? 'hi' : 'std'}`;
  if (dieFaceCache.has(key)) return dieFaceCache.get(key);

  const { canvas, ctx } = makeCanvas(256, 256);
  const g = ctx.createRadialGradient(128, 128, 16, 128, 128, 160);
  if (highlight) {
    g.addColorStop(0, '#fef08a');
    g.addColorStop(1, '#d97706');
  } else {
    g.addColorStop(0, '#f5ebd6');
    g.addColorStop(1, '#cbb792');
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = highlight ? '#fff7d6' : '#5e4630';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 240, 240);

  const pips = {
    1: [[128, 128]],
    2: [[68, 68], [188, 188]],
    3: [[68, 68], [128, 128], [188, 188]],
    4: [[68, 68], [188, 68], [68, 188], [188, 188]],
    5: [[68, 68], [188, 68], [128, 128], [68, 188], [188, 188]],
    6: [[68, 64], [188, 64], [68, 128], [188, 128], [68, 192], [188, 192]]
  }[face] || [[128, 128]];

  if (face === 1) {
    // Wildcard crimson/gold emblem on face 1
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.arc(128, 128, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 42px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', 128, 130);
  } else {
    ctx.fillStyle = '#1a1410';
    for (const [px, py] of pips) {
      ctx.beginPath();
      ctx.arc(px, py, 21, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  dieFaceCache.set(key, tex);
  return tex;
}

// Procedural Painted Fur / Skin / Scars / Grime PBR Texture for each Blender Character!
const charTexCache = new Map();
export function getCharacterPaintedTexture(characterId) {
  if (charTexCache.has(characterId)) return charTexCache.get(characterId);
  const { canvas, ctx } = makeCanvas(512, 512);

  const styles = {
    scubby: { base: '#876243', dark: '#4a321e', light: '#b8916b', scars: '#7f1d1d', strokeLen: 16 },
    foxy: { base: '#a84222', dark: '#541b0b', light: '#e8b992', scars: '#3b0764', strokeLen: 20 },
    bristle: { base: '#cf918b', dark: '#8f5954', light: '#e8b9b4', scars: '#6b1c1c', strokeLen: 10 },
    toar: { base: '#2e2724', dark: '#14100f', light: '#594b45', scars: '#991b1b', strokeLen: 18 }
  };
  const st = styles[characterId] || styles.scubby;

  ctx.fillStyle = st.base;
  ctx.fillRect(0, 0, 512, 512);

  // Organic layered fur/skin brushstrokes
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    ctx.strokeStyle = Math.random() > 0.45 ? st.dark : st.light;
    ctx.globalAlpha = 0.16 + Math.random() * 0.14;
    ctx.lineWidth = 1.5 + Math.random() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 6, y + st.strokeLen);
    ctx.stroke();
  }

  // Character-specific painted grit: scars, tattoos, butcher smudges
  ctx.globalAlpha = 0.45;
  ctx.strokeStyle = st.scars;
  ctx.lineWidth = 4;
  for (let s = 0; s < 5; s++) {
    const sx = 60 + Math.random() * 380;
    const sy = 60 + Math.random() * 380;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + 32, sy + 44);
    ctx.stroke();
  }
  ctx.globalAlpha = 1.0;

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  charTexCache.set(characterId, tex);
  return tex;
}

// Ornate Worn Speakeasy Persian Rug under the main table (0.0ms runtime cost, huge warmth!)
export function createRugTexture() {
  const { canvas, ctx } = makeCanvas(512, 512);
  ctx.fillStyle = '#321010';
  ctx.fillRect(0, 0, 512, 512);

  // Outer ornate borders
  const borders = [
    [12, '#7c5324', 10],
    [28, '#1a1210', 18],
    [46, '#b07b38', 5],
    [62, '#4a1515', 14],
    [82, '#c8964b', 4]
  ];
  for (const [inset, col, lw] of borders) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.strokeRect(inset, inset, 512 - inset * 2, 512 - inset * 2);
  }

  // Geometric diamond motifs along border
  ctx.fillStyle = 'rgba(214, 165, 92, 0.55)';
  for (let i = 36; i <= 476; i += 32) {
    for (const [x, y] of [[i, 28], [i, 484], [28, i], [484, i]]) {
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.lineTo(x + 6, y);
      ctx.lineTo(x, y + 6);
      ctx.lineTo(x - 6, y);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Center medallion
  const med = ctx.createRadialGradient(256, 256, 18, 256, 256, 155);
  med.addColorStop(0, '#4f1818');
  med.addColorStop(0.65, '#2b0f10');
  med.addColorStop(1, '#321010');
  ctx.fillStyle = med;
  ctx.beginPath();
  ctx.arc(256, 256, 148, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(208, 158, 86, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 256, 134, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(208, 158, 86, 0.25)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(256 + Math.cos(a) * 35, 256 + Math.sin(a) * 35);
    ctx.lineTo(256 + Math.cos(a) * 130, 256 + Math.sin(a) * 130);
    ctx.stroke();
  }

  // Subtle dust/wear grain
  addParchmentNoise(ctx, 512, 512, 0.14);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Vintage Chalkboard Bar Menu & House Rules
export function createChalkboardTexture() {
  const { canvas, ctx } = makeCanvas(512, 384);
  ctx.fillStyle = '#121514';
  ctx.fillRect(0, 0, 512, 384);

  // Subtle chalk dust smudge
  for (let i = 0; i < 24; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 384;
    const g = ctx.createRadialGradient(x, y, 4, x, y, 48);
    g.addColorStop(0, 'rgba(220,230,225,0.045)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - 48, y - 48, 96, 96);
  }

  ctx.strokeStyle = 'rgba(235, 226, 204, 0.45)';
  ctx.lineWidth = 4;
  ctx.strokeRect(16, 16, 480, 352);

  ctx.fillStyle = '#f2d388';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('— REGOLE DI DUBITO! —', 256, 62);

  ctx.fillStyle = '#e6e2d8';
  ctx.font = '22px Georgia, serif';
  ctx.textAlign = 'left';
  const lines = [
    '• BOURBON RISERVA 1924 .......... 4$',
    '• VELENO DELLA CASA ............. GRATIS',
    '• 1) GIOCA DA 1 A 3 CARTE COPERTE',
    '• 2) MENTI CON FACCIA DI BRONZO',
    '• 3) SE CHIAMI "DUBITO!" E SBAGLI...',
    '     ...TOCCA AL TUO REVOLVER.'
  ];
  lines.forEach((line, i) => {
    ctx.fillStyle = i < 2 ? '#e8c488' : '#dcd8ce';
    ctx.fillText(line, 38, 122 + i * 40);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Fine procedural organic micro-bump map for character fur / wool cloth (clean, zero weird stripes!)
let sharedOrganicBump = null;
export function getOrganicMicroBumpMap() {
  if (sharedOrganicBump) return sharedOrganicBump;
  const size = 256;
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6000; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const v = 90 + Math.floor(Math.random() * 80);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(x, y, 2, 4);
  }
  const tex = heightCanvasToNormalTexture(hCanvas, 1.35, 4);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 4);
  sharedOrganicBump = tex;
  return tex;
}

// =========================================================================
// SHARED PHOTOREALISTIC PBR SURFACE MAPS FOR ALL 38 BLENDER .GLB ASSETS
// (Shared in VRAM = 0 extra draw calls, massive visual realism upgrade!)
// =========================================================================
let sharedWoodPbr = null;
export function getRichWoodPbrMaps() {
  if (sharedWoodPbr) return sharedWoodPbr;
  const size = 512;
  const { canvas: aC, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size, size);

  // Neutral-warm multiply albedo so each GLB material keeps its own mahogany/walnut/oak tint while gaining deep grain!
  aCtx.fillStyle = '#d4c4b4';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#909090';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    const grain =
      Math.sin(y * 0.085) * 18 +
      Math.sin(y * 0.24 + Math.cos(y * 0.025) * 3.5) * 11 +
      (Math.random() - 0.5) * 9;
    const v = Math.max(125, Math.min(248, Math.round(205 + grain)));
    aCtx.fillStyle = `rgb(${v}, ${Math.round(v * 0.94)}, ${Math.round(v * 0.87)})`;
    aCtx.fillRect(0, y, size, 2);

    const hv = Math.max(15, Math.min(245, Math.round(128 + grain * 2.6)));
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(0, y, size, 2);

    const rv = Math.max(60, Math.min(220, Math.round(135 - grain * 1.9)));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 2);
  }

  // Organic wood knots & subtle polish wear streaks
  for (let k = 0; k < 5; k++) {
    const kx = 60 + Math.random() * (size - 120);
    const ky = 40 + Math.random() * (size - 80);
    const kr = 12 + Math.random() * 18;
    const kg = aCtx.createRadialGradient(kx, ky, 2, kx, ky, kr);
    kg.addColorStop(0, 'rgba(60, 35, 18, 0.55)');
    kg.addColorStop(0.6, 'rgba(95, 62, 34, 0.25)');
    kg.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = kg;
    aCtx.beginPath();
    aCtx.ellipse(kx, ky, kr * 2.1, kr * 0.85, 0, 0, Math.PI * 2);
    aCtx.fill();
  }

  const map = new THREE.CanvasTexture(aC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(hC, 2.2, 2);
  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);

  sharedWoodPbr = { map, normalMap, roughnessMap };
  return sharedWoodPbr;
}

let sharedLeatherPbr = null;
export function getWornLeatherPbrMaps() {
  if (sharedLeatherPbr) return sharedLeatherPbr;
  const size = 256;
  const { canvas: aC, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size, size);

  aCtx.fillStyle = '#cfcac4';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#787878';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#a0a0a0';
  rCtx.fillRect(0, 0, size, size);

  // Pebbled leather pores & aged sheen variation
  for (let i = 0; i < 3600; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 1.4 + Math.random() * 2.4;
    const bright = Math.random() > 0.45;
    aCtx.fillStyle = bright ? 'rgba(255,248,238,0.12)' : 'rgba(20,12,8,0.18)';
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const hv = bright ? 168 : 92;
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.beginPath();
    hCtx.arc(x, y, r, 0, Math.PI * 2);
    hCtx.fill();

    const rv = bright ? 112 : 185;
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(x, y, 3, 3);
  }

  // Fine leather creases
  for (let c = 0; c < 36; c++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const ang = Math.random() * Math.PI;
    const len = 18 + Math.random() * 34;
    aCtx.strokeStyle = 'rgba(18, 10, 6, 0.20)';
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    aCtx.stroke();
    hCtx.strokeStyle = 'rgb(52,52,52)';
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    hCtx.stroke();
  }

  const map = new THREE.CanvasTexture(aC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);

  const normalMap = heightCanvasToNormalTexture(hC, 1.9, 3);
  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);

  sharedLeatherPbr = { map, normalMap, roughnessMap };
  return sharedLeatherPbr;
}

let sharedMetalPbr = null;
export function getBrushedMetalPbrMaps() {
  if (sharedMetalPbr) return sharedMetalPbr;
  const size = 256;
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, size, size);

  // Fine horizontal brushed metal streaks + tarnished patina blotches
  for (let y = 0; y < size; y++) {
    const v = 112 + Math.floor(Math.random() * 34);
    hCtx.fillStyle = `rgb(${v},${v},${v})`;
    hCtx.fillRect(0, y, size, 1);

    const rv = 70 + Math.floor(Math.random() * 68);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const rad = 8 + Math.random() * 24;
    const g = rCtx.createRadialGradient(x, y, 2, x, y, rad);
    g.addColorStop(0, 'rgba(210,210,210,0.45)');
    g.addColorStop(1, 'rgba(100,100,100,0)');
    rCtx.fillStyle = g;
    rCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  const normalMap = heightCanvasToNormalTexture(hC, 1.25, 2);
  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);

  sharedMetalPbr = { normalMap, roughnessMap };
  return sharedMetalPbr;
}

let sharedSoftGlow = null;
export function createSoftGlowTexture() {
  if (sharedSoftGlow) return sharedSoftGlow;
  const { canvas, ctx } = makeCanvas(128, 128);
  const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  g.addColorStop(0, 'rgba(255, 232, 185, 0.92)');
  g.addColorStop(0.28, 'rgba(255, 186, 98, 0.44)');
  g.addColorStop(0.65, 'rgba(220, 118, 42, 0.12)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  sharedSoftGlow = tex;
  return tex;
}
