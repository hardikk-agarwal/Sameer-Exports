// Contact sheets for choosing photos: numbered thumbnails with file names and pixel sizes (red under 800 px on the long
// side, too small for a sharp cut-out), so a folder of photos can be reviewed as a few images. Prints the numbers too.
// Usage (in tools/cutouts): node sheet.mjs <folder or photos...> [--out <folder>] [--cols 6] [--rows 6] [--size 200]
import sharp from 'sharp';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args.splice(i, 2)[1];
};
const out = path.resolve(option('out', 'sheets'));
const cols = Number(option('cols', 6)), rows = Number(option('rows', 6)), size = Number(option('size', 200));
const files = args.flatMap((a) => (statSync(a).isDirectory() ? readdirSync(a).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort().map((f) => path.join(a, f)) : [a]));
if (!files.length) throw new Error('Usage: node sheet.mjs <folder or photos...> [--out <folder>] [--cols 6] [--rows 6] [--size 200]');
mkdirSync(out, { recursive: true });

const GAP = 8, LABEL = 36, per = cols * rows, FONT = 'font-family="Segoe UI, Arial, sans-serif"';
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const short = (s, n = 30) => (s.length > n ? `${s.slice(0, n - 13)}…${s.slice(-12)}` : s);
for (let s = 0; s * per < files.length; s++) {
  const chunk = files.slice(s * per, (s + 1) * per);
  const layers = [];
  for (const [i, file] of chunk.entries()) {
    const n = s * per + i + 1, name = path.basename(file);
    const x = GAP + (i % cols) * (size + GAP), y = GAP + Math.floor(i / cols) * (size + LABEL + GAP);
    try {
      const meta = await sharp(file).metadata();
      const [w, h] = (meta.orientation ?? 1) >= 5 ? [meta.height, meta.width] : [meta.width, meta.height];
      const thumb = await sharp(file).rotate().resize(size, size, { fit: 'contain', background: '#dcdcdc' }).flatten({ background: '#dcdcdc' }).jpeg().toBuffer();
      const label = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${LABEL}">
        <text x="4" y="15" ${FONT} font-size="15" font-weight="700" fill="#ffd75e">${n}</text>
        <text x="${size - 4}" y="15" text-anchor="end" ${FONT} font-size="12" fill="${Math.max(w, h) < 800 ? '#ff8a8a' : '#c9ced6'}">${w}×${h}</text>
        <text x="4" y="31" ${FONT} font-size="11" fill="#c9ced6">${esc(short(name))}</text></svg>`;
      layers.push({ input: thumb, left: x, top: y }, { input: Buffer.from(label), left: x, top: y + size });
      console.log(`${n}\t${name}\t${w}x${h}`);
    } catch (e) {
      console.log(`${n}\t${name}\tunreadable (${e.message})`);
    }
  }
  const width = GAP + cols * (size + GAP), height = GAP + Math.ceil(chunk.length / cols) * (size + LABEL + GAP);
  const sheet = path.join(out, `sheet-${s + 1}.jpg`);
  await sharp({ create: { width, height, channels: 3, background: '#30343b' } }).composite(layers).jpeg({ quality: 85 }).toFile(sheet);
  console.log(`-> ${sheet} (${width}x${height})`);
}
