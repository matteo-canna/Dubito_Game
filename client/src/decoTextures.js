import * as THREE from 'three';

// Texture art déco disegnate su canvas: tappeto, carta da parati, panno del tavolo e dorsi delle carte.

export const FELT_STYLES = {
  verde: { label: 'Verde bisca', inner: '#1f5a3e', mid: '#154330', edge: '#0a2218', gold: '222,178,104' },
  bordeaux: { label: 'Bordeaux', inner: '#6a1c26', mid: '#48111a', edge: '#23070c', gold: '228,186,116' },
  notte: { label: 'Blu notte', inner: '#1f3d63', mid: '#152b49', edge: '#091426', gold: '214,190,140' },
  fumo: { label: 'Nero fumo', inner: '#3a3634', mid: '#262321', edge: '#100f0e', gold: '220,172,96' }
};

export const BACK_STYLES = {
  cremisi: { label: 'Cremisi', a: '#7a1a1c', b: '#2a0709', ink: '#e0b05c' },
  pavone: { label: 'Pavone', a: '#12605c', b: '#062422', ink: '#e6c37a' },
  mezzanotte: { label: 'Mezzanotte', a: '#263c78', b: '#0b1330', ink: '#d9c79a' },
  avorio: { label: 'Avorio', a: '#e2d1a8', b: '#b89a62', ink: '#5a1417' }
};

function canvasOf(w, h = w) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d')];
}

function toTexture(canvas, { srgb = true, repeat = null, anisotropy = 8 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  if (repeat) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(...repeat);
  }
  return tex;
}

function speckle(ctx, size, count, light, dark, dot = 2) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = i % 2 ? light : dark;
    ctx.fillRect(Math.random() * size, Math.random() * size, dot, dot);
  }
}

