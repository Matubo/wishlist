/* Фото товаров → webp 480px / q72. Кидаешь в img/ любой формат, на сайт уезжает только webp. */

import { readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import { join, parse, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'img');
const OUT = join(ROOT, 'dist/img');
const MAX_SIDE = 480;
const QUALITY = 72;
const EXT = /\.(png|jpe?g|webp|gif|tiff?|avif)$/i;

export async function convertImages() {
  if (!existsSync(SRC)) return [];
  mkdirSync(OUT, { recursive: true });

  const files = readdirSync(SRC).filter((f) => EXT.test(f));
  const slugs = new Map();
  const results = [];

  for (const file of files) {
    const slug = parse(file).name;
    if (slugs.has(slug)) {
      throw new Error(`img/: два файла с именем «${slug}» (${slugs.get(slug)} и ${file}) — оставь один`);
    }
    slugs.set(slug, file);

    const src = join(SRC, file);
    const dest = join(OUT, `${slug}.webp`);
    const srcMtime = statSync(src).mtimeMs;

    if (existsSync(dest) && statSync(dest).mtimeMs >= srcMtime) {
      results.push({ slug, file, bytes: statSync(dest).size, cached: true });
      continue;
    }

    const buf = await sharp(src)
      .rotate()
      .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: QUALITY })
      .toBuffer();

    await sharp(buf).toFile(dest);
    results.push({ slug, file, bytes: buf.length, cached: false });
  }

  return results;
}

if (process.argv[1] && process.argv[1].endsWith('images.mjs')) {
  const res = await convertImages();
  if (!res.length) console.log('img/ пуст — фото нет, будут монограммы.');
  for (const r of res) {
    console.log(`  ${r.slug}.webp  ${(r.bytes / 1024).toFixed(1)} КБ${r.cached ? '  (без изменений)' : ''}`);
  }
}
