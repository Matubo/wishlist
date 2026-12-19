/* Сборка: dist/ для GitHub Pages + standalone.html (двойной клик) + artifact.html (body-фрагмент). */

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from './validate.mjs';
import { convertImages } from './images.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const b64 = (p) => readFileSync(p).toString('base64');

function fill(tpl, site) {
  const description = site.subtitle || 'Личный вишлист со ссылками на товары и ценами на дату снятия.';
  return tpl
    .replaceAll('{{TITLE}}', site.title || 'Вишлист')
    .replaceAll('{{DESCRIPTION}}', description)
    .replaceAll('{{BASE_URL}}', site.baseUrl || '');
}

function inlineCSS(css) {
  return css.replace(/url\('fonts\/([^']+)'\)/g, (_, name) => {
    const path = join(ROOT, 'fonts', name);
    return `url('data:font/woff2;base64,${b64(path)}')`;
  });
}

function inlineImages() {
  const dir = join(DIST, 'img');
  const map = {};
  if (existsSync(dir)) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.webp'))) {
      map[f.replace(/\.webp$/, '')] = `data:image/webp;base64,${b64(join(dir, f))}`;
    }
  }
  return map;
}

function stripMeta(doc) {
  const clone = JSON.parse(JSON.stringify(doc));
  for (const k of Object.keys(clone)) if (k.startsWith('_')) delete clone[k];
  return clone;
}

function dirSize(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    total += entry.isDirectory() ? dirSize(p) : statSync(p).size;
  }
  return total;
}

const FAVICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
<rect width="32" height="32" rx="7" fill="#0a0a0b"/>
<g stroke="#3a3a42" stroke-width="2" stroke-linecap="round">
<path d="M13 11h9M13 16h9M13 21h6"/>
</g>
<circle cx="8.5" cy="11" r="2" fill="#e8b44a"/>
<circle cx="8.5" cy="16" r="1.6" fill="#6e6e77"/>
<circle cx="8.5" cy="21" r="1.6" fill="#6e6e77"/>
</svg>`;

async function build() {
  const { ok } = validate();
  if (!ok) process.exit(1);

  const site = JSON.parse(read('data/site.json'));
  const items = JSON.parse(read('data/items.json'));
  const tpl = read('src/index.html');
  const css = read('src/style.css');
  const js = read('src/app.js');

  mkdirSync(DIST, { recursive: true });
  mkdirSync(join(DIST, 'fonts'), { recursive: true });
  mkdirSync(join(DIST, 'data'), { recursive: true });

  const images = await convertImages();

  for (const f of readdirSync(join(ROOT, 'fonts'))) copyFileSync(join(ROOT, 'fonts', f), join(DIST, 'fonts', f));
  writeFileSync(join(DIST, 'style.css'), css);
  writeFileSync(join(DIST, 'app.js'), js);
  writeFileSync(join(DIST, 'data/site.json'), JSON.stringify(stripMeta(site), null, 2));
  writeFileSync(join(DIST, 'data/items.json'), JSON.stringify(stripMeta(items), null, 2));
  writeFileSync(join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  writeFileSync(join(DIST, '.nojekyll'), '');
  writeFileSync(join(DIST, 'favicon.svg'), FAVICON);
  if (existsSync(join(ROOT, 'og.png'))) copyFileSync(join(ROOT, 'og.png'), join(DIST, 'og.png'));

  const filled = fill(tpl, site);
  const marker = '<div class="wrap">';
  const cut = filled.indexOf(marker);
  const headPart = filled.slice(0, cut);
  const bodyPart = filled.slice(cut);

  const page = (head, body) =>
    `<!doctype html>\n<html lang="ru">\n<head>\n${head.trim()}\n</head>\n<body>\n${body.trim()}\n</body>\n</html>\n`;

  writeFileSync(join(DIST, 'index.html'), page(headPart, bodyPart));

  // Однофайловые копии: шрифты, стили, скрипт, данные и фото внутри HTML.
  const cssInline = inlineCSS(css);
  const dataInline = `window.__WISHLIST_DATA__=${JSON.stringify({ site: stripMeta(site), items: stripMeta(items), images: inlineImages() })};`;
  const faviconData = `data:image/svg+xml;base64,${Buffer.from(FAVICON).toString('base64')}`;
  const headInline = headPart
    .replace('<link rel="stylesheet" href="style.css">', `<style>\n${cssInline}\n</style>`)
    .replace('<link rel="icon" href="favicon.svg" type="image/svg+xml">', `<link rel="icon" href="${faviconData}" type="image/svg+xml">`);
  const bodyInline = bodyPart.replace('<script src="app.js" defer></script>', `<script>\n${dataInline}\n${js}\n</script>`);

  writeFileSync(join(ROOT, 'standalone.html'), page(headInline, bodyInline));

  const artifactHead = headInline
    .split('\n')
    .filter((l) => !/^\s*<meta (property="og:|name="twitter:)/.test(l) && !/^\s*<title>/.test(l))
    .join('\n');
  writeFileSync(join(ROOT, 'artifact.html'), `${artifactHead.trim()}\n${bodyInline.trim()}\n`);

  const kb = (n) => (n / 1024).toFixed(1) + ' КБ';
  console.log(`\nСборка готова:`);
  console.log(`  dist/index.html      ${kb(statSync(join(DIST, 'index.html')).size)}`);
  console.log(`  фото webp            ${images.length} шт, ${kb(images.reduce((s, i) => s + i.bytes, 0))}`);
  console.log(`  dist/ всего          ${kb(dirSize(DIST))}`);
  console.log(`  standalone.html      ${kb(statSync(join(ROOT, 'standalone.html')).size)}`);
  console.log(`  artifact.html        ${kb(statSync(join(ROOT, 'artifact.html')).size)}`);
}

await build();
