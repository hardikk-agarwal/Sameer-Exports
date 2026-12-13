// Fingerprint of what the catalogue PDF is made from. catalogue-pdf.mjs stores it in src/data/catalogue-pdf.json and
// `npm run check` compares it, so a PDF left behind by a change to the data, the photos or the company facts is caught.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';

// Checkouts on Windows may have CRLF line endings.
const text = async (file) => (await readFile(file, 'utf8')).replace(/\r\n/g, '\n');

export const pdfSources = async () => {
  const catalogue = JSON.parse(await text('src/data/catalogue.json'));
  const meta = JSON.parse(await text('src/data/image-meta.json'));
  // Only the product images: a new photograph, portrait or certificate preview doesn't change the PDF.
  const images = Object.entries(meta).filter(([key]) => key in catalogue.products || key.startsWith('t:'));
  const files = await Promise.all(['src/data/site.ts', 'src/data/mark.json', 'scripts/catalogue-pdf.mjs', 'scripts/catalogue-pdf.css'].map(text));
  const hash = createHash('sha256');
  for (const part of [JSON.stringify(catalogue), JSON.stringify(images), ...files]) hash.update(part);
  return hash.digest('hex').slice(0, 16);
};
