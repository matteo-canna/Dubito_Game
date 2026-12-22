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

// Deterministic fast 2D hash & smooth value noise for authentic organic wood grain, brick pitting & patina
function hash2(ix, iy, seed = 1337) {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise2D(x, y, seed = 1337) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm2D(x, y, seed = 1337, octaves = 3) {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    val += smoothNoise2D(x * freq, y * freq, seed + o * 97) * amp;
    norm += amp;
    amp *= 0.5;
    freq *= 2.02;
  }
  return val / norm;
}

// Convert a grayscale height canvas into a crisp 3x3 Sobel tangent-space Normal Map (zero external files!)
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
      // 3x3 Sobel gradient for crisp bevels & smooth organic relief
      const tl = sample(x - 1, y - 1);
      const t  = sample(x,     y - 1);
      const tr = sample(x + 1, y - 1);
      const l  = sample(x - 1, y);
      const r  = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b  = sample(x,     y + 1);
      const br = sample(x + 1, y + 1);

      const dx = ((tr + 2 * r + br) - (tl + 2 * l + bl)) * 0.25 * strength;
      const dy = ((bl + 2 * b + br) - (tl + 2 * t + tr)) * 0.25 * strength;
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
  tex.anisotropy = 4;
  if (repeat > 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat, repeat);
  }
  return tex;
}

// Shared satin linen-embossed casino cardstock normal map (zero extra draw calls!)
let sharedCardLinenNormal = null;
export function getCardLinenNormalMap() {
  if (sharedCardLinenNormal) return sharedCardLinenNormal;
  const size = 256;
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const weave = ((x + y) % 8 === 0) ? 168 : 96;
      hCtx.fillStyle = `rgb(${weave},${weave},${weave})`;
      hCtx.fillRect(x, y, 2, 2);
    }
  }
  sharedCardLinenNormal = heightCanvasToNormalTexture(hC, 0.85, 2);
  return sharedCardLinenNormal;
}

