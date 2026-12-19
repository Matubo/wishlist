/* og.png 1200×630 — превью ссылки для Telegram/WhatsApp.
   Playwright берётся из кэша npx, подключение к уже открытому Chrome по CDP.
   browser.close() не звать: по CDP он закрывает настоящее окно пользователя. */

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(join(ROOT, 'noop.js'));

function loadPlaywright() {
  const cache = '/Users/admin/.npm/_npx';
  if (existsSync(cache)) {
    for (const hash of readdirSync(cache)) {
      const p = join(cache, hash, 'node_modules/playwright-core');
      if (existsSync(p)) return req(p);
    }
  }
  throw new Error('playwright-core не найден в кэше npx');
}

const { chromium } = loadPlaywright();
const site = JSON.parse(readFileSync(join(ROOT, 'data/site.json'), 'utf8'));
const items = JSON.parse(readFileSync(join(ROOT, 'data/items.json'), 'utf8'));

const font = (name) => `data:font/woff2;base64,${readFileSync(join(ROOT, 'fonts', name)).toString('base64')}`;
const list = items.items || [];
const dates = list.map((i) => i.checked_at).filter(Boolean).sort();
const latest = dates[dates.length - 1] || '';
const dateRu = latest ? latest.split('-').reverse().join('.') : '';
const shelves = (site.shelves || []).map((s) => s.label).join('  ·  ');

const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><style>
@font-face{font-family:Inter;src:url('${font('inter-cyrillic.woff2')}') format('woff2');font-weight:100 900;unicode-range:U+0301,U+0400-045F,U+2116;}
@font-face{font-family:Inter;src:url('${font('inter-latin.woff2')}') format('woff2');font-weight:100 900;unicode-range:U+0000-00FF,U+2000-206F;}
@font-face{font-family:JB;src:url('${font('jbmono-cyrillic.woff2')}') format('woff2');font-weight:100 800;unicode-range:U+0301,U+0400-045F,U+2116;}
@font-face{font-family:JB;src:url('${font('jbmono-latin.woff2')}') format('woff2');font-weight:100 800;unicode-range:U+0000-00FF,U+2000-206F;}
*{margin:0;box-sizing:border-box}
body{width:1200px;height:630px;background:#0a0a0b;color:#ededef;font-family:Inter,sans-serif;overflow:hidden}
.card{width:1200px;height:630px;padding:72px 80px;display:flex;flex-direction:column;position:relative}
.mark{display:flex;align-items:center;gap:14px;font-family:JB,monospace;font-size:15px;letter-spacing:.14em;text-transform:uppercase;color:#6e6e77}
.dot{width:9px;height:9px;border-radius:999px;background:#e8b44a}
h1{font-size:92px;font-weight:500;letter-spacing:-.03em;line-height:1.02;margin-top:34px}
.sub{font-family:JB,monospace;font-size:21px;color:#9a9aa2;margin-top:22px;line-height:1.5;max-width:900px}
.foot{margin-top:auto;border-top:1px solid #26262b;padding-top:26px;display:flex;justify-content:space-between;align-items:baseline;font-family:JB,monospace;font-size:17px;color:#6e6e77}
.foot b{color:#ededef;font-weight:500}
.shelves{font-size:15px;letter-spacing:.06em;text-transform:uppercase}
</style></head><body><div class="card">
<div class="mark"><span class="dot"></span>личный список желаний</div>
<h1>${(site.title || 'Вишлист').replace(/[&<>]/g, '')}</h1>
<div class="sub">${(site.subtitle || '').replace(/[&<>]/g, '')}</div>
<div class="foot"><span><b>${list.length}</b> позиций${dateRu ? `  ·  цены сняты ${dateRu}` : ''}</span><span class="shelves">${shelves.replace(/[&<>]/g, '')}</span></div>
</div></body></html>`;

let browser;
try {
  browser = await chromium.connectOverCDP('http://127.0.0.1:9333', { timeout: 15000 });
} catch {
  mkdirSync(join(ROOT, 'dist'), { recursive: true });
  writeFileSync(join(ROOT, 'dist/_og.html'), html);
  console.log('CDP недоступен: карточка записана в dist/_og.html — сними скриншот 1200×630 в открытом браузере');
  process.exit(0);
}
const page = await browser.contexts()[0].newPage();
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(html, { waitUntil: 'load' });
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: join(ROOT, 'og.png'), clip: { x: 0, y: 0, width: 1200, height: 630 } });
await page.close();
console.log('og.png записан (1200×630)');
process.exit(0);