function deepenEdges(ctx, size, alpha) {
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.2, size / 2, size / 2, size * 0.72);
  g.addColorStop(0, 'rgba(0,0,0,0)');
  g.addColorStop(1, `rgba(0,0,0,${alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
}

// Ventaglio a gradoni: il motivo che lega tappeto, carta da parati e interfaccia.
function fan(ctx, x, y, r, { from = Math.PI, to = Math.PI * 2, rays = 9, rings = 3, color, width = 2 }) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  for (let k = 0; k < rings; k++) {
    ctx.beginPath();
    ctx.arc(x, y, r * (1 - k * 0.12), from, to);
    ctx.stroke();
  }
  const inner = r * 0.2;
  const outer = r * (1 - (rings - 1) * 0.12);
  for (let k = 0; k <= rays; k++) {
    const a = from + ((to - from) * k) / rays;
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner);
    ctx.lineTo(x + Math.cos(a) * outer, y + Math.sin(a) * outer);
    ctx.stroke();
  }
}

export function createDecoRug() {
  const S = 1024;
  const [canvas, ctx] = canvasOf(S);
  const gold = 'rgba(196,150,84,0.78)';
  const dim = 'rgba(196,150,84,0.30)';
  ctx.fillStyle = '#3d0f16';
  ctx.fillRect(0, 0, S, S);

  // Bordo a gradoni: inchiostro, oro, petrolio.
  const frame = (inset, width, color) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.strokeRect(inset, inset, S - inset * 2, S - inset * 2);
  };
  frame(26, 52, '#14100f');
  frame(56, 5, gold);
  frame(96, 70, '#12322f');
  frame(134, 5, gold);
  frame(146, 2, dim);

  // Ventagli nel bordo petrolio.
  for (const turn of [0, 1, 2, 3]) {
    ctx.save();
    ctx.translate(S / 2, S / 2);
    ctx.rotate((turn * Math.PI) / 2);
    for (let i = -4; i <= 4; i++) {
      fan(ctx, i * 82, -S / 2 + 127, 38, { rays: 6, rings: 2, color: 'rgba(196,150,84,0.62)', width: 2 });
    }
    // Quarto di sole in ogni angolo del campo.
    ctx.translate(-S / 2 + 160, -S / 2 + 160);
    ctx.fillStyle = 'rgba(20,16,15,0.75)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 176, 0, Math.PI / 2);
    ctx.fill();
    fan(ctx, 0, 0, 176, { from: 0, to: Math.PI / 2, rays: 8, rings: 3, color: gold, width: 3 });
    ctx.restore();
  }

  // Raggiera centrale: sta quasi tutta sotto il tavolo, si vede solo la corona.
  ctx.save();
  ctx.translate(S / 2, S / 2);
  for (let i = 0; i < 48; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(20,16,15,0.38)' : 'rgba(96,26,34,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, i % 4 === 0 ? 338 : 306, (i / 48) * Math.PI * 2, ((i + 1) / 48) * Math.PI * 2);
    ctx.fill();
  }
  for (const [r, w, c] of [[348, 4, gold], [306, 2, dim], [230, 3, dim]]) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  speckle(ctx, S, 60000, 'rgba(255,225,190,0.045)', 'rgba(0,0,0,0.12)');
  deepenEdges(ctx, S, 0.35);

  const [weave, wctx] = canvasOf(256);
  const img = wctx.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      img.data[i] = 128 + Math.cos((x / 256) * Math.PI * 2 * 64) * 40;
      img.data[i + 1] = 128 + Math.cos((y / 256) * Math.PI * 2 * 64) * 40;
      img.data[i + 2] = 235;
      img.data[i + 3] = 255;
    }
  }
  wctx.putImageData(img, 0, 0);
  return { map: toTexture(canvas), normalMap: toTexture(weave, { srgb: false, repeat: [6, 6] }) };
}

export function createDecoWallpaper() {
  const S = 512;
  const [canvas, ctx] = canvasOf(S);
  ctx.fillStyle = '#17403d';
  ctx.fillRect(0, 0, S, S);
  // Squame a ventaglio sfalsate: ogni fila copre la base di quella sopra.
  const r = S / 4;
  for (let row = -1; row <= 9; row++) {
    for (let col = -1; col <= 2; col++) {
      const x = col * r * 2 + (row % 2 ? r : 0);
      const y = (row * r) / 1;
      const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
      g.addColorStop(0, '#0f2c2b');
      g.addColorStop(1, '#1d4f4a');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI, Math.PI * 2);
      ctx.lineTo(x, y + r * 0.02);
      ctx.fill();
      fan(ctx, x, y, r - 2, { rays: 8, rings: 3, color: 'rgba(201,160,94,0.62)', width: 2.2 });
    }
  }
  speckle(ctx, S, 9000, 'rgba(255,240,210,0.035)', 'rgba(0,0,0,0.12)', 3);
  return toTexture(canvas, { repeat: [7, 2] });
}

export function createDecoFelt(styleId = 'verde') {
  const style = FELT_STYLES[styleId] || FELT_STYLES.verde;
  const S = 1024;
  const C = S / 2;
  const gold = (a) => `rgba(${style.gold},${a})`;
  const [canvas, ctx] = canvasOf(S);
  const g = ctx.createRadialGradient(C, C, 40, C, C, C);
  g.addColorStop(0, style.inner);
  g.addColorStop(0.6, style.mid);
  g.addColorStop(1, style.edge);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  speckle(ctx, S, 46000, 'rgba(255,255,255,0.035)', 'rgba(0,0,0,0.085)');

  ctx.translate(C, C);
  const ring = (r, w, a) => {
    ctx.strokeStyle = gold(a);
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  };
  ring(404, 5, 0.36);
  ring(392, 1.6, 0.26);
  // Corona di ventagli lungo il bordo.
  for (let i = 0; i < 24; i++) {
    ctx.save();
    ctx.rotate((i / 24) * Math.PI * 2);
    fan(ctx, 0, -392, 44, { from: 0, to: Math.PI, rays: 6, rings: 2, color: gold(0.17), width: 1.8 });
    ctx.restore();
  }
  // Medaglione: raggi a gradoni e insegna, orientata verso chi gioca.
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    const r1 = i % 6 === 0 ? 236 : i % 3 === 0 ? 218 : 202;
    ctx.strokeStyle = gold(i % 6 === 0 ? 0.34 : 0.18);
    ctx.lineWidth = i % 6 === 0 ? 3 : 1.6;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 184, Math.sin(a) * 184);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }
  ring(184, 4, 0.36);
  ring(174, 1.6, 0.24);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = gold(0.4);
  ctx.font = '78px "Limelight", Georgia, serif';
  ctx.fillText('Dubito!', 0, 4, 300);
  ctx.font = '22px "Limelight", Georgia, serif';
  ctx.fillText('dal 1924', 0, 64);

  const [bump, bctx] = canvasOf(256);
  bctx.fillStyle = '#8080ff';
  bctx.fillRect(0, 0, 256, 256);
  speckle(bctx, 256, 14000, 'rgba(160,140,255,0.55)', 'rgba(96,116,255,0.55)', 1.5);
  return { map: toTexture(canvas), normalMap: toTexture(bump, { srgb: false, repeat: [8, 8] }) };
}

const backCache = new Map();
let currentBack = 'cremisi';
let backTexture = null;

function paintBack(styleId) {
  const style = BACK_STYLES[styleId] || BACK_STYLES.cremisi;
  const [canvas, ctx] = canvasOf(512, 720);
  ctx.fillStyle = '#e9dcc2';
  ctx.fillRect(0, 0, 512, 720);
  const g = ctx.createRadialGradient(256, 360, 30, 256, 360, 430);
  g.addColorStop(0, style.a);
  g.addColorStop(1, style.b);
  ctx.fillStyle = g;
  ctx.fillRect(22, 22, 468, 676);
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = 6;
  ctx.strokeRect(34, 34, 444, 652);
  ctx.lineWidth = 2;
  ctx.strokeRect(46, 46, 420, 628);
  ctx.save();
  ctx.beginPath();
  ctx.rect(47, 47, 418, 626);
  ctx.clip();
  // Due soli contrapposti, dorso leggibile anche capovolto.
  for (const flip of [0, 1]) {
    ctx.save();
    ctx.translate(256, 360);
    ctx.rotate(flip * Math.PI);
    ctx.globalAlpha = 0.5;
    fan(ctx, 0, 314, 300, { rays: 20, rings: 4, color: style.ink, width: 2.4 });
    ctx.globalAlpha = 0.85;
    fan(ctx, 0, 314, 120, { rays: 10, rings: 3, color: style.ink, width: 3 });
    ctx.restore();
  }
  ctx.restore();
  ctx.fillStyle = style.b;
  ctx.strokeStyle = style.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(256, 252);
  ctx.lineTo(364, 360);
  ctx.lineTo(256, 468);
  ctx.lineTo(148, 360);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = style.ink;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '104px "Limelight", Georgia, serif';
  ctx.fillText('D!', 256, 366);
  return canvas;
}

function backCanvas(styleId) {
  if (!backCache.has(styleId)) backCache.set(styleId, paintBack(styleId));
  return backCache.get(styleId);
}

// Un'unica texture condivisa da tutti i mazzi: cambiare dorso aggiorna ogni carta gia' in scena.
export function getCardBackTexture() {
  if (!backTexture) backTexture = toTexture(backCanvas(currentBack), { anisotropy: 4 });
  return backTexture;
}

export function setCardBackStyle(styleId) {
  if (!BACK_STYLES[styleId]) return;
  currentBack = styleId;
  if (backTexture) {
    backTexture.image = backCanvas(styleId);
    backTexture.needsUpdate = true;
  }
}

export function getBackPreview(styleId) {
  return backCanvas(styleId).toDataURL('image/webp', 0.8);
}

// Fronte di un sipario a pieghe vere: niente texture, la luce fa il lavoro.
export function createDrapeGeometry(width, height, folds = 9, depth = 0.07, gather = 0) {
  const geo = new THREE.PlaneGeometry(width, height, folds * 8, 10);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / width + 0.5;
    const v = pos.getY(i) / height + 0.5;
    const wave = Math.sin(u * folds * Math.PI * 2 + Math.sin(v * 3 + u * 9) * 0.35);
    // Raccolta a meta' altezza, come se un cordone la stringesse.
    const pinch = gather * Math.exp(-(((v - 0.36) / 0.16) ** 2));
    pos.setX(i, (u - 0.5) * width * (1 - pinch));
    pos.setZ(i, wave * depth * (0.55 + 0.45 * (1 - v)) + pinch * 0.05);
  }
  geo.computeVertexNormals();
  return geo;
}