export function getCardBackTexture() {
  if (cardCache.has('BACK')) return cardCache.get('BACK');
  const { canvas, ctx } = makeCanvas(512, 720);

  // Warm cream card outer margin + deep crimson Art Deco back
  ctx.fillStyle = '#e8dac0';
  ctx.fillRect(0, 0, 512, 720);

  const grad = ctx.createRadialGradient(256, 360, 36, 256, 360, 410);
  grad.addColorStop(0, '#6a1516');
  grad.addColorStop(0.65, '#3b0b0c');
  grad.addColorStop(1, '#1c0506');
  ctx.fillStyle = grad;
  ctx.fillRect(18, 18, 476, 684);

  addParchmentNoise(ctx, 512, 720, 0.09);

  // Double engraved antique gold border + Art Deco stepped corners
  ctx.strokeStyle = '#dca955';
  ctx.lineWidth = 7;
  ctx.strokeRect(26, 26, 460, 668);
  ctx.strokeStyle = 'rgba(220,169,85,0.58)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(40, 40, 432, 640);

  for (const [cx, cy] of [[40, 40], [472, 40], [40, 680], [472, 680]]) {
    ctx.fillStyle = '#dca955';
    ctx.fillRect(cx - 10, cy - 10, 20, 20);
    ctx.fillStyle = '#240708';
    ctx.fillRect(cx - 5, cy - 5, 10, 10);
  }

  // Intricate guilloché diamond lattice
  ctx.save();
  ctx.beginPath();
  ctx.rect(44, 44, 424, 632);
  ctx.clip();
  ctx.strokeStyle = 'rgba(220,169,85,0.18)';
  ctx.lineWidth = 1.6;
  for (let i = -720; i < 720; i += 28) {
    ctx.beginPath();
    ctx.moveTo(i, 44);
    ctx.lineTo(i + 640, 676);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + 640, 44);
    ctx.lineTo(i, 676);
    ctx.stroke();
  }
  ctx.restore();

  // Ornate central Art Deco oval crest
  ctx.fillStyle = '#180506';
  ctx.beginPath();
  ctx.ellipse(256, 360, 106, 134, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e4b360';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(228,179,96,0.48)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(256, 360, 94, 122, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#ecc06e';
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('Dubito!', 256, 352, 162);
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillStyle = 'rgba(236, 192, 110, 0.85)';
  ctx.fillText('♠  1924  ♠', 256, 404);
  ctx.fillStyle = '#ef4444';
  ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText('♦', 256, 304);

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

  // Aged patina vignette along the card edges for authentic 1924 candle-lit casino stock
  if (!isDevil && !isJoker) {
    const edgeVig = ctx.createRadialGradient(256, 360, 175, 256, 360, 420);
    edgeVig.addColorStop(0, 'rgba(65,40,18,0)');
    edgeVig.addColorStop(1, 'rgba(65,40,18,0.22)');
    ctx.fillStyle = edgeVig;
    ctx.fillRect(0, 0, 512, 720);

    const smudge = ctx.createRadialGradient(420, 620, 10, 420, 620, 115);
    smudge.addColorStop(0, 'rgba(82,52,24,0.16)');
    smudge.addColorStop(1, 'rgba(82,52,24,0)');
    ctx.fillStyle = smudge;
    ctx.fillRect(280, 480, 232, 240);
  }

  const frameColor = isDevil ? '#ef4444' : isJoker ? '#c084fc' : '#2a1d14';
  ctx.strokeStyle = frameColor;
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, 464, 672);

  ctx.strokeStyle = isDevil ? 'rgba(239,68,68,0.52)' : isJoker ? 'rgba(192,132,252,0.52)' : 'rgba(165,116,46,0.62)';
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 40, 432, 640);

  // Inner fine Art Deco hairline framing the central court art
  ctx.strokeStyle = isDevil ? 'rgba(239,68,68,0.28)' : isJoker ? 'rgba(192,132,252,0.28)' : 'rgba(155,108,42,0.34)';
  ctx.lineWidth = 1.6;
  ctx.strokeRect(52, 168, 408, 398);

  const config = {
    ACE: { corner: 'A', pip: '♠', label: 'ASSO', color: '#1a1512', accent: '#991b1b', gold: '#c9963e', art: 'ace' },
    KING: { corner: 'K', pip: '♚', label: 'RE', color: '#8c1a1a', accent: '#b45309', gold: '#d4a048', art: 'king' },
    QUEEN: { corner: 'Q', pip: '♛', label: 'REGINA', color: '#991b1b', accent: '#9d174d', gold: '#d8a64c', art: 'queen' },
    JOKER: { corner: '★', pip: 'J', label: 'JOLLY', color: '#e9d5ff', accent: '#a855f7', gold: '#eab308', art: 'joker' },
    DEVIL: { corner: 'Ψ', pip: '☠', label: 'DIAVOLO', color: '#fca5a5', accent: '#dc2626', gold: '#f87171', art: 'devil' }
  }[type] || { corner: '?', pip: '?', label: type, color: '#111', accent: '#333', gold: '#c9963e', art: 'ace' };

  // Subtle vintage linen-card weave micro-grid so cards catch light like authentic embossed paper stock!
  ctx.fillStyle = isDevil || isJoker ? 'rgba(255,255,255,0.025)' : 'rgba(70,45,20,0.030)';
  for (let ly = 26; ly < 694; ly += 6) {
    ctx.fillRect(26, ly, 460, 1);
  }
  for (let lx = 26; lx < 486; lx += 6) {
    ctx.fillRect(lx, 26, 1, 668);
  }

  // Stepped Art Deco gilded corner ornaments on card frame
  for (const [cx, cy] of [[40, 40], [472, 40], [40, 680], [472, 680]]) {
    ctx.fillStyle = config.gold;
    ctx.fillRect(cx - 7, cy - 7, 14, 14);
    ctx.fillStyle = isDevil ? '#240505' : isJoker ? '#190b28' : '#e8d7b5';
    ctx.fillRect(cx - 3, cy - 3, 6, 6);
  }
  // Ornate Art Deco vertical diamond dividers on left & right frame edges
  for (const dx of [40, 472]) {
    ctx.fillStyle = config.gold;
    ctx.beginPath();
    ctx.moveTo(dx, 344); ctx.lineTo(dx + 8, 360); ctx.lineTo(dx, 376); ctx.lineTo(dx - 8, 360);
    ctx.closePath();
    ctx.fill();
  }

  // Dual TOP-LEFT & TOP-RIGHT corner indices + mini suit pips so overlapping fanned cards stay 100% readable!
  const drawIndex = (ix, iy, align) => {
    ctx.fillStyle = config.color;
    ctx.font = 'bold 74px Georgia, serif';
    ctx.textAlign = align;
    ctx.textBaseline = 'top';
    ctx.fillText(config.corner, ix, iy);
    ctx.fillStyle = config.accent;
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(config.pip, ix + (align === 'left' ? 10 : -10), iy + 76);
  };
  drawIndex(52, 48, 'left');
  drawIndex(460, 48, 'right');

  ctx.save();
  ctx.translate(512, 720);
  ctx.rotate(Math.PI);
  drawIndex(52, 48, 'left');
  ctx.restore();

  // Museum-grade 1924 Art Deco central court medallion (crisp vector engraving, ZERO Unicode emojis!)
  ctx.save();
  ctx.translate(256, 336);

  // Subtle sunburst rays behind medallion
  ctx.strokeStyle = isDevil ? 'rgba(239,68,68,0.16)' : isJoker ? 'rgba(192,132,252,0.18)' : 'rgba(180,130,55,0.18)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 134, Math.sin(a) * 134);
    ctx.lineTo(Math.cos(a) * (i % 2 === 0 ? 156 : 144), Math.sin(a) * (i % 2 === 0 ? 156 : 144));
    ctx.stroke();
  }

  // Double engraved medallion ring + compass ticks
  ctx.strokeStyle = config.gold;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(0, 0, 134, 0, Math.PI * 2);
  ctx.stroke();
  if (isDevil) {
    ctx.fillStyle = 'rgba(185,28,28,0.24)';
    ctx.fill();
  } else if (isJoker) {
    ctx.fillStyle = 'rgba(147,51,234,0.22)';
    ctx.fill();
  } else {
    const medGrad = ctx.createRadialGradient(0, -14, 18, 0, 0, 134);
    medGrad.addColorStop(0, 'rgba(255,244,218,0.52)');
    medGrad.addColorStop(1, 'rgba(145,105,52,0.16)');
    ctx.fillStyle = medGrad;
    ctx.fill();
  }
  ctx.strokeStyle = config.accent;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(0, 0, 120, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 120, Math.sin(a) * 120);
    ctx.lineTo(Math.cos(a) * 134, Math.sin(a) * 134);
    ctx.stroke();
  }

  if (config.art === 'ace') {
    // Ornate 1924 Victorian Ace of Spades with gilded outline, internal scroll filigree & "DUBITO 1924" ribbon!
    ctx.fillStyle = '#181310';
    ctx.beginPath();
    ctx.moveTo(0, -90);
    ctx.bezierCurveTo(70, -24, 90, 36, 44, 58);
    ctx.bezierCurveTo(18, 70, 8, 48, 0, 36);
    ctx.bezierCurveTo(-8, 48, -18, 70, -44, 58);
    ctx.bezierCurveTo(-90, 36, -70, -24, 0, -90);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#d4a048';
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-7, 32);
    ctx.lineTo(7, 32);
    ctx.lineTo(28, 88);
    ctx.lineTo(-28, 88);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Inner gilded scrollwork filigree medallion inside spade
    ctx.strokeStyle = '#e5b864';
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, -4, 30, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -54); ctx.lineTo(14, -4); ctx.lineTo(0, 26); ctx.lineTo(-14, -4);
    ctx.closePath();
    ctx.fillStyle = '#d4a048';
    ctx.fill();
    // Ornamental crimson ribbon banner across spade stem
    ctx.fillStyle = '#8f1d1d';
    ctx.fillRect(-52, 54, 104, 20);
    ctx.strokeStyle = '#e5b864';
    ctx.lineWidth = 2;
    ctx.strokeRect(-52, 54, 104, 20);
    ctx.fillStyle = '#f5e4bc';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DUBITO • 1924', 0, 64);
  } else if (config.art === 'king') {
    // Sovereign Jeweled Crown + Crossed Gilded Sabers with Ornate Hilts!
    for (const dir of [-1, 1]) {
      ctx.save();
      ctx.rotate(dir * 0.72);
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.moveTo(-5, 76); ctx.lineTo(-4, -76); ctx.lineTo(0, -92); ctx.lineTo(4, -76); ctx.lineTo(5, 76);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Brass saber crossguard & pommel
      ctx.fillStyle = '#d4a048';
      ctx.fillRect(-20, 44, 40, 8);
      ctx.fillStyle = '#7c2d12';
      ctx.fillRect(-4, 52, 8, 22);
      ctx.beginPath();
      ctx.arc(0, 77, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#d4a048';
      ctx.fill();
      ctx.restore();
    }
    // Velvet-lined Sovereign Crown
    ctx.fillStyle = '#8c1a1a';
    ctx.beginPath();
    ctx.moveTo(-68, 40);
    ctx.lineTo(-78, -34);
    ctx.lineTo(-36, 4);
    ctx.lineTo(0, -60);
    ctx.lineTo(36, 4);
    ctx.lineTo(78, -34);
    ctx.lineTo(68, 40);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e4b35a';
    ctx.lineWidth = 4.5;
    ctx.stroke();
    // Gilded crown band & jeweled ruby/emerald studs
    ctx.fillStyle = '#d4a048';
    ctx.fillRect(-68, 42, 136, 18);
    ctx.strokeStyle = '#5c3b0e';
    ctx.lineWidth = 2;
    ctx.strokeRect(-68, 42, 136, 18);
    const crownGems = [[-44, 51, '#b91c1c'], [0, 51, '#047857'], [44, 51, '#b91c1c']];
    for (const [gx, gy, col] of crownGems) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(gx, gy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fef3c7';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    for (const [tx, ty] of [[-78, -38], [0, -66], [78, -38]]) {
      ctx.fillStyle = '#f5d07a';
      ctx.beginPath();
      ctx.arc(tx, ty, 7.5, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (config.art === 'queen') {
    // Imperial Art Deco Pearl Diadem + Layered Crimson Velvet Rose & Gilded Leaves!
    // Gilded laurel leaves framing the lower medallion
    ctx.strokeStyle = '#c9963e';
    ctx.lineWidth = 3;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(0, 12, 86, side > 0 ? 0.15 : Math.PI - 0.95, side > 0 ? 0.95 : Math.PI - 0.15);
      ctx.stroke();
    }
    ctx.fillStyle = '#991b1b';
    ctx.beginPath();
    ctx.moveTo(-62, 34);
    ctx.lineTo(-70, -24);
    ctx.lineTo(-30, 4);
    ctx.lineTo(0, -64);
    ctx.lineTo(30, 4);
    ctx.lineTo(70, -24);
    ctx.lineTo(62, 34);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#e5b864';
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#d4a048';
    ctx.fillRect(-62, 34, 124, 14);
    for (const [jx, jy] of [[-70, -28], [-32, -4], [0, -70], [32, -4], [70, -28]]) {
      ctx.beginPath();
      ctx.arc(jx, jy, jx === 0 ? 10 : 7, 0, Math.PI * 2);
      ctx.fillStyle = '#fff5dc';
      ctx.fill();
      ctx.strokeStyle = '#b45309';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Faceted crimson rose gem at center of diadem
    ctx.fillStyle = '#be185d';
    ctx.beginPath();
    ctx.moveTo(0, -8); ctx.lineTo(20, 14); ctx.lineTo(0, 34); ctx.lineTo(-20, 14);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    // Stylized rose blossom below crown band
    ctx.fillStyle = '#881337';
    ctx.beginPath();
    ctx.arc(0, 72, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f5d07a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, 72, 11, 0, Math.PI * 1.65);
    ctx.stroke();
  } else if (config.art === 'joker') {
    // 1924 Art Deco Theatrical Jester Mask & 12-Point Astral Sunburst
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2 - Math.PI / 2;
      const rad = i % 2 === 0 ? 94 : 42;
      if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
      else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(192, 132, 252, 0.22)';
    ctx.fill();
    ctx.stroke();

    // 3-tip bell jester hat
    ctx.fillStyle = '#f3e8ff';
    ctx.beginPath();
    ctx.moveTo(-60, 18);
    ctx.quadraticCurveTo(-86, -56, -38, -68);
    ctx.quadraticCurveTo(-24, -18, 0, -82);
    ctx.quadraticCurveTo(24, -18, 38, -68);
    ctx.quadraticCurveTo(86, -56, 60, 18);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#581c87';
    ctx.lineWidth = 4;
    ctx.stroke();
    for (const [bx, by] of [[-44, -70], [0, -86], [44, -70]]) {
      ctx.beginPath();
      ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = '#facc15';
      ctx.fill();
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    // Sinister velvet mask eyes & theatrical crescent grin
    ctx.fillStyle = '#1e0b36';
    for (const ex of [-24, 24]) {
      ctx.beginPath();
      ctx.ellipse(ex, 10, 13, 6, ex < 0 ? 0.22 : -0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 28, 44, 0.16 * Math.PI, 0.84 * Math.PI);
    ctx.stroke();
  } else {
    // Terrifying Crimson Woodcut Devil Trident & Horned Skull Crest
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 8.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 86); ctx.lineTo(0, -78);
    ctx.moveTo(-56, -54); ctx.quadraticCurveTo(-54, 8, 0, 12); ctx.quadraticCurveTo(54, 8, 56, -54);
    ctx.stroke();
    for (const [tx, ty] of [[-56, -68], [0, -90], [56, -68]]) {
      ctx.fillStyle = '#fca5a5';
      ctx.beginPath();
      ctx.moveTo(tx, ty); ctx.lineTo(tx - 11, ty + 22); ctx.lineTo(tx + 11, ty + 22);
      ctx.closePath();
      ctx.fill();
    }
    // Horned skull medallion at trident center
    ctx.beginPath();
    ctx.arc(0, 18, 30, 0, Math.PI * 2);
    ctx.fillStyle = '#180404';
    ctx.fill();
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    for (const ex of [-11, 11]) {
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(ex, 15, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = '#fca5a5';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-10, 32); ctx.lineTo(10, 32);
    ctx.stroke();
  }
  ctx.restore();

  // Ornate Art Deco horizontal title bar beneath medallion
  ctx.strokeStyle = config.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(118, 496); ctx.lineTo(394, 496);
  ctx.moveTo(148, 548); ctx.lineTo(364, 548);
  ctx.stroke();

  ctx.fillStyle = config.accent;
  ctx.font = 'bold 46px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(config.label, 256, 522);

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

// Rich 1024x1024 PBR Green Baize Felt with crisp gold-leaf Art Deco rings, brushed wool nap, whiskey rings, Normal + Roughness maps
export function createFeltMaps() {
  const size = 1024;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const { canvas: albedoCanvas, ctx } = makeCanvas(size, size);
  const { canvas: heightCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(size, size);

  const g = ctx.createRadialGradient(cx, cy, 36, cx, cy, size * 0.52);
  g.addColorStop(0, '#1c4c34');
  g.addColorStop(0.52, '#123625');
  g.addColorStop(0.84, '#0b2217');
  g.addColorStop(1, '#06130c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#dedede'; // Authentic matte woven casino baize cloth
  rCtx.fillRect(0, 0, size, size);

  // Subtle card-slide center wear polish (slightly lower roughness where thousands of hands slid!)
  const wearG = rCtx.createRadialGradient(cx, cy, 20, cx, cy, 260);
  wearG.addColorStop(0, 'rgba(155,155,155,0.55)');
  wearG.addColorStop(1, 'rgba(220,220,220,0)');
  rCtx.fillStyle = wearG;
  rCtx.fillRect(0, 0, size, size);

  // Fine woven baize wool micro-nap
  for (let i = 0; i < 28000; i++) {
    const x = hash2(i, 1, 557) * size;
    const y = hash2(i, 2, 557) * size;
    const bright = hash2(i, 3, 557) > 0.5;
    ctx.fillStyle = bright ? 'rgba(255,255,255,0.032)' : 'rgba(0,0,0,0.072)';
    ctx.fillRect(x, y, 2, 2);

    const hv = bright ? 158 : 98;
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(x, y, 2, 2);
  }

  // Whiskey glass wet ring stains (darker albedo + glossy wet sheen in roughness!)
  const stains = [
    [270, 320, 44],
    [756, 350, 40],
    [700, 710, 46],
    [344, 736, 38]
  ];
  for (const [sx, sy, sr] of stains) {
    ctx.strokeStyle = 'rgba(18, 12, 6, 0.30)';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.stroke();

    rCtx.strokeStyle = 'rgb(108, 108, 108)';
    rCtx.lineWidth = 9;
    rCtx.beginPath();
    rCtx.arc(sx, sy, sr, 0, Math.PI * 2);
    rCtx.stroke();
  }

  // Subtle cigarette burn mark near ashtray corner
  const burn = ctx.createRadialGradient(636, 424, 2, 636, 424, 18);
  burn.addColorStop(0, 'rgba(12,8,5,0.78)');
  burn.addColorStop(0.5, 'rgba(42,26,12,0.42)');
  burn.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = burn;
  ctx.fillRect(612, 400, 48, 48);

  // Ultra-crisp Art Deco gold-leaf betting rings + 12-seat compass ticks + "DUBITO!" crest
  ctx.strokeStyle = 'rgba(222, 174, 96, 0.42)';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 372, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(222, 174, 96, 0.26)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 352, 0, Math.PI * 2);
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 338, cy + Math.sin(a) * 338);
    ctx.lineTo(cx + Math.cos(a) * 384, cy + Math.sin(a) * 384);
    ctx.stroke();
    // Small engraved diamond at each seat compass mark
    const dx = cx + Math.cos(a) * 362;
    const dy = cy + Math.sin(a) * 362;
    ctx.fillStyle = 'rgba(226, 178, 98, 0.42)';
    ctx.beginPath();
    ctx.arc(dx, dy, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(222, 174, 96, 0.32)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 172, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 158, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(228, 182, 104, 0.22)';
  ctx.font = 'bold 68px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DUBITO!', cx, cy - 10);
  ctx.font = 'bold 26px Georgia, serif';
  ctx.fillText('♠   ♦   ♣   ♥', cx, cy + 48);
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText('SPEAKEASY CLUB • 1924', cx, cy - 72);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 1.55, 1);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  return { map, normalMap, roughnessMap };
}

// Photorealistic 1024x1024 Aged Oak/Walnut Hardwood Floor Planks (2D Cathedral Grain, Knots, Bevel Seams, Nails, Waxed Patina)
export function createWoodMaps(repeat = 5) {
  const size = 1024;
  const { canvas: albedoCanvas, ctx } = makeCanvas(size, size);
  const { canvas: heightCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(size, size);

  const aImg = ctx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aData = aImg.data;
  const hData = hImg.data;
  const rData = rImg.data;

  const numPlanks = 10;
  const plankH = size / numPlanks;

  // Precompute deterministic board definitions (2 staggered joints per row, unique wood species/age tone, knots)
  const rowDefs = [];
  for (let row = 0; row < numPlanks; row++) {
    const j1 = Math.floor(((row * 347 + 131) % 720) + 90);
    const j2 = (j1 + Math.floor(380 + ((row * 173) % 240))) % size;
    const joints = [j1, j2].sort((a, b) => a - b);
    const knotX = ((row * 293 + 170) % (size - 120)) + 60;
    const knotY = row * plankH + plankH * (0.28 + hash2(row, 9, 41) * 0.44);
    const knotR = 12 + hash2(row, 17, 41) * 14;
    rowDefs.push({ joints, knotX, knotY, knotR });
  }

  for (let y = 0; y < size; y++) {
    const row = Math.min(numPlanks - 1, Math.floor(y / plankH));
    const ly = y - row * plankH;
    const edgeDistY = Math.min(ly, plankH - 1 - ly);
    const rd = rowDefs[row];

    for (let x = 0; x < size; x++) {
      // Determine which staggered board segment this pixel belongs to
      let seg = 0;
      if (x >= rd.joints[1]) seg = 2;
      else if (x >= rd.joints[0]) seg = 1;
      const boardSeed = row * 19 + seg * 7 + 5;

      // Distance to closest vertical end-butt seam
      const dJ0 = Math.min(Math.abs(x - rd.joints[0]), size - Math.abs(x - rd.joints[0]));
      const dJ1 = Math.min(Math.abs(x - rd.joints[1]), size - Math.abs(x - rd.joints[1]));
      const edgeDistX = Math.min(dJ0, dJ1);

      // Unique per-board warm walnut/chestnut color tone & base glossiness
      const toneShift = (hash2(row, seg, 101) - 0.5) * 26;
      const redShift = (hash2(row, seg, 202) - 0.5) * 14;
      const boardRough = 105 + hash2(row, seg, 303) * 58;

      // Knot distortion around board's organic wood knot
      const kx = x - rd.knotX;
      const ky = (y - rd.knotY) * 2.2;
      const kDist = Math.sqrt(kx * kx + ky * ky);
      const knotWarp = kDist < rd.knotR * 3.2 ? Math.exp(-kDist / (rd.knotR * 1.15)) * 4.8 : 0;

      // Flowing 2D cathedral wood grain rings + fine wood fibers
      const nLow = fbm2D(x * 0.008 + boardSeed * 1.7, y * 0.032 + boardSeed * 0.9, 51, 3);
      const ringCoord = (ly * 0.145 + nLow * 10.5 + knotWarp);
      const ringWave = Math.sin(ringCoord * 2.4);
      const sharpRing = Math.pow(Math.max(0, 0.5 + 0.5 * ringWave), 1.65);
      const fineFiber = (smoothNoise2D(x * 0.065 + boardSeed, y * 0.55, 89) - 0.5) * 16;
      const poreGrain = (hash2(x, y, 77) - 0.5) * 7;
      const patinaWear = fbm2D(x * 0.011, y * 0.011, 411, 2); // larger waxed sheen/wear patches

      // Base aged speakeasy dark oak/walnut RGB
      let r = 56 + toneShift + redShift + sharpRing * 24 + fineFiber * 0.65 + poreGrain;
      let g = 33 + toneShift * 0.72 + sharpRing * 15 + fineFiber * 0.45 + poreGrain * 0.7;
      let b = 20 + toneShift * 0.48 + sharpRing * 8 + fineFiber * 0.3 + poreGrain * 0.5;

      // Darken inside the knot core
      if (kDist < rd.knotR * 1.1) {
        const kFactor = Math.max(0, 1 - kDist / (rd.knotR * 1.1));
        r *= 1 - kFactor * 0.58;
        g *= 1 - kFactor * 0.62;
        b *= 1 - kFactor * 0.64;
      }

      // Height & roughness from grain & varnish wear
      let height = 136 + sharpRing * 28 + fineFiber * 1.4 + poreGrain;
      let rough = boardRough - sharpRing * 26 + (patinaWear - 0.5) * 65;

      // Subtle bevel chamfer & dark recessed tongue-and-groove gaps along plank seams
      const seamFactorY = edgeDistY < 4 ? edgeDistY / 4 : 1;
      const seamFactorX = edgeDistX < 3 ? edgeDistX / 3 : 1;
      const seamFactor = Math.min(seamFactorY, seamFactorX);
      if (seamFactor < 1) {
        const dark = 0.14 + 0.86 * seamFactor;
        r *= dark;
        g *= dark;
        b *= dark;
        height = 18 + seamFactor * (height - 18);
        rough = 242 - seamFactor * (242 - rough);
      } else if (edgeDistY < 9) {
        // Subtle worn darker edge patina near seams
        const ao = 0.84 + 0.16 * ((edgeDistY - 4) / 5);
        r *= ao;
        g *= ao;
        b *= ao;
      }

      const idx = (y * size + x) * 4;
      aData[idx] = Math.max(6, Math.min(255, Math.round(r)));
      aData[idx + 1] = Math.max(4, Math.min(255, Math.round(g)));
      aData[idx + 2] = Math.max(3, Math.min(255, Math.round(b)));
      aData[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, Math.round(height)));
      hData[idx] = hv;
      hData[idx + 1] = hv;
      hData[idx + 2] = hv;
      hData[idx + 3] = 255;

      const rv = Math.max(42, Math.min(246, Math.round(rough)));
      rData[idx] = rv;
      rData[idx + 1] = rv;
      rData[idx + 2] = rv;
      rData[idx + 3] = 255;
    }
  }

  ctx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Hand-forged recessed iron floor nails beside every butt-joint + subtle boot scuff scratches
  for (let row = 0; row < numPlanks; row++) {
    const py = row * plankH;
    for (const jx of rowDefs[row].joints) {
      for (const nxOff of [-11, 11]) {
        const nx = (jx + nxOff + size) % size;
        for (const ny of [py + plankH * 0.24, py + plankH * 0.76]) {
          ctx.fillStyle = 'rgba(12, 9, 8, 0.86)';
          ctx.beginPath();
          ctx.arc(nx, ny, 3.0, 0, Math.PI * 2);
          ctx.fill();
          hCtx.fillStyle = 'rgb(28, 28, 28)';
          hCtx.beginPath();
          hCtx.arc(nx, ny, 3.0, 0, Math.PI * 2);
          hCtx.fill();
        }
      }
    }
  }

  for (let i = 0; i < 85; i++) {
    const sx = hash2(i, 1, 901) * size;
    const sy = hash2(i, 2, 901) * size;
    const len = 18 + hash2(i, 3, 901) * 58;
    const ang = (hash2(i, 4, 901) - 0.5) * 0.28;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(125, 86, 52, 0.14)' : 'rgba(6, 3, 2, 0.26)';
    ctx.lineWidth = 1.2 + hash2(i, 5, 901) * 1.1;
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    ctx.stroke();

    rCtx.strokeStyle = 'rgba(210, 210, 210, 0.35)';
    rCtx.lineWidth = 2;
    rCtx.beginPath();
    rCtx.moveTo(sx, sy);
    rCtx.lineTo(sx + Math.cos(ang) * len, sy + Math.sin(ang) * len);
    rCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 3.1, repeat);
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);
  roughnessMap.anisotropy = 4;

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

// Authentic 1924 Art Deco Illustrated Speakeasy Wall Posters (zero emojis — pure geometric vector art!)
export function createNoirPosterTexture(variant = 0) {
  const { canvas, ctx } = makeCanvas(512, 680);
  const themes = [
    { bg1: '#2a1a10', bg2: '#120a06', accent: '#d89b3c', accent2: '#9a3412', title: 'OLD BOURBON', sub: 'KENTUCKY RESERVE • 1924', art: 'bottle' },
    { bg1: '#280f12', bg2: '#0f0506', accent: '#dc2626', accent2: '#e2b25c', title: 'DUBITO!', sub: 'TAVOLO CLANDESTINO', art: 'revolver' },
    { bg1: '#141b26', bg2: '#090d14', accent: '#e0a958', accent2: '#38bdf8', title: 'MIDNIGHT JAZZ', sub: 'CLUB SOTTERRANEO • 1924', art: 'vinyl' },
    { bg1: '#22140d', bg2: '#0d0705', accent: '#c98d34', accent2: '#b91c1c', title: 'ASSO DI PICCHE', sub: 'BLUFFA O PERDI TUTTO', art: 'spade' }
  ];
  const th = themes[variant % themes.length];

  const bg = ctx.createRadialGradient(256, 290, 28, 256, 340, 420);
  bg.addColorStop(0, th.bg1);
  bg.addColorStop(1, th.bg2);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 680);

  // Subtle Art Deco sunburst rays behind hero emblem
  ctx.save();
  ctx.translate(256, 285);
  ctx.strokeStyle = th.accent;
  ctx.globalAlpha = 0.14;
  ctx.lineWidth = 3;
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 38, Math.sin(a) * 38);
    ctx.lineTo(Math.cos(a) * 230, Math.sin(a) * 230);
    ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = 1;

  // Double stepped Art Deco corner border
  ctx.strokeStyle = th.accent;
  ctx.lineWidth = 7;
  ctx.strokeRect(24, 24, 464, 632);
  ctx.lineWidth = 2;
  ctx.strokeRect(38, 38, 436, 604);
  for (const [cx, cy] of [[42, 42], [470, 42], [42, 638], [470, 638]]) {
    ctx.fillStyle = th.accent;
    ctx.fillRect(cx - 10, cy - 10, 20, 20);
    ctx.fillStyle = th.bg2;
    ctx.fillRect(cx - 5, cy - 5, 10, 10);
  }

  // Bespoke Art Deco Vector Illustration
  ctx.save();
  ctx.translate(256, 285);
  if (th.art === 'bottle') {
    // Classic Bourbon Decanter + Rocks Glass silhouette
    ctx.fillStyle = th.accent2;
    ctx.beginPath();
    ctx.moveTo(-48, 115);
    ctx.lineTo(-48, -22);
    ctx.quadraticCurveTo(-48, -62, -16, -80);
    ctx.lineTo(-16, -135);
    ctx.lineTo(16, -135);
    ctx.lineTo(16, -80);
    ctx.quadraticCurveTo(48, -62, 48, -22);
    ctx.lineTo(48, 115);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = th.accent;
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.fillStyle = '#e7d5b2';
    ctx.fillRect(-36, -16, 72, 74);
    ctx.strokeStyle = '#3d1f0d';
    ctx.lineWidth = 2;
    ctx.strokeRect(-30, -10, 60, 62);
    ctx.fillStyle = '#3d1f0d';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('1924', 0, 22);
    ctx.font = 'bold 12px Georgia, serif';
    ctx.fillText('PROOF 90', 0, 42);
  } else if (th.art === 'revolver') {
    // Engraved 6-chamber revolver cylinder emblem
    ctx.strokeStyle = th.accent2;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(0, 0, 114, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#1b1011';
    ctx.fill();
    for (let c = 0; c < 6; c++) {
      const a = (c / 6) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * 66, Math.sin(a) * 66, 24, 0, Math.PI * 2);
      ctx.fillStyle = c === 0 ? th.accent : '#090606';
      ctx.fill();
      ctx.strokeStyle = th.accent2;
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 18, 0, Math.PI * 2);
    ctx.fillStyle = th.accent2;
    ctx.fill();
  } else if (th.art === 'vinyl') {
    // Speakeasy Vinyl Record + Golden Grooves
    ctx.beginPath();
    ctx.arc(0, 0, 118, 0, Math.PI * 2);
    ctx.fillStyle = '#0c0d10';
    ctx.fill();
    ctx.strokeStyle = th.accent;
    ctx.lineWidth = 5;
    ctx.stroke();
    for (const r of [98, 82, 66]) {
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(224,169,88,0.28)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fillStyle = th.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, 0, 9, 0, Math.PI * 2);
    ctx.fillStyle = '#090d14';
    ctx.fill();
  } else {
    // Ornate Engraved Ace of Spades Diamond Medallion
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#190f0a';
    ctx.fillRect(-82, -82, 164, 164);
    ctx.strokeStyle = th.accent;
    ctx.lineWidth = 5;
    ctx.strokeRect(-82, -82, 164, 164);
    ctx.rotate(-Math.PI / 4);
    ctx.fillStyle = th.accent;
    ctx.font = 'bold 148px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♠', 0, 6);
  }
  ctx.restore();

  // Vintage typography header & footer
  ctx.fillStyle = th.accent;
  ctx.font = 'bold 18px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♦  SPEAKEASY NEW YORK  ♦', 256, 84);

  ctx.fillStyle = '#f2e3c6';
  ctx.font = 'bold 42px Georgia, serif';
  ctx.fillText(th.title, 256, 496);

  ctx.strokeStyle = th.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(96, 530);
  ctx.lineTo(416, 530);
  ctx.stroke();

  ctx.fillStyle = th.accent;
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText(th.sub, 256, 562);

  addParchmentNoise(ctx, 512, 680, 0.12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Photorealistic 1024x1024 Weathered 1924 Cellar Exposed Brick Wall (Running Bond, Kiln Gradients, Chipped Edges, Soot & Mortar Relief)
export function createBrickMaps(repeatX = 4, repeatY = 2) {
  const size = 1024;
  const { canvas: albedoCanvas, ctx } = makeCanvas(size, size);
  const { canvas: heightCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: roughCanvas, ctx: rCtx } = makeCanvas(size, size);

  const aImg = ctx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const aData = aImg.data;
  const hData = hImg.data;
  const rData = rImg.data;

  const rows = 16;
  const cols = 8;
  const bh = size / rows; // 64px per brick course
  const bw = size / cols; // 128px per brick length
  const mortarHalf = 4.2;

  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / bh);
    const ly = y - row * bh;
    const rowShift = (row % 2) * (bw * 0.5);

    for (let x = 0; x < size; x++) {
      const sx = (x + rowShift) % size;
      const col = Math.floor(sx / bw);
      const lx = sx - col * bw;

      // Slight organic waviness on brick edges for hand-laid 1920s masonry realism
      const edgeJitter = (smoothNoise2D(x * 0.08, y * 0.08, 333) - 0.5) * 3.4;
      const dxEdge = Math.min(lx, bw - lx) + edgeJitter;
      const dyEdge = Math.min(ly, bh - ly) + edgeJitter;
      const minEdge = Math.min(dxEdge, dyEdge);

      // Large-scale cellar damp & smoke soot stains across wall
      const soot = fbm2D(x * 0.0085, y * 0.0085, 707, 3);
      const fineClay = fbm2D(x * 0.09, y * 0.09, 809, 2);
      const grit = (hash2(x, y, 911) - 0.5) * 14;

      let r, g, b, height, rough;

      if (minEdge < mortarHalf) {
        // Recessed sandy lime mortar joint
        const mortarNoise = smoothNoise2D(x * 0.14, y * 0.14, 613);
        const mVal = 36 + mortarNoise * 22 + grit * 0.55 - soot * 14;
        r = mVal * 1.04;
        g = mVal * 0.96;
        b = mVal * 0.86;
        height = 24 + mortarNoise * 24 + grit * 0.4;
        rough = 236 + grit * 0.5;
      } else {
        // Kiln-fired aged red/umber/charcoal clay brick
        const h1 = hash2(col, row, 107);
        const h2 = hash2(col, row, 211);
        const h3 = hash2(col, row, 317);

        // Occasional over-fired dark clinker brick or warm ochre terracotta brick
        const clinker = h3 > 0.84 ? 0.58 : 1.0;
        const baseR = (76 + h1 * 48) * clinker;
        const baseG = (34 + h1 * 22 + h2 * 10) * clinker;
        const baseB = (24 + h2 * 14) * clinker;

        // Subtle dark firing ring around brick perimeter + mottled clay pits
        const edgeBevel = Math.min(1, (minEdge - mortarHalf) / 6.5);
        const shade = (0.76 + 0.24 * edgeBevel) * (1.08 - soot * 0.44);

        r = baseR * shade + (fineClay - 0.5) * 24 + grit * 0.75;
        g = baseG * shade + (fineClay - 0.5) * 14 + grit * 0.55;
        b = baseB * shade + (fineClay - 0.5) * 10 + grit * 0.45;

        // Subtle lime efflorescence dust on rare damp bricks
        if (h2 > 0.78 && soot > 0.55) {
          const chalk = (soot - 0.55) * 65;
          r += chalk * 0.7;
          g += chalk * 0.66;
          b += chalk * 0.60;
        }

        const brickRelief = 155 + h2 * 38 + (fineClay - 0.5) * 44 + grit * 0.8;
        height = 46 + edgeBevel * (brickRelief - 46);
        rough = 176 + h1 * 42 - (fineClay - 0.5) * 28 + grit * 0.4;
      }

      const idx = (y * size + x) * 4;
      aData[idx] = Math.max(8, Math.min(255, Math.round(r)));
      aData[idx + 1] = Math.max(6, Math.min(255, Math.round(g)));
      aData[idx + 2] = Math.max(5, Math.min(255, Math.round(b)));
      aData[idx + 3] = 255;

      const hv = Math.max(0, Math.min(255, Math.round(height)));
      hData[idx] = hv;
      hData[idx + 1] = hv;
      hData[idx + 2] = hv;
      hData[idx + 3] = 255;

      const rv = Math.max(95, Math.min(250, Math.round(rough)));
      rData[idx] = rv;
      rData[idx + 1] = rv;
      rData[idx + 2] = rv;
      rData[idx + 3] = 255;
    }
  }

  ctx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(heightCanvas, 3.4, 1);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeatX, repeatY);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = 4;

  return { map, normalMap, roughnessMap };
}

