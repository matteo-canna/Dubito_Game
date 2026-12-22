import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Pure-Node 512x512 Noir Crimson & Gold PNG icon generator (zero external deps!)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function generateIconPNG(size = 512) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;
  const corner = size * 0.2;

  for (let y = 0; y < size; y++) {
    const rowOff = y * (size * 4 + 1);
    raw[rowOff] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowOff + 1 + x * 4;
      // Rounded macOS squircle mask
      const dx = Math.max(0, Math.abs(x - cx) - (size / 2 - corner));
      const dy = Math.max(0, Math.abs(y - cy) - (size / 2 - corner));
      const dCorner = Math.hypot(dx, dy);
      if (dCorner > corner) {
        raw[idx] = raw[idx + 1] = raw[idx + 2] = raw[idx + 3] = 0;
        continue;
      }

      const distCenter = Math.hypot(x - cx, y - cy) / (size * 0.5);
      // Dark crimson radial pub felt/card background
      let r = Math.round(92 * (1 - distCenter * 0.65) + 18);
      let g = Math.round(16 * (1 - distCenter * 0.65) + 8);
      let b = Math.round(16 * (1 - distCenter * 0.65) + 8);

      // Gold double frame
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      if ((edge > 24 && edge < 36) || (edge > 48 && edge < 54)) {
        r = 224; g = 169; b = 88;
      }

      // Stylized central playing card + crimson spade/diamond emblem
      const inCard = Math.abs(x - cx) < size * 0.22 && Math.abs(y - cy) < size * 0.30;
      if (inCard) {
        r = 240; g = 224; b = 192;
        const cardEdge = Math.min(size * 0.22 - Math.abs(x - cx), size * 0.30 - Math.abs(y - cy));
        if (cardEdge < 8) {
          r = 45; g = 28; b = 16;
        }
        // Central crimson diamond/emblem
        const manhattan = Math.abs(x - cx) / (size * 0.12) + Math.abs(y - cy) / (size * 0.16);
        if (manhattan < 1.0) {
          r = 185; g = 24; b = 28;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const idat = zlib.deflateSync(raw);

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

fs.rmSync('build/icon.iconset', { recursive: true, force: true });
fs.mkdirSync('build/icon.iconset', { recursive: true });
const png = generateIconPNG(512);
fs.writeFileSync('build/icon.png', png);
for (const sz of [16, 32, 128, 256, 512]) {
  fs.writeFileSync(`build/icon.iconset/icon_${sz}x${sz}.png`, generateIconPNG(sz));
  fs.writeFileSync(`build/icon.iconset/icon_${sz}x${sz}@2x.png`, generateIconPNG(sz * 2));
}
console.log('✓ Generated build/icon.png and valid macOS iconset');
