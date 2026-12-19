/* Валидация данных вишлиста. Ошибки блокируют деплой, предупреждения — нет. */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function parseJSON(path) {
  const raw = readFileSync(path, 'utf8');
  try {
    return { data: JSON.parse(raw), error: null };
  } catch (err) {
    let where = '';
    const m = /position (\d+)/.exec(err.message);
    if (m) {
      const pos = Number(m[1]);
      const upto = raw.slice(0, pos);
      const line = upto.split('\n').length;
      const col = pos - upto.lastIndexOf('\n');
      where = ` (строка ${line}, символ ${col})`;
    }
    return { data: null, error: `${err.message}${where}` };
  }
}

const isISODate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const isHttpUrl = (s) => typeof s === 'string' && /^https?:\/\/[^\s]+$/i.test(s);
const isSlug = (s) => typeof s === 'string' && /^[a-z0-9][a-z0-9._-]*$/i.test(s);
const hasCJK = (s) => /[\u3000-\u9fff\uff00-\uffef]/.test(String(s || ''));

export function validate({ quiet = false } = {}) {
  const errors = [];
  const warnings = [];

  const sitePath = join(ROOT, 'data/site.json');
  const itemsPath = join(ROOT, 'data/items.json');

  const siteRes = parseJSON(sitePath);
  if (siteRes.error) errors.push(`data/site.json не парсится: ${siteRes.error}`);
  const itemsRes = parseJSON(itemsPath);
  if (itemsRes.error) errors.push(`data/items.json не парсится: ${itemsRes.error}`);

  if (errors.length) {
    if (!quiet) report(errors, warnings);
    return { ok: false, errors, warnings };
  }

  const site = siteRes.data;
  const itemsDoc = itemsRes.data;

  if (!Array.isArray(site.tabs) || !site.tabs.length) errors.push('site.json: нужен непустой массив tabs');
  if (!Array.isArray(site.shelves) || !site.shelves.length) errors.push('site.json: нужен непустой массив shelves');
  if (site.baseUrl && !isHttpUrl(site.baseUrl)) errors.push('site.json: baseUrl должен быть http(s)-ссылкой');
  if (site.baseUrl && /USERNAME/.test(site.baseUrl)) warnings.push('site.json: baseUrl содержит USERNAME — подставь свой адрес перед публикацией');

  const tabIds = new Set((site.tabs || []).map((t) => t.id));
  const shelfIds = (site.shelves || []).map((s) => s.id);
  if (new Set(shelfIds).size !== shelfIds.length) errors.push('site.json: id полок повторяются');
  if ((site.shelves || []).filter((s) => s.max == null).length !== 1) {
    errors.push('site.json: ровно одна полка должна быть без max (последняя, «дороже»)');
  }

  const items = itemsDoc.items;
  if (!Array.isArray(items)) {
    errors.push('items.json: нужен массив items');
  } else {
    const seen = new Set();
    items.forEach((it, i) => {
      const at = `items[${i}]${it && it.id ? ` (${it.id})` : ''}`;
      if (!it || typeof it !== 'object') { errors.push(`${at}: не объект`); return; }

      if (!it.id) errors.push(`${at}: нет id`);
      else if (!isSlug(it.id)) errors.push(`${at}: id «${it.id}» — только латиница, цифры, дефис`);
      else if (seen.has(it.id)) errors.push(`${at}: id «${it.id}» повторяется`);
      else seen.add(it.id);

      if (!it.title || !String(it.title).trim()) errors.push(`${at}: нет title`);
      if (it.price == null) warnings.push(`${at}: без цены — позиция уйдёт в полку «цена не указана»`);
      else if (!Number.isFinite(it.price) || it.price <= 0) errors.push(`${at}: price должен быть положительным числом`);
      if (!it.url) warnings.push(`${at}: без ссылки — строка будет некликабельной`);
      else if (!isHttpUrl(it.url)) errors.push(`${at}: url должен быть http(s)-ссылкой на карточку товара`);

      if (it.tab && !tabIds.has(it.tab)) errors.push(`${at}: неизвестная вкладка «${it.tab}»`);
      if (it.brand_url && !isHttpUrl(it.brand_url)) errors.push(`${at}: brand_url должен быть http(s)-ссылкой`);
      if (it.img && !isSlug(it.img)) errors.push(`${at}: img «${it.img}» — имя файла без расширения и без пути`);
      if (it.price_kind && !['regular', 'loyalty_card', 'promo'].includes(it.price_kind)) {
        errors.push(`${at}: price_kind — regular, loyalty_card или promo`);
      }
      if (it.price_kind === 'loyalty_card' && !it.price_note) {
        warnings.push(`${at}: цена по карте, но price_note пуст — друг увидит другое число`);
      }
      if (it.price != null && !isISODate(it.checked_at)) errors.push(`${at}: checked_at нужен в формате ГГГГ-ММ-ДД`);
      else if (!isISODate(it.checked_at)) warnings.push(`${at}: нет checked_at — дата снятия цены не показана`);
      if (!it.store) warnings.push(`${at}: не указан магазин`);
      if (!it.seller) warnings.push(`${at}: не указан продавец — сложнее отличить подделку`);
      for (const field of ['title', 'variant', 'store']) {
        if (hasCJK(it[field])) warnings.push(`${at}: в поле ${field} попали иероглифы — проверь текст`);
      }
    });
  }

  if (!quiet) report(errors, warnings);
  return { ok: errors.length === 0, errors, warnings };
}

function report(errors, warnings) {
  for (const w of warnings) console.warn(`  предупреждение: ${w}`);
  for (const e of errors) console.error(`  ошибка: ${e}`);
  if (errors.length) {
    console.error(`\nПроверка не пройдена: ${errors.length} ${errors.length === 1 ? 'ошибка' : 'ошибок'}. Деплой заблокирован.`);
  } else {
    console.log(`Проверка пройдена. Предупреждений: ${warnings.length}.`);
  }
}

if (process.argv[1] && process.argv[1].endsWith('validate.mjs')) {
  const { ok } = validate();
  process.exit(ok ? 0 : 1);
}
