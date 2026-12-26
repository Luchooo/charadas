// Genera los íconos PNG sin dependencias: node src/icons.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const inRound = (x, y, w, h, r) => {
  const dx = Math.max(Math.abs(x) - (w / 2 - r), 0);
  const dy = Math.max(Math.abs(y) - (h / 2 - r), 0);
  return Math.abs(x) <= w / 2 && Math.abs(y) <= h / 2 && Math.hypot(dx, dy) <= r;
};
const inTriangle = (x, y, cy, dir) => {
  const t = (y - cy) * dir + 0.055; // 0 en la base, 0.11 en la punta
  return t >= 0 && t <= 0.11 && Math.abs(x) <= (0.11 - t) * 1.1;
};
// Celular horizontal con flecha arriba (paso) y abajo (correcta)
const color = (x, y) => {
  if (inTriangle(x, y, -0.32, -1) || inTriangle(x, y, 0.32, 1)) return [21, 27, 61];
  if (inRound(x, y, 0.56, 0.32, 0.05)) return [29, 63, 187];
  if (inRound(x, y, 0.64, 0.4, 0.09)) return [21, 27, 61];
  return [255, 203, 5];
};
const chunk = (type, data) => {
  const body = Buffer.concat([Buffer.from(type), data]);
  const out = Buffer.alloc(body.length + 8);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), body.length + 4);
  return out;
};
const png = (size) => {
  const S = 4;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const sum = [0, 0, 0];
    for (let i = 0; i < S * S; i += 1) {
      const c = color((x + ((i % S) + 0.5) / S) / size - 0.5, (y + (Math.floor(i / S) + 0.5) / S) / size - 0.5);
      c.forEach((v, k) => { sum[k] += v; });
    }
    sum.forEach((v, k) => { raw[y * (size * 3 + 1) + 1 + x * 3 + k] = Math.round(v / (S * S)); });
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0); head.writeUInt32BE(size, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
};
[180, 192, 512].forEach((size) => writeFileSync(new URL(`../icons/icon-${size}.png`, import.meta.url), png(size)));
