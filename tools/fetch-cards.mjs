/* Съём карточек товаров: цена/наличие/продавец из JSON-LD и og, фото в img/.
   Usage: node tools/fetch-cards.mjs research/links-2026-12-19.json? (txt) [slug-map.json]
   Chrome по CDP 9333 (куки и пройденные капчи живут в профиле пользователя).
   browser.close() не звать — закроет настоящее окно. */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(join(ROOT, 'noop.js'));
const { chromium } = req('/Users/admin/.npm/_npx/9833c18b2d85bc59/node_modules/playwright-core');

const linksFile = process.argv[2] || join(ROOT, 'research/links-2026-12-19.txt');
const outFile = process.argv[3] || join(ROOT, 'research/findings-2026-12-19.json');
const urls = readFileSync(linksFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('http'));

const slugFor = (url) => {
  const u = new URL(url);
  const host = u.hostname.replace('www.', '').split('.')[0];
  const id = (u.pathname.match(/(\d{6,})/) || [])[1];
  if (id) return `${host}-${id}`;
  return `${host}-${u.pathname.split('/').filter(Boolean).pop().slice(0, 24)}`;
};

const EXTRACT = () => {
  const ld = [...document.querySelectorAll('script[type="application/ld+json"]')]
    .map((s) => { try { return JSON.parse(s.textContent); } catch { return null; } })
    .filter(Boolean);
  const og = {};
  document.querySelectorAll('meta[property^="og:"], meta[property^="product:"], meta[name^="twitter:"]')
    .forEach((m) => { og[m.getAttribute('property') || m.getAttribute('name')] = m.content; });
  const h1 = document.querySelector('h1')?.innerText?.trim() || '';
  const btns = [...document.querySelectorAll('button')].map((b) => b.innerText.trim()).filter((t) => t && t.length < 40).slice(0, 30);
  const imgs = [...document.querySelectorAll('img')]
    .map((i) => ({ src: i.currentSrc || i.src, w: i.naturalWidth, h: i.naturalHeight, alt: (i.alt || '').slice(0, 60) }))
    .filter((i) => i.src && i.w >= 200).slice(0, 8);
  return {
    finalUrl: location.href,
    docTitle: document.title,
    h1,
    ld,
    og,
    btns,
    imgs,
    bodyHead: document.body.innerText.replace(/\n{3,}/g, '\n\n').slice(0, 5000),
    bodyFull: document.body.innerText.replace(/\n{3,}/g, '\n\n').slice(0, 20000)
  };
};

const BLOCK_MARKERS = ['доступ ограничен', 'подтвердите, что вы не робот', 'captcha', 'are you a robot', 'проверка браузера', 'access denied', 'too many requests'];

const browser = await chromium.connectOverCDP('http://127.0.0.1:9333');
const page = await browser.contexts()[0].newPage();
mkdirSync(join(ROOT, 'img'), { recursive: true });

const findings = [];
for (const url of urls) {
  const slug = slugFor(url);
  const rec = { slug, url, checked_at: '2026-12-19' };
  try {
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(4000);
    const data = await page.evaluate(EXTRACT);
    Object.assign(rec, data);
    const hay = `${data.docTitle} ${data.bodyHead}`.toLowerCase();
    rec.blocked = BLOCK_MARKERS.some((m) => hay.includes(m));

    if (!rec.blocked) {
      const product = (Array.isArray(data.ld) ? data.ld : [data.ld]).flat().find((x) => x && (x['@type'] === 'Product' || (Array.isArray(x['@type']) && x['@type'].includes('Product'))));
      rec.product = product ? {
        name: product.name,
        brand: product.brand?.name || product.brand,
        sku: product.sku || product.mpn,
        offers: Array.isArray(product.offers) ? product.offers : product.offers ? [product.offers] : [],
        image: product.image
      } : null;

      const imgUrl = (typeof rec.og['og:image'] === 'string' && rec.og['og:image'])
        || (Array.isArray(rec.product?.image) ? rec.product.image[0] : rec.product?.image)
        || data.imgs[0]?.src;
      rec.imageUrl = imgUrl || null;

      if (imgUrl) {
        try {
          const b64 = await page.evaluate(async (src) => {
            const res = await fetch(src, { credentials: 'include' });
            if (!res.ok) return null;
            const buf = await res.arrayBuffer();
            let bin = '';
            const bytes = new Uint8Array(buf);
            for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            return btoa(bin);
          }, imgUrl);
          if (b64) {
            const ext = /png/i.test(imgUrl) ? 'png' : 'jpg';
            writeFileSync(join(ROOT, 'img', `${slug}.${ext}`), Buffer.from(b64, 'base64'));
            rec.imageSaved = `img/${slug}.${ext}`;
          }
        } catch (e) { rec.imageError = String(e.message || e); }

        if (!rec.imageSaved) {
          try {
            const handle = await page.evaluateHandle(() => {
              const imgs = [...document.querySelectorAll('img')].filter((i) => i.naturalWidth >= 150);
              imgs.sort((a, b) => b.naturalWidth * b.naturalHeight - a.naturalWidth * a.naturalHeight);
              return imgs[0] || null;
            });
            const el = handle.asElement();
            if (el) {
              await el.scrollIntoViewIfNeeded();
              await el.screenshot({ path: join(ROOT, 'img', `${slug}.png`) });
              rec.imageSaved = `img/${slug}.png (element screenshot)`;
            }
          } catch (e) { rec.imageError = String(e.message || e); }
        }
      }
    }
  } catch (e) {
    rec.error = String(e.message || e);
  }
  findings.push(rec);
  console.log(`${rec.blocked ? 'BLOCKED' : rec.error ? 'ERROR' : 'ok'}  ${slug}  ${rec.h1?.slice(0, 60) || rec.error || ''}`);
}

writeFileSync(outFile, JSON.stringify(findings, null, 2));
console.log(`\nЗаписано: ${outFile}`);
process.exit(0);