// Photorealistic Midnight Rain-Streaked Speakeasy Alley Window Texture
export function createRainyWindowTexture() {
  const { canvas, ctx } = makeCanvas(512, 640);
  const sky = ctx.createLinearGradient(0, 0, 0, 640);
  sky.addColorStop(0, '#070c18');
  sky.addColorStop(0.55, '#0f1c30');
  sky.addColorStop(1, '#1a1514');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, 512, 640);

  // Distant moody city buildings silhouette
  ctx.fillStyle = '#050810';
  const bldgs = [[0, 260, 110], [105, 190, 95], [195, 295, 115], [305, 210, 105], [405, 250, 110]];
  for (const [bx, by, bw] of bldgs) {
    ctx.fillRect(bx, by, bw, 640 - by);
  }

  // Soft out-of-focus streetlamp amber & neon cyan bokeh reflections through frosted wet glass
  const bokehs = [
    [95, 430, 88, 'rgba(245, 165, 66, 0.34)'],
    [385, 410, 98, 'rgba(235, 145, 55, 0.30)'],
    [255, 250, 120, 'rgba(72, 148, 224, 0.24)'],
    [160, 325, 56, 'rgba(220, 75, 65, 0.22)'],
    [340, 285, 64, 'rgba(110, 175, 240, 0.20)']
  ];
  for (const [x, y, r, col] of bokehs) {
    const g = ctx.createRadialGradient(x, y, 4, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Vertical raindrop condensation streaks on glass
  for (let i = 0; i < 140; i++) {
    const rx = hash2(i, 1, 521) * 512;
    const ry = hash2(i, 2, 521) * 640;
    const rLen = 18 + hash2(i, 3, 521) * 64;
    ctx.strokeStyle = `rgba(190, 220, 255, ${0.06 + hash2(i, 4, 521) * 0.14})`;
    ctx.lineWidth = 1 + hash2(i, 5, 521) * 1.4;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + (hash2(i, 6, 521) - 0.5) * 3, ry + rLen);
    ctx.stroke();
  }

  // Dark wooden window muntins / crossbars
  ctx.fillStyle = 'rgba(10, 7, 5, 0.85)';
  ctx.fillRect(250, 0, 12, 640);
  ctx.fillRect(0, 210, 512, 12);
  ctx.fillRect(0, 425, 512, 12);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Vintage 1924 Kentucky Straight Bourbon Parchment Label for the Hero Tabletop Bottle!
export function createWhiskeyLabelTexture() {
  const { canvas, ctx } = makeCanvas(512, 256);
  const g = ctx.createLinearGradient(0, 0, 512, 256);
  g.addColorStop(0, '#dec9a0');
  g.addColorStop(0.5, '#ebdab7');
  g.addColorStop(1, '#c9ae7e');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 256);
  addParchmentNoise(ctx, 512, 256, 0.14);

  ctx.strokeStyle = '#3b1e0e';
  ctx.lineWidth = 8;
  ctx.strokeRect(14, 14, 484, 228);
  ctx.strokeStyle = '#9c6c28';
  ctx.lineWidth = 3;
  ctx.strokeRect(24, 24, 464, 208);

  ctx.fillStyle = '#7c1d18';
  ctx.font = 'bold 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♦  OLD SPEAKEASY RESERVE  ♦', 256, 58);

  ctx.fillStyle = '#1b110b';
  ctx.font = 'bold 48px Georgia, serif';
  ctx.fillText('DUBITO 1924', 256, 118);

  ctx.fillStyle = '#4a2b16';
  ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText('KENTUCKY STRAIGHT BOURBON', 256, 168);

  ctx.fillStyle = '#7c1d18';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText('AGED 12 YEARS IN CHARRED OAK  •  90 PROOF', 256, 204);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

