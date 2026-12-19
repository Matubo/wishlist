/* Добор оригиналов фото напрямую из Node (в странице fetch ломает CORS).
   Usage: node tools/fetch-photos.mjs [findings.json] */

import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const file = process.argv[2] || join(ROOT, 'research/findings-2026-12-19.json');
const findings = JSON.parse(readFileSync(file, 'utf8'));

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

function normalize(url, pageUrl) {
  let u = url.startsWith('//') ? 'https:' + url : url;
  if (u.startsWith('/')) u = new URL(pageUrl).origin + u;
  if (/bookvoed/.test(u)) u = u.replace(/width=\d+/, 'width=900').replace(/height=\d+/, 'height=1200');
  return u;
}

for (const r of findings) {
  if (!r.imageUrl) { console.log(`skip  ${r.slug} (нет imageUrl)`); continue; }
  const url = normalize(r.imageUrl, r.url);
  try {
    const res = await fetch(url, {
      headers: { referer: r.url, 'user-agent': UA, accept: 'image/avif,image/webp,image/*,*/*;q=0.8' },
      signal: AbortSignal.timeout(25000)
    });
    if (!res.ok) { console.log(`HTTP ${res.status}  ${r.slug}`); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    const type = res.headers.get('content-type') || '';
    const ext = /png/.test(type) ? 'png' : /webp/.test(type) ? 'webp' : 'jpg';
    writeFileSync(join(ROOT, 'img', `${r.slug}.${ext}`), buf);
    console.log(`ok  ${r.slug}.${ext}  ${(buf.length / 1024).toFixed(1)} КБ`);
  } catch (e) {
    console.log(`FAIL  ${r.slug}  ${e.message}`);
  }
}
process.exit(0);
