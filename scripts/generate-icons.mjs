import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buffer) {
  let c = ~0;
  for (const byte of buffer) {
    c ^= byte;
    for (let i = 0; i < 8; i += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const name = Buffer.from(type);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, crc]);
}

function blend(pixels, size, x, y, color, alpha) {
  if (x < 0 || y < 0 || x >= size || y >= size || alpha <= 0) return;
  const i = (y * size + x) * 4;
  const a = Math.max(0, Math.min(1, alpha));
  const dstA = pixels[i + 3] / 255;
  const outA = a + dstA * (1 - a);
  if (outA <= 0) return;
  for (let c = 0; c < 3; c += 1) {
    const dst = pixels[i + c] / 255;
    const src = color[c] / 255;
    pixels[i + c] = Math.round(((src * a + dst * dstA * (1 - a)) / outA) * 255);
  }
  pixels[i + 3] = Math.round(outA * 255);
}

function paint(size) {
  const pixels = Buffer.alloc(size * size * 4, 0);
  const bg = [14, 14, 16];
  const gold = [230, 177, 90];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) pixels.set([...bg, 255], (y * size + x) * 4);
  }
  const margin = size * 0.23;
  const arm = size * 0.16;
  const thick = Math.max(2, size * 0.028);
  const corners = [
    [margin, margin, 1, 1],
    [size - margin, margin, -1, 1],
    [margin, size - margin, 1, -1],
    [size - margin, size - margin, -1, -1],
  ];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      for (const [cx, cy, sx, sy] of corners) {
        const dx = (x - cx) * sx;
        const dy = (y - cy) * sy;
        const onH = dx >= -thick && dx <= arm && Math.abs(dy) <= thick / 2;
        const onV = dy >= -thick && dy <= arm && Math.abs(dx) <= thick / 2;
        if (onH || onV) blend(pixels, size, x, y, gold, 1);
      }
    }
  }
  const cx = size / 2;
  const cy = size * 0.52;
  const radius = size * 0.145;
  const stroke = Math.max(2, size * 0.03);
  const dot = size * 0.045;
  for (let y = Math.floor(cy - radius - stroke); y <= cy + radius + stroke; y += 1) {
    for (let x = Math.floor(cx - radius - stroke); x <= cx + radius + stroke; x += 1) {
      const d = Math.hypot(x - cx, y - cy);
      if (Math.abs(d - radius) <= stroke / 2) blend(pixels, size, x, y, gold, 1);
      else if (d < dot) blend(pixels, size, x, y, gold, 1);
    }
  }
  return pixels;
}

function png(size) {
  const rawRows = paint(size);
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    rawRows.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const dir = path.resolve('public/icons');
fs.mkdirSync(dir, { recursive: true });
for (const size of [180, 192, 512]) {
  fs.writeFileSync(path.join(dir, `icon-${size}.png`), png(size));
}
console.log('icons ready');