// Weathered Aged Cellar Tin/Plaster Ceiling PBR Maps
export function createCeilingMaps(repeat = 4) {
  const size = 512;
  const { canvas: aC, ctx } = makeCanvas(size, size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);

  ctx.fillStyle = '#160f0c';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#707070';
  hCtx.fillRect(0, 0, size, size);

  // Embossed 1920s pressed-tin ceiling tiles (4x4 grid per repeat)
  const step = size / 4;
  for (let gy = 0; gy < 4; gy++) {
    for (let gx = 0; gx < 4; gx++) {
      const x = gx * step;
      const y = gy * step;
      const shade = 20 + Math.floor(hash2(gx, gy, 443) * 10);
      ctx.fillStyle = `rgb(${shade + 8}, ${shade + 2}, ${shade})`;
      ctx.fillRect(x + 4, y + 4, step - 8, step - 8);
      ctx.strokeStyle = 'rgba(8, 5, 4, 0.85)';
      ctx.lineWidth = 4;
      ctx.strokeRect(x + 2, y + 2, step - 4, step - 4);
      ctx.strokeStyle = 'rgba(130, 92, 54, 0.16)';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 14, y + 14, step - 28, step - 28);

      hCtx.strokeStyle = 'rgb(30,30,30)';
      hCtx.lineWidth = 5;
      hCtx.strokeRect(x + 2, y + 2, step - 4, step - 4);
      hCtx.strokeStyle = 'rgb(205,205,205)';
      hCtx.lineWidth = 4;
      hCtx.strokeRect(x + 14, y + 14, step - 28, step - 28);
      hCtx.beginPath();
      hCtx.arc(x + step / 2, y + step / 2, step * 0.22, 0, Math.PI * 2);
      hCtx.stroke();
    }
  }
  addParchmentNoise(ctx, size, size, 0.12);

  const map = new THREE.CanvasTexture(aC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeat, repeat);

  const normalMap = heightCanvasToNormalTexture(hC, 2.4, repeat);
  return { map, normalMap };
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

