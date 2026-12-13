// Tells the IndexNow search engines (Bing, Yandex, Seznam, Naver and others) about changed pages, once a push to main
// is live. Usage: npm run indexnow (every page in the live sitemap) or node scripts/indexnow.mjs /about/ /contact/
import { readdir } from 'node:fs/promises';

const HOST = 'brass-builders.com';
// The key is the name of the key file in public/ (served at https://brass-builders.com/<key>.txt).
const key = (await readdir('public')).find((f) => /^[0-9a-f]{32}\.txt$/.test(f))?.slice(0, -4);
if (!key) throw new Error('No IndexNow key file (32 hexadecimal characters + .txt) in public/.');
const paths = process.argv.slice(2);
const urlList = paths.length
  ? paths.map((p) => new URL(p, `https://${HOST}`).href)
  : [...(await (await fetch(`https://${HOST}/sitemap.xml`)).text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8' },
  body: JSON.stringify({ host: HOST, key, keyLocation: `https://${HOST}/${key}.txt`, urlList }),
});
console.log(`${urlList.length} URL${urlList.length > 1 ? 's' : ''} sent to IndexNow: HTTP ${res.status} ${res.statusText}`);
if (!res.ok) process.exitCode = 1;
