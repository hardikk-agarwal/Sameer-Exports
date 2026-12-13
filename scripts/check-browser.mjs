// Opens every page of the built site in headless Edge (or Chrome), served with the site's own headers, on a phone
// (360 px), a tablet (820 px) and a desktop (1440 px). Reports sideways scrolling, files that fail to load,
// Content-Security-Policy violations and script errors, and on the phone text under 12 px and tap targets under 24 px
// (WCAG 2.2). Then it tries the search, the quote list and the phone menu. If you change those on purpose, update the
// steps at the end. Usage: npm run build, then npm run check:browser. Exits with code 1 if anything fails.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const DIST = path.resolve('dist');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.pdf': 'application/pdf', '.txt': 'text/plain', '.xml': 'application/xml' };
// The "/*" headers of public/_headers. This server is plain http, so without HSTS and upgrade-insecure-requests.
const block = (await readFile('public/_headers', 'utf8')).split(/\r?\n\s*\r?\n/).map((b) => b.split(/\r?\n/).filter(Boolean)).find((b) => b[0].trim() === '/*') ?? [];
const headers = Object.fromEntries(block.slice(1).map((l) => l.trim().split(/:\s(.*)/s).slice(0, 2)));
delete headers['Strict-Transport-Security'];
headers['Content-Security-Policy'] = headers['Content-Security-Policy']?.replace(/;\s*upgrade-insecure-requests/, '');

const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  let file = path.join(DIST, decodeURIComponent(pathname));
  let status = 200;
  try {
    if (!file.startsWith(DIST)) throw new Error('outside dist');
    if ((await stat(file)).isDirectory()) file = path.join(file, 'index.html');
    await stat(file);
  } catch {
    file = path.join(DIST, '404.html');
    status = 404;
  }
  const type = pathname === '/speculation-rules.json' ? 'application/speculationrules+json' : (TYPES[path.extname(file)] ?? 'application/octet-stream');
  res.writeHead(status, { ...headers, 'Content-Type': type });
  res.end(await readFile(file));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

const sitemap = await readFile(path.join(DIST, 'sitemap.xml'), 'utf8');
const paths = [...sitemap.matchAll(/<loc>https?:\/\/[^/<]+(\/[^<]*)<\/loc>/g)].map((m) => m[1]);
const launch = async () => {
  // Edge or Chrome as installed; otherwise Playwright's Chromium (npx playwright-core install chromium).
  for (const channel of ['msedge', 'chrome', undefined]) {
    try {
      return await chromium.launch({ channel });
    } catch {}
  }
  throw new Error('Needs Microsoft Edge or Google Chrome installed (or run npx playwright-core install chromium).');
};
const browser = await launch();
const DEVICES = [
  { name: 'phone', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'tablet', viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
  { name: 'desktop', viewport: { width: 1440, height: 900 } },
];
const found = new Map();
const note = (key, where) => found.set(key, [...(found.get(key) ?? []), where]);
const watch = (page, device, at) => {
  // Failed loads are reported by the response and requestfailed handlers.
  page.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && note(`${device}: console error: ${m.text().slice(0, 200)}`, at()));
  page.on('pageerror', (e) => note(`${device}: script error: ${e.message.slice(0, 200)}`, at()));
  page.on('requestfailed', (r) => note(`${device}: failed to load ${r.url().replace(base, '')}`, at()));
  page.on('response', (r) => r.status() >= 400 && !r.url().includes('/no-such-page/') && note(`${device}: HTTP ${r.status()} for ${r.url().replace(base, '')}`, at()));
};