// Photorealistic 1024x1024 Hand-Knotted 1924 Persian Tabriz/Heriz Speakeasy Rug (Albedo + Woven Wool Knot Normal Map + Pile Roughness!)
export function createRugMaps() {
  const size = 1024;
  const cx = size * 0.5;
  const cy = size * 0.5;
  const { canvas, ctx } = makeCanvas(size, size);
  const { canvas: hCanvas, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: rCanvas, ctx: rCtx } = makeCanvas(size, size);

  // 1. Rich hand-dyed madder-crimson wool field with subtle authentic abrash horizontal tonal bands
  ctx.fillStyle = '#471215';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 8) {
    const abrash = (smoothNoise2D(y * 0.018, 2.3, 409) - 0.5) * 20;
    ctx.fillStyle = abrash > 0 ? `rgba(128,36,30,${(abrash / 90).toFixed(3)})` : `rgba(20,5,6,${(-abrash / 85).toFixed(3)})`;
    ctx.fillRect(0, y, size, 8);
  }
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#e0e0e0';
  rCtx.fillRect(0, 0, size, size);

  // 2. Multi-layered Tabriz Guard Borders + Wide Antique Ivory Floral Palmette Main Border!
  const borders = [
    [10, '#22120b', 18, 175],     // outer whipped wool selvedge binding
    [28, '#a67634', 7, 155],      // outer antique gold guard
    [42, '#141e2b', 20, 140],     // midnight indigo minor border
    [60, '#d8a958', 5, 165],      // fine saffron-gold pinstripe
    [98, '#cbb082', 66, 150],     // wide antique-ivory main floral palmette border!
    [136, '#d8a958', 5, 165],     // inner gold pinstripe
    [154, '#141e2b', 22, 140],    // inner midnight-indigo guard
    [172, '#8b2323', 10, 160],    // crimson braided step
    [182, '#e0b464', 4, 175]      // fine gilded field frame
  ];
  for (const [inset, col, lw, hv] of borders) {
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.strokeRect(inset, inset, size - inset * 2, size - inset * 2);
    hCtx.strokeStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.lineWidth = lw * 0.65;
    hCtx.strokeRect(inset, inset, size - inset * 2, size - inset * 2);
  }

  // Helper: Draw a detailed Persian Shah Abbasi Lotus Palmette flower motif
  const drawPalmette = (px, py, rot, sc = 1.0) => {
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(rot);
    ctx.scale(sc, sc);
    // Outer indigo petals
    ctx.fillStyle = '#172536';
    for (let k = -2; k <= 2; k++) {
      ctx.beginPath();
      ctx.ellipse(k * 7, -Math.abs(k) * 2.5, 6, 13, k * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    // Inner madder crimson rosette
    ctx.fillStyle = '#7c191d';
    ctx.beginPath();
    ctx.ellipse(0, 2, 11, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    // Saffron-gold center & highlights
    ctx.fillStyle = '#dca850';
    ctx.beginPath();
    ctx.arc(0, 2, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#dca850';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-14, -14, 28, 28);
    ctx.restore();
  };

  // Scrolling crimson-navy vine & alternating Shah Abbasi Palmettes all around the 4 main ivory borders!
  const step = 64;
  for (let i = 132; i <= size - 132; i += step) {
    const flip = ((i / step) % 2 === 0) ? 0 : Math.PI;
    drawPalmette(i, 98, flip, 0.92);
    drawPalmette(i, size - 98, flip + Math.PI, 0.92);
    drawPalmette(98, i, flip + Math.PI * 0.5, 0.92);
    drawPalmette(size - 98, i, flip - Math.PI * 0.5, 0.92);

    // Connecting antique-gold diamond rosette on indigo guard bands
    ctx.fillStyle = '#dfb15f';
    for (const [gx, gy] of [[i, 42], [i, size - 42], [42, i], [size - 42, i], [i, 154], [i, size - 154], [154, i], [size - 154, i]]) {
      ctx.beginPath();
      ctx.moveTo(gx, gy - 6); ctx.lineTo(gx + 6, gy); ctx.lineTo(gx, gy + 6); ctx.lineTo(gx - 6, gy);
      ctx.closePath();
      ctx.fill();
    }
  }
  // Corner square medallions in the ivory main border
  for (const [bx, by] of [[98, 98], [size - 98, 98], [98, size - 98], [size - 98, size - 98]]) {
    ctx.fillStyle = '#581518';
    ctx.fillRect(bx - 28, by - 28, 56, 56);
    ctx.strokeStyle = '#e0b464';
    ctx.lineWidth = 3;
    ctx.strokeRect(bx - 24, by - 24, 48, 48);
    drawPalmette(bx, by, 0, 1.05);
  }

  // 3. Intricate Persian Arabesque Corner Spandrels inside the crimson inner field
  const corners = [
    [186, 186, 0],
    [size - 186, 186, Math.PI * 0.5],
    [size - 186, size - 186, Math.PI],
    [186, size - 186, Math.PI * 1.5]
  ];
  for (const [sx, sy, rot] of corners) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.fillStyle = '#152230';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(142, 0);
    ctx.quadraticCurveTo(92, 92, 0, 142);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#dfb15f';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#c5a572';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(86, 0);
    ctx.quadraticCurveTo(54, 54, 0, 86);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Subtle Herati diamond floral lattice scattered across the crimson inner field
  ctx.strokeStyle = 'rgba(218, 174, 96, 0.24)';
  ctx.lineWidth = 2;
  for (let fy = 228; fy <= size - 228; fy += 72) {
    for (let fx = 228; fx <= size - 228; fx += 72) {
      if (Math.hypot(fx - cx, fy - cy) < 250) continue;
      ctx.beginPath();
      ctx.moveTo(fx, fy - 18); ctx.lineTo(fx + 18, fy); ctx.lineTo(fx, fy + 18); ctx.lineTo(fx - 18, fy);
      ctx.closePath();
      ctx.stroke();
      ctx.fillStyle = 'rgba(20, 34, 50, 0.55)';
      ctx.fill();
      ctx.fillStyle = 'rgba(224, 180, 100, 0.52)';
      ctx.beginPath();
      ctx.arc(fx, fy, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 4. Grand 16-Lobed Persian Star Medallion in the Center!
  const drawLobedStar = (outerR, innerR, lobes, fill, stroke, lw = 3) => {
    ctx.beginPath();
    for (let i = 0; i < lobes * 2; i++) {
      const a = (i / (lobes * 2)) * Math.PI * 2;
      const r = i % 2 === 0 ? outerR : innerR;
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.stroke();
    }
  };

  drawLobedStar(248, 214, 16, '#14202e', '#dfb15f', 5);
  drawLobedStar(202, 170, 16, '#c8ad7f', '#5a1619', 4);
  drawLobedStar(154, 126, 16, '#5c1519', '#e5ba68', 4);
  drawLobedStar(104, 82, 8, '#172536', '#e5ba68', 3.5);
  drawLobedStar(54, 34, 8, '#d4a048', '#3c0f12', 2.5);

  // Delicate radial floral filigree inside the medallion
  ctx.strokeStyle = 'rgba(228, 186, 104, 0.42)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 58, cy + Math.sin(a) * 58);
    ctx.lineTo(cx + Math.cos(a) * 200, cy + Math.sin(a) * 200);
    ctx.stroke();
  }

  // 5. Crisp 1024px Hand-Knotted Wool Warp & Weft Relief (gives authentic woven carpet tactile grain!)
  for (let y = 0; y < size; y += 3) {
    const odd = (y / 3) % 2 === 0;
    ctx.fillStyle = odd ? 'rgba(255,238,210,0.036)' : 'rgba(0,0,0,0.072)';
    ctx.fillRect(0, y, size, 1.5);
    hCtx.fillStyle = odd ? 'rgb(164,164,164)' : 'rgb(94,94,94)';
    hCtx.fillRect(0, y, size, 1.5);
    rCtx.fillStyle = odd ? 'rgb(218,218,218)' : 'rgb(242,242,242)';
    rCtx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 3) {
    const odd = (x / 3) % 2 === 0;
    hCtx.fillStyle = odd ? 'rgba(186,186,186,0.48)' : 'rgba(72,72,72,0.48)';
    hCtx.fillRect(x, 0, 1.5, size);
  }

  // Realistic aged foot-traffic patina ring around table chairs + subtle darkened outer selvedge wear
  const wear = ctx.createRadialGradient(cx, cy, 240, cx, cy, 510);
  wear.addColorStop(0, 'rgba(0,0,0,0.16)');
  wear.addColorStop(0.55, 'rgba(235, 210, 175, 0.08)');
  wear.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = wear;
  ctx.fillRect(0, 0, size, size);

  addParchmentNoise(ctx, size, size, 0.09);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const normalMap = heightCanvasToNormalTexture(hCanvas, 2.35, 1);
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  return { map, normalMap, roughnessMap };
}

// Hand-knotted cream cotton Persian rug fringe tassel texture (alpha-transparent edges!)
export function createRugFringeTexture() {
  const w = 256;
  const h = 64;
  const { canvas, ctx } = makeCanvas(w, h);
  ctx.clearRect(0, 0, w, h);

  // Braided knotted header along top edge (attaches cleanly to rug selvedge)
  ctx.fillStyle = '#c8b694';
  ctx.fillRect(0, 0, w, 9);
  ctx.fillStyle = 'rgba(60, 42, 24, 0.45)';
  for (let x = 0; x < w; x += 8) {
    ctx.fillRect(x, 0, 2, 10);
  }

  // Individual organic cotton fringe strands with varied lengths & soft shadows
  for (let x = 2; x < w; x += 4) {
    const jitter = (hash2(x, 7, 991) - 0.5) * 2.2;
    const len = 36 + hash2(x, 13, 991) * 24;
    const bright = 188 + Math.floor(hash2(x, 19, 991) * 44);
    ctx.strokeStyle = `rgb(${bright}, ${Math.round(bright * 0.91)}, ${Math.round(bright * 0.76)})`;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(x, 8);
    ctx.quadraticCurveTo(x + jitter * 1.4, 8 + len * 0.55, x + jitter, 8 + len);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(9, 1);
  return tex;
}

export function createRugTexture() {
  return createRugMaps().map;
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

  const aImg = aCtx.createImageData(size, size);
  const hImg = hCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);
  const ad = aImg.data;
  const hd = hImg.data;
  const rd = rImg.data;

  // Authentic 2D flowing mahogany/walnut cathedral wood grain (neutral-warm multiply albedo!)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm2D(x * 0.012, y * 0.048, 223, 3);
      const ring = Math.sin((y * 0.16 + n * 11.5) * 1.9);
      const sharp = Math.pow(Math.max(0, 0.5 + 0.5 * ring), 1.55);
      const fiber = (smoothNoise2D(x * 0.08, y * 0.65, 241) - 0.5) * 20;
      const pore = (hash2(x, y, 257) - 0.5) * 9;

      const v = Math.max(115, Math.min(248, Math.round(176 + sharp * 48 + fiber * 0.7 + pore)));
      const idx = (y * size + x) * 4;
      ad[idx] = v;
      ad[idx + 1] = Math.round(v * 0.94);
      ad[idx + 2] = Math.round(v * 0.87);
      ad[idx + 3] = 255;

      const hv = Math.max(12, Math.min(246, Math.round(115 + sharp * 56 + fiber * 1.6 + pore)));
      hd[idx] = hv;
      hd[idx + 1] = hv;
      hd[idx + 2] = hv;
      hd[idx + 3] = 255;

      const rv = Math.max(52, Math.min(225, Math.round(152 - sharp * 48 + pore)));
      rd[idx] = rv;
      rd[idx + 1] = rv;
      rd[idx + 2] = rv;
      rd[idx + 3] = 255;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  hCtx.putImageData(hImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Organic wood knots
  for (let k = 0; k < 4; k++) {
    const kx = 65 + hash2(k, 1, 311) * (size - 130);
    const ky = 45 + hash2(k, 2, 311) * (size - 90);
    const kr = 12 + hash2(k, 3, 311) * 14;
    const kg = aCtx.createRadialGradient(kx, ky, 2, kx, ky, kr);
    kg.addColorStop(0, 'rgba(65, 38, 20, 0.55)');
    kg.addColorStop(0.6, 'rgba(105, 68, 38, 0.22)');
    kg.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = kg;
    aCtx.beginPath();
    aCtx.ellipse(kx, ky, kr * 2.2, kr * 0.85, 0, 0, Math.PI * 2);
    aCtx.fill();
  }

  const map = new THREE.CanvasTexture(aC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(hC, 2.5, 2);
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

// =========================================================================
// PHOTOREALISTIC CHARACTER PBR MAPS (Fur Strands, Tailored Wool, Horn Rings,
// Realistic Radial Iris & Soft Floor Perimeter Ambient Occlusion!)
// =========================================================================
let sharedFurPbr = null;
export function getCharacterFurPbrMaps() {
  if (sharedFurPbr) return sharedFurPbr;
  const size = 512;
  const { canvas: aC, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size, size);

  // Neutral-warm mottled undercoat albedo so Scubby/Foxy/Bristle/Toar gain rich organic skin/fur depth instead of flat clay!
  aCtx.fillStyle = '#d4ccc2';
  aCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 64; i++) {
    const mx = hash2(i, 11, 709) * size;
    const my = hash2(i, 12, 709) * size;
    const mr = 24 + hash2(i, 13, 709) * 56;
    const dark = hash2(i, 14, 709) > 0.5;
    const mg = aCtx.createRadialGradient(mx, my, 4, mx, my, mr);
    mg.addColorStop(0, dark ? 'rgba(95,78,66,0.18)' : 'rgba(255,246,232,0.14)');
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    aCtx.fillStyle = mg;
    aCtx.fillRect(mx - mr, my - mr, mr * 2, mr * 2);
  }
  hCtx.fillStyle = '#7c7c7c';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cccccc';
  rCtx.fillRect(0, 0, size, size);

  // 14,000 layered organic directional fur hair strokes with root-to-tip shading
  for (let i = 0; i < 14000; i++) {
    const x = hash2(i, 1, 701) * size;
    const y = hash2(i, 2, 701) * size;
    const len = 8 + hash2(i, 3, 701) * 14;
    const lean = (hash2(i, 4, 701) - 0.5) * 4.5;
    const bright = hash2(i, 5, 701);

    const tone = Math.round(145 + bright * 105);
    aCtx.strokeStyle = `rgba(${tone}, ${Math.round(tone * 0.97)}, ${Math.round(tone * 0.93)}, 0.42)`;
    aCtx.lineWidth = 1.0 + bright * 1.1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + lean, y + len);
    aCtx.stroke();

    const hv = Math.round(62 + bright * 180);
    hCtx.strokeStyle = `rgba(${hv},${hv},${hv},0.55)`;
    hCtx.lineWidth = 1.3;
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x + lean, y + len);
    hCtx.stroke();

    const rv = Math.round(225 - bright * 65);
    rCtx.strokeStyle = `rgba(${rv},${rv},${rv},0.45)`;
    rCtx.lineWidth = 1.4;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + lean, y + len);
    rCtx.stroke();
  }

  const map = new THREE.CanvasTexture(aC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.anisotropy = 4;

  const normalMap = heightCanvasToNormalTexture(hC, 2.1, 3);
  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);

  sharedFurPbr = { map, normalMap, roughnessMap };
  return sharedFurPbr;
}

let sharedFabricPbr = null;
export function getTailoredFabricPbrMaps() {
  if (sharedFabricPbr) return sharedFabricPbr;
  const size = 256;
  const { canvas: aC, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);
  const { canvas: rC, ctx: rCtx } = makeCanvas(size, size);

  aCtx.fillStyle = '#dcd8d2';
  aCtx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, size, size);

  // Crisp 1920s herringbone/twill woven cloth weave + subtle tailoring sheen
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const diag = ((x + y) % 8 < 4) ? 1 : -1;
      const micro = (hash2(x, y, 811) - 0.5) * 14;
      const v = Math.max(150, Math.min(248, Math.round(208 + diag * 16 + micro)));
      aCtx.fillStyle = `rgb(${v},${v},${Math.round(v * 0.98)})`;
      aCtx.fillRect(x, y, 2, 2);

      const hv = Math.max(40, Math.min(220, Math.round(128 + diag * 42 + micro)));
      hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hCtx.fillRect(x, y, 2, 2);

      const rv = Math.max(120, Math.min(235, Math.round(188 - diag * 24)));
      rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
      rCtx.fillRect(x, y, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(aC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5, 5);

  const normalMap = heightCanvasToNormalTexture(hC, 1.55, 5);
  const roughnessMap = new THREE.CanvasTexture(rC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(5, 5);

  sharedFabricPbr = { map, normalMap, roughnessMap };
  return sharedFabricPbr;
}

let sharedHornPbr = null;
export function getHornPbrMaps() {
  if (sharedHornPbr) return sharedHornPbr;
  const size = 256;
  const { canvas: aC, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: hC, ctx: hCtx } = makeCanvas(size, size);

  for (let y = 0; y < size; y++) {
    const ridge = Math.sin(y * 0.28) * 28 + Math.sin(y * 0.72) * 12;
    const v = Math.max(110, Math.min(242, Math.round(192 + ridge)));
    aCtx.fillStyle = `rgb(${v}, ${Math.round(v * 0.95)}, ${Math.round(v * 0.86)})`;
    aCtx.fillRect(0, y, size, 1);

    const hv = Math.max(20, Math.min(240, Math.round(128 + ridge * 2.4)));
    hCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    hCtx.fillRect(0, y, size, 1);
  }
  const map = new THREE.CanvasTexture(aC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  const normalMap = heightCanvasToNormalTexture(hC, 2.4, 2);
  sharedHornPbr = { map, normalMap };
  return sharedHornPbr;
}

// Photorealistic Procedural Eye Iris Texture (dark limbal ring, radial fibrous iris, crisp pupil, dual catchlights!)
const irisTexCache = new Map();
export function getIrisTexture(eyeColorHex = 0xd98a2b) {
  if (irisTexCache.has(eyeColorHex)) return irisTexCache.get(eyeColorHex);
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const cx = 128;
  const cy = 128;

  const col = new THREE.Color(eyeColorHex);
  const rBase = Math.round(col.r * 255);
  const gBase = Math.round(col.g * 255);
  const bBase = Math.round(col.b * 255);

  // Dark outer limbal ring -> bright mid-iris -> warm amber inner collarette
  const grad = ctx.createRadialGradient(cx, cy, 18, cx, cy, 124);
  grad.addColorStop(0, '#070606');
  grad.addColorStop(0.28, '#0c0806');
  grad.addColorStop(0.42, `rgb(${Math.min(255, rBase + 55)}, ${Math.min(255, gBase + 45)}, ${Math.min(255, bBase + 20)})`);
  grad.addColorStop(0.76, `rgb(${rBase}, ${gBase}, ${bBase})`);
  grad.addColorStop(0.93, `rgb(${Math.round(rBase * 0.25)}, ${Math.round(gBase * 0.25)}, ${Math.round(bBase * 0.25)})`);
  grad.addColorStop(1, '#090707');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // 96 radial fibrous iris stroma strands
  for (let i = 0; i < 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const bright = hash2(i, 3, 619);
    ctx.strokeStyle = bright > 0.5
      ? `rgba(255, 240, 200, ${0.14 + bright * 0.22})`
      : `rgba(12, 8, 6, ${0.18 + bright * 0.22})`;
    ctx.lineWidth = 1.4 + bright * 1.8;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * 34, cy + Math.sin(a) * 34);
    ctx.lineTo(cx + Math.cos(a) * 114, cy + Math.sin(a) * 114);
    ctx.stroke();
  }

  // Deep black pupil center
  ctx.fillStyle = '#030303';
  ctx.beginPath();
  ctx.arc(cx, cy, 44, 0, Math.PI * 2);
  ctx.fill();

  // Warm overhead lamp specular catchlight + cool window glint
  ctx.fillStyle = 'rgba(255, 245, 220, 0.92)';
  ctx.beginPath();
  ctx.ellipse(cx + 26, cy - 28, 16, 12, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(180, 220, 255, 0.45)';
  ctx.beginPath();
  ctx.arc(cx - 28, cy + 24, 7, 0, Math.PI * 2);
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  irisTexCache.set(eyeColorHex, tex);
  return tex;
}

// Soft Floor Perimeter Ambient Occlusion Overlay (grounds walls, booths, barrels & bar into floor!)
export function createFloorAOTexture() {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(128, 128, 48, 128, 128, 134);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.18)');
  g.addColorStop(0.88, 'rgba(0,0,0,0.58)');
  g.addColorStop(1, 'rgba(0,0,0,0.82)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

// Authentic Clay Casino Poker Chip Face & Striped Edge Texture (neutral multiply so each stack keeps its casino color!)
export function createPokerChipTexture() {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.fillStyle = '#e8e2d8';
  ctx.fillRect(0, 0, size, size);

  // 6 classic ivory edge stripes around chip circumference
  ctx.save();
  ctx.translate(64, 64);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 10;
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 42, Math.sin(a) * 42);
    ctx.lineTo(Math.cos(a) * 64, Math.sin(a) * 64);
    ctx.stroke();
  }
  // Recessed inner cream medallion ring
  ctx.fillStyle = '#efe3c6';
  ctx.beginPath();
  ctx.arc(0, 0, 34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#7a5a26';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#3a2410';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('1924', 0, 1);
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
