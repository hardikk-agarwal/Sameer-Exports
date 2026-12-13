// A new product photo -> the piece on white, cropped, with its mask: catalogue/site/p (<= 1040 px), t (<= 640 px) and mask.
// The piece stays as photographed; only the backdrop goes. Small islands (bits of backdrop) are dropped.
// Usage (in tools/cutouts): node cutout.mjs <photo> SE-55001 [--crop left,top,right,bottom] [--out <folder>]
//   --crop trims fractions off the photo's edges first (e.g. 0,0.17,0,0 drops a cluttered top strip).
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { REPO, segment } from './segment.mjs';

const [photo, code] = process.argv.slice(2);
if (!photo || !/^SE-\d+$/.test(code ?? '')) throw new Error('Usage: node cutout.mjs <photo> SE-55001 [--crop l,t,r,b] [--out <folder>]');
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; };
const crop = arg('--crop')?.split(',').map(Number);
const outRoot = arg('--out') ? path.resolve(arg('--out')) : path.join(REPO, 'catalogue/site');
for (const d of ['p', 't', 'mask']) mkdirSync(path.join(outRoot, d), { recursive: true });

let img = sharp(photo).rotate();
const meta = await img.metadata();
// metadata() gives the stored size; EXIF orientations 5-8 turn the photo a quarter.
const [mw, mh] = (meta.orientation ?? 1) >= 5 ? [meta.height, meta.width] : [meta.width, meta.height];
if (crop) {
  const [cl, ct, cr, cb] = crop, l = Math.round(mw * cl), t = Math.round(mh * ct);
  img = img.extract({ left: l, top: t, width: mw - l - Math.round(mw * cr), height: mh - t - Math.round(mh * cb) });
}
const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
const W = info.width, H = info.height;
const mask = await segment(data, W, H);

// Keep the solid pieces (>= 5% of the largest), grown a few px so their soft edges stay.
const lab = new Int32Array(W * H).fill(-1), areas = [];
for (let i = 0; i < W * H; i++) {
  if (mask[i] < 128 || lab[i] >= 0) continue;
  const id = areas.length, st = [i]; let area = 0; lab[i] = id;
  while (st.length) {
    const p = st.pop(); area++;
    const x = p % W, y = (p / W) | 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const q = ny * W + nx; if (mask[q] >= 128 && lab[q] < 0) { lab[q] = id; st.push(q); }
    }
  }
  areas.push(area);
}
const minArea = Math.max(0.05 * Math.max(0, ...areas), 200), R = Math.max(3, Math.round(Math.max(W, H) / 250));
const grown = new Uint8Array(W * H);
for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
  const l = lab[y * W + x]; if (l < 0 || areas[l] < minArea) continue;
  for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H) grown[ny * W + nx] = 1; }
}

// Composite onto white through the mask; crop to the piece with a 7% margin.
const out = Buffer.alloc(W * H * 3), alpha = Buffer.alloc(W * H);
let x0 = W, y0 = H, x1 = -1, y1 = -1;
for (let i = 0; i < W * H; i++) {
  let a = grown[i] ? Math.min(1, Math.max(0, (mask[i] / 255 - 0.08) / 0.84)) : 0;
  a = a * a * (3 - 2 * a);
  alpha[i] = Math.round(a * 255);
  for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.round(data[i * 3 + k] * a + 255 * (1 - a));
  if (a > 0.1) { const x = i % W, y = (i / W) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
}
if (x1 < 0) throw new Error('No product found in the photo.');
const pad = Math.round(Math.max(x1 - x0 + 1, y1 - y0 + 1) * 0.07);
const box = { left: Math.max(0, x0 - pad), top: Math.max(0, y0 - pad) };
box.width = Math.min(W, x1 + pad + 1) - box.left;
box.height = Math.min(H, y1 + pad + 1) - box.top;
const ext = { top: Math.max(0, pad - (y0 - box.top)), bottom: Math.max(0, pad - (box.top + box.height - 1 - y1)), left: Math.max(0, pad - (x0 - box.left)), right: Math.max(0, pad - (box.left + box.width - 1 - x1)) };
const piece = await sharp(out, { raw: { width: W, height: H, channels: 3 } }).extract(box).extend({ ...ext, background: '#ffffff' }).png().toBuffer();
const pieceMask = await sharp(alpha, { raw: { width: W, height: H, channels: 1 } }).extract(box).extend({ ...ext, background: '#000000' }).png().toBuffer();

const fit = (long) => ({ width: long, height: long, fit: 'inside', withoutEnlargement: true, kernel: 'lanczos3' });
const p = await sharp(piece).resize(fit(1040)).jpeg({ quality: 92, mozjpeg: true }).toFile(path.join(outRoot, 'p', `${code}.jpg`));
await sharp(piece).resize(fit(640)).jpeg({ quality: 90, mozjpeg: true }).toFile(path.join(outRoot, 't', `${code}.jpg`));
await sharp(pieceMask).resize(p.width, p.height, { fit: 'fill' }).png({ compressionLevel: 9 }).toFile(path.join(outRoot, 'mask', `${code}.png`));
const touches = [x0 <= 2 && 'left', y0 <= 2 && 'top', x1 >= W - 3 && 'right', y1 >= H - 3 && 'bottom'].filter(Boolean);
console.log(code, `photo ${W}x${H}`, `-> p ${p.width}x${p.height}`, touches.length ? `(piece touches the ${touches.join(', ')} edge: check it is not cut off)` : '');