for (const { name: deviceName, ...options } of DEVICES) {
  const device = { name: deviceName };
  const context = await browser.newContext({ ...options, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  let current = '';
  watch(page, device.name, () => current);
  for (const p of [...paths, '/no-such-page/']) {
    current = p;
    const response = await page.goto(base + p, { waitUntil: 'load' });
    if (p === '/no-such-page/' && response.status() !== 404) note(`${device.name}: a missing page answers ${response.status()}, not 404`, p);
    const r = await page.evaluate(async (phone) => {
      for (const img of document.images) img.loading = 'eager';
      await Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((done) => { img.addEventListener('load', done, { once: true }); img.addEventListener('error', done, { once: true }); setTimeout(done, 10000); }))));
      await document.fonts.ready;
      const name = (el) => `${el.tagName.toLowerCase()}${typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/)[0]}` : ''}`;
      const edge = document.documentElement.clientWidth;
      const out = { scroll: document.documentElement.scrollWidth - edge, wide: [], broken: [], small: [], taps: [] };
      if (out.scroll > 0) for (const el of document.body.querySelectorAll('*')) { const b = el.getBoundingClientRect(); if (b.width && b.right > edge + 1 && getComputedStyle(el).position !== 'fixed') out.wide.push(name(el)); }
      for (const img of document.images) if (img.complete && !img.naturalWidth && (img.currentSrc || img.getAttribute('src'))) out.broken.push(img.currentSrc || img.src);
      if (phone) {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          const el = walker.currentNode.parentElement;
          if (!walker.currentNode.textContent.trim() || !el || el.closest('.visually-hidden, [hidden], svg')) continue;
          const b = el.getBoundingClientRect();
          if (b.width && b.height && parseFloat(getComputedStyle(el).fontSize) < 12) out.small.push(`${name(el)} (${getComputedStyle(el).fontSize})`);
        }
        for (const el of document.querySelectorAll('a[href], button, input, select, textarea, summary, [role="button"]')) {
          const b = el.getBoundingClientRect(), cs = getComputedStyle(el);
          if (!b.width || !b.height || cs.visibility === 'hidden' || el.closest('[inert], [hidden], .visually-hidden')) continue;
          // WCAG 2.5.8 leaves links inside a sentence out; a control's label is part of its target.
          if (cs.display === 'inline' && el.closest('p, li, dd, td, figcaption')) continue;
          const boxes = [b, ...[...(el.labels ?? [])].map((l) => l.getBoundingClientRect())];
          const w = Math.max(...boxes.map((x) => x.width)), h = Math.max(...boxes.map((x) => x.height));
          if (w < 24 || h < 24) out.taps.push(`${name(el)} ${Math.round(w)}x${Math.round(h)}`);
        }
      }
      return out;
    }, device.name === 'phone');
    if (r.scroll > 0) note(`${device.name}: page scrolls sideways (${[...new Set(r.wide)].slice(0, 3).join(', ')} past the right edge)`, p);
    for (const src of r.broken) note(`${device.name}: image does not show: ${src.replace(base, '')}`, p);
    for (const s of new Set(r.small)) note(`phone: text under 12 px: ${s}`, p);
    for (const t of new Set(r.taps)) note(`phone: tap target under 24 px: ${t}`, p);
  }
  await context.close();
}

// What visitors do: search, the quote list, the phone menu.
const steps = [];
const step = async (label, fn) => {
  try {
    await fn();
    steps.push(`ok   ${label}`);
  } catch (e) {
    note(`step failed: ${label} (${e.message.split('\n')[0]})`, 'steps');
    steps.push(`FAIL ${label}`);
  }
};
{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  watch(page, 'desktop', () => 'steps');
  await step('search from the header finds "knocker"', async () => {
    await page.goto(`${base}/`, { waitUntil: 'load' });
    await page.click('[data-search-open]');
    await page.keyboard.type('knocker');
    await page.waitForSelector('[data-search] [data-finder-list] a');
  });
  const range = paths.find((p) => /^\/products\/[^/]+\/$/.test(p));
  await step(`"Add to quote list" on ${range} fills the quote form`, async () => {
    await page.goto(base + range, { waitUntil: 'load' });
    await page.locator('button[data-pick]').first().click();
    await page.waitForSelector('[data-quote-bar]:not([hidden])');
    await page.goto(`${base}/contact/`, { waitUntil: 'load' });
    if (!(await page.inputValue('#message')).includes('SE-')) throw new Error('no item code in the message');
  });
  await context.close();
}
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(10000);
  watch(page, 'phone', () => 'steps');
  await step('phone menu opens and its search finds "hinge"', async () => {
    await page.goto(`${base}/about/`, { waitUntil: 'load' });
    await page.click('[data-menu-toggle]');
    await page.fill('#menu-search', 'hinge');
    await page.waitForSelector('#mobile-menu [data-finder-list] a');
  });
  await context.close();
}
await browser.close();
server.close();

console.log(`${paths.length} pages and a missing page at 360, 820 and 1440 px\n${steps.join('\n')}`);
if (found.size) {
  console.log(`${found.size} problem${found.size > 1 ? 's' : ''}:`);
  for (const [key, where] of found) console.log(`  ${key}  [${[...new Set(where)].slice(0, 4).join(' ')}${new Set(where).size > 4 ? ` and ${new Set(where).size - 4} more pages` : ''}]`);
  process.exitCode = 1;
} else console.log('No problems found.');
