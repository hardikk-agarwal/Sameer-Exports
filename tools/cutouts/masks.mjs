// Product masks for photos already in catalogue/site/p: greyscale PNGs at the photo's size in catalogue/site/mask,
// which scripts/build-images.mjs uses so bright chrome and polished brass are never cut away as backdrop.
// Usage (in tools/cutouts): node masks.mjs SE-1234,SE-5678 [--out <folder>]
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { REPO, segment } from './segment.mjs';

const codes = (process.argv[2] ?? '').split(',').filter(Boolean);
if (!codes.length) throw new Error('Give item codes, e.g. node masks.mjs SE-1234,SE-5678');
const outIdx = process.argv.indexOf('--out');
const OUT = outIdx > 0 ? path.resolve(process.argv[outIdx + 1]) : path.join(REPO, 'catalogue/site/mask');
mkdirSync(OUT, { recursive: true });
for (const code of codes) {
  const { data, info } = await sharp(path.join(REPO, 'catalogue/site/p', `${code}.jpg`)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const mask = await segment(data, info.width, info.height);
  await sharp(mask, { raw: { width: info.width, height: info.height, channels: 1 } }).png({ compressionLevel: 9 }).toFile(path.join(OUT, `${code}.png`));
  console.log(code, `${info.width}x${info.height}`, '->', path.join(OUT, `${code}.png`));
}
