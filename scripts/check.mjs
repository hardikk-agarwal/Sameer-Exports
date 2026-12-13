// Checks the built site (dist/) and the generated files against the rules in AGENTS.md: titles, descriptions, one h1
// and the canonical link on every page; links, anchors and images that resolve; image fingerprints; nothing the
// Content-Security-Policy would block; the sitemap and redirects; generated files left out of date; product masks;
// the lockfile's registry. Usage: npm run build, then npm run check. Exits with code 1 if anything fails.
import { readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { pdfSources } from './pdf-sources.mjs';

const ORIGIN = 'https://brass-builders.com';
const DIST = 'dist';
const PDF = 'public/catalogue/sameer-exports-catalogue-2026.pdf';
const problems = [];
const fail = (where, what) => problems.push(`${where}: ${what}`);
const list = (items, n = 6) => items.slice(0, n).join(', ') + (items.length > n ? ` and ${items.length - n} more` : '');
const exists = (file) => stat(file).then(() => true, () => false);
const walk = async (dir) => (await Promise.all((await readdir(dir, { withFileTypes: true })).map((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)])))).flat();
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] !== '#' ? (ENTITIES[e.toLowerCase()] ?? m) : String.fromCodePoint(/x/i.test(e[1]) ? parseInt(e.slice(2), 16) : Number(e.slice(1)))));
const attrs = (s) => Object.fromEntries([...s.matchAll(/\s([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)].map((m) => [m[1].toLowerCase(), decode(m[2] ?? m[3] ?? m[4] ?? '')]));
const elements = (html) => [...html.matchAll(/<([a-z][a-z0-9-]*)\b([^>]*)>/gi)].map((m) => ({ tag: m[1].toLowerCase(), a: attrs(m[2]) }));
const RESOURCE_RELS = /\b(stylesheet|preload|modulepreload|prefetch|icon|apple-touch-icon|manifest|preconnect|dns-prefetch)\b/;

if (!(await exists(path.join(DIST, 'index.html')))) {
  console.error('No built site in dist/: run npm run build first.');
  process.exit(1);
}

// ---------- Pages ----------
const files = await walk(DIST);
const fileSet = new Set(files.map((f) => `/${path.relative(DIST, f).replace(/\\/g, '/')}`));
const pages = new Map();
for (const file of files.filter((f) => f.endsWith('.html'))) {
  const rel = path.relative(DIST, file).replace(/\\/g, '/');
  const url = rel === '404.html' ? '/404/' : `/${rel.replace(/(^|\/)index\.html$/, '$1')}`;
  const html = await readFile(file, 'utf8');
  // Tags only: the content of scripts (structured data) is checked on its own.
  const body = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1</script>');
  pages.set(url, { html, els: elements(body), ids: new Set([...body.matchAll(/\sid="([^"]+)"/g)].map((m) => decode(m[1]))) });
}

const seen = { title: new Map(), description: new Map() };
const unversioned = new Set();
for (const [url, { html, els, ids }] of pages) {
  const title = decode(html.match(/<title>([^<]*)<\/title>/i)?.[1] ?? '').trim();
  const description = els.find((e) => e.tag === 'meta' && e.a.name === 'description')?.a.content?.trim() ?? '';
  const canonical = els.find((e) => e.tag === 'link' && e.a.rel === 'canonical')?.a.href;
  const h1 = els.filter((e) => e.tag === 'h1').length;
  if (!title) fail(url, 'no <title>');
  else if ([...title].length > 60) fail(url, `title has ${[...title].length} characters, 60 at most: "${title}"`);
  if (!description) fail(url, 'no meta description');
  else if ([...description].length > 160) fail(url, `description has ${[...description].length} characters, 160 at most`);
  if (h1 !== 1) fail(url, `${h1} <h1> headings, one expected`);
  if (canonical !== ORIGIN + url) fail(url, `canonical link ${canonical ?? 'missing'}, expected ${ORIGIN + url}`);
  if (url !== '/404/') {
    for (const [kind, value] of [['title', title], ['description', description]]) {
      if (seen[kind].has(value)) fail(url, `same ${kind} as ${seen[kind].get(value)}`);
      else seen[kind].set(value, url);
    }
  }

  for (const [, open, content] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    const a = attrs(open);
    if (a.src) continue;
    if (a.type === 'application/ld+json') {
      try {
        JSON.parse(content);
      } catch (e) {
        fail(url, `structured data is not valid JSON (${e.message})`);
      }
    } else fail(url, 'inline <script>: the Content-Security-Policy blocks it (no is:inline scripts; keep vite.build.assetsInlineLimit: 0)');
  }

  for (const { tag, a } of els) {
    for (const name of Object.keys(a)) if (name.startsWith('on')) fail(url, `inline event handler ${name} on <${tag}>: the Content-Security-Policy blocks it`);
    if (tag === 'img') {
      if (!('alt' in a)) fail(url, `image without alt: ${a.src}`);
      if (!a.width || !a.height) fail(url, `image without width and height (the page shifts as it loads): ${a.src}`);
    }
    const refs = [];
    if (a.href && (tag === 'a' || tag === 'area' || (tag === 'link' && a.rel !== 'canonical'))) refs.push(a.href);
    if (a.src && tag !== 'a') refs.push(a.src);
    if (a.srcset) refs.push(...a.srcset.split(',').map((s) => s.trim().split(/\s+/)[0]));
    if (tag === 'meta' && a.property === 'og:image') refs.push(a.content);
    for (const ref of refs.filter(Boolean)) {
      if (/^javascript:/i.test(ref)) fail(url, `javascript: link on <${tag}>`);
      if (ref.startsWith('#')) {
        if (ref.length > 1 && !ids.has(decodeURIComponent(ref.slice(1)))) fail(url, `link to ${ref}: no such id on the page`);
        continue;
      }
      if (/^(mailto|tel|data|sms):/i.test(ref)) continue;
      const target = new URL(ref, ORIGIN + url);
      if (target.origin !== ORIGIN) {
        const loads = tag === 'meta' ? false : tag === 'link' ? RESOURCE_RELS.test(a.rel ?? '') : tag !== 'a' && tag !== 'area';
        if (loads) fail(url, `third-party ${tag} ${ref}: the Content-Security-Policy allows this site's own files only`);
        continue;
      }
      const p = decodeURIComponent(target.pathname);
      if (pages.has(p) && p !== '/404/') {
        const hash = decodeURIComponent(target.hash.slice(1));
        if (hash && !pages.get(p).ids.has(hash)) fail(url, `link to ${ref}: no #${hash} on that page`);
      } else if (!fileSet.has(p)) fail(url, `link to ${ref}: no such page or file in dist/`);
      if (p.startsWith('/img/') && !target.searchParams.get('v')) unversioned.add(p);
    }
  }
}
if (unversioned.size) fail('images', `${list([...unversioned])} without ?v=<fingerprint> (cached for a year: take the URL from src/data/photos.ts or catalogue.ts, not a hand-written path)`);

// ---------- Sitemap and robots.txt ----------
const sitemap = await readFile(path.join(DIST, 'sitemap.xml'), 'utf8');
const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1]));
for (const loc of locs) if (!loc.startsWith(`${ORIGIN}/`) || !pages.has(loc.slice(ORIGIN.length))) fail('sitemap.xml', `${loc}: no such page`);
for (const url of pages.keys()) if (url !== '/404/' && !locs.includes(ORIGIN + url)) fail(url, 'missing from the sitemap');
const missingImages = [...sitemap.matchAll(/<image:loc>([^<]+)<\/image:loc>/g)].map((m) => new URL(decode(m[1]))).filter((u) => u.origin !== ORIGIN || !fileSet.has(decodeURIComponent(u.pathname)));
if (missingImages.length) fail('sitemap.xml', `images not in dist/: ${list(missingImages.map((u) => u.pathname))}`);
const robots = await readFile(path.join(DIST, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${ORIGIN}/sitemap.xml`)) fail('robots.txt', 'no Sitemap line');
if (/^Disallow:\s*\/\s*$/m.test(robots)) fail('robots.txt', 'blocks the whole site');

// ---------- Redirects, headers, config, lockfile ----------
const rules = (await readFile('public/_redirects', 'utf8')).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
const redirects = new Map();
for (const [from, to, status] of rules) {
  if (redirects.has(from)) fail('public/_redirects', `${from} is listed twice`);
  redirects.set(from, to);
  if (status !== '301') fail('public/_redirects', `${from} ${to}: use 301 (moved for good), not ${status ?? 'the default 302'}`);
  if (pages.has(from)) fail('public/_redirects', `${from} is a page of the site and a redirect`);
}
for (const [from, to = ''] of redirects) {
  const [p, hash] = to.split('#');
  if (/^https?:/.test(to) || /[*:]/.test(p)) continue;
  if (redirects.has(p)) fail('public/_redirects', `${from} -> ${p} is redirected again: point it at the final page`);
  else if (!pages.has(p) && !fileSet.has(p)) fail('public/_redirects', `${from} -> ${to}: no such page`);
  else if (hash && pages.has(p) && !pages.get(p).ids.has(hash)) fail('public/_redirects', `${from} -> ${to}: no #${hash} on that page`);
}
const csp = (await readFile('public/_headers', 'utf8')).match(/Content-Security-Policy:\s*(.+)/)?.[1] ?? '';
if (!csp) fail('public/_headers', 'no Content-Security-Policy');
else if (/'unsafe-(inline|eval)'/.test(csp.match(/script-src([^;]*)/)?.[1] ?? '')) fail('public/_headers', "script-src must not allow 'unsafe-inline' or 'unsafe-eval'");
if (!/assetsInlineLimit:\s*0\b/.test(await readFile('astro.config.mjs', 'utf8'))) fail('astro.config.mjs', 'keep vite.build.assetsInlineLimit: 0, or Astro inlines small scripts and the Content-Security-Policy blocks them');
const hosts = [...new Set([...(await readFile('package-lock.json', 'utf8')).matchAll(/"resolved":\s*"(https?:\/\/[^/"]+)/g)].map((m) => m[1]))].filter((h) => h !== 'https://registry.npmjs.org');
if (hosts.length) fail('package-lock.json', `packages resolved from ${hosts.join(', ')}: Cloudflare installs from the public registry, so rewrite those URLs to https://registry.npmjs.org/`);

// ---------- Generated files ----------
const catalogue = JSON.parse(await readFile('src/data/catalogue.json', 'utf8'));
const pdf = JSON.parse(await readFile('src/data/catalogue-pdf.json', 'utf8'));
const ranges = catalogue.families.flatMap((f) => f.ranges);
for (const file of (await readdir('catalogue')).filter((f) => f.endsWith('.json'))) {
  const extra = JSON.parse(await readFile(path.join('catalogue', file), 'utf8'));
  if (!Array.isArray(extra.designs)) continue;
  const stale = extra.designs.filter((d) => !ranges.find((r) => r.id === d.range)?.designs.some((x) => x.code === d.code) || catalogue.products[d.code]?.name !== d.name);
  if (stale.length) fail(`catalogue/${file}`, `${list(stale.map((d) => d.code))} not as in src/data/catalogue.json: list the file in EXTRA and its ranges in FAMILIES (scripts/catalogue-sync.mjs), then run node scripts/catalogue-sync.mjs`);
}
const codes = Object.keys(catalogue.products);
const noPhoto = [], noMask = [];
for (const code of codes) {
  if (!(await exists(`catalogue/site/p/${code}.jpg`))) noPhoto.push(code);
  if (!(await exists(`catalogue/site/mask/${code}.png`))) noMask.push(code);
}
if (noPhoto.length) fail('catalogue/site/p', `no photo for ${list(noPhoto)}: npm run images downloads catalogue photos; make new ones with tools/cutouts/cutout.mjs`);
if (noMask.length) fail('catalogue/site/mask', `no product mask for ${list(noMask)}, so bright metal gets cut away: in tools/cutouts run node masks.mjs ${noMask.join(',')}, then npm run images`);
const meta = JSON.parse(await readFile('src/data/image-meta.json', 'utf8'));
const noOriginal = [];
for (const [key, m] of Object.entries(meta)) if (key.startsWith('photo:') && m.id && !(await exists(`catalogue/photos/${m.id}-2400.jpg`))) noOriginal.push(key.slice(6));
if (noOriginal.length) fail('catalogue/photos', `no original for ${list(noOriginal)}: npm run images downloads it; commit it with the photographs`);
if (!(await exists(PDF)) || (await stat(PDF)).size !== pdf.bytes) fail('catalogue PDF', 'does not match src/data/catalogue-pdf.json: run npm run catalogue');
else if (pdf.sources !== (await pdfSources())) fail('catalogue PDF', 'made from older data, photos or company facts: run npm run catalogue');
const unpaged = ranges.filter((r) => !(r.id in pdf.ranges)).map((r) => r.id);
if (unpaged.length) fail('catalogue PDF', `no page for ${list(unpaged)}: run npm run catalogue`);

if (problems.length) {
  console.log(`${problems.length} problem${problems.length > 1 ? 's' : ''}:\n  ${problems.slice(0, 80).join('\n  ')}${problems.length > 80 ? `\n  and ${problems.length - 80} more` : ''}`);
  process.exitCode = 1;
} else console.log(`All fine: ${pages.size} pages, sitemap, ${redirects.size} redirects, headers, lockfile, generated data, ${codes.length} product masks and the catalogue PDF.`);
