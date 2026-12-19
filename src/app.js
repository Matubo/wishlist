/* Вишлист — рендер на клиенте из data/items.json.
   Правка JSON в репозитории = обновление сайта без сборки. */

const INLINE = window.__WISHLIST_DATA__ || null;
const LS_KEY = 'wishlist:last-good';

const state = { data: null, tab: 'me', q: '', sort: 'asc' };

const $ = (sel) => document.querySelector(sel);
const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const priceFmt = new Intl.NumberFormat('ru-RU');
const fmtPrice = (n) => (Number.isFinite(n) ? priceFmt.format(n) + ' ₽' : 'цена не указана');

function fmtDate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso || '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

function plural(n, one, few, many) {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

async function fetchJSON(path) {
  const res = await fetch(path, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

async function loadData() {
  if (INLINE) return INLINE;
  const [site, items] = await Promise.all([fetchJSON('data/site.json'), fetchJSON('data/items.json')]);
  return { site, items };
}

const UNKNOWN_SHELF = { id: 'unknown', label: 'цена не указана', max: null };

function shelfFor(price, shelves) {
  if (!Number.isFinite(price)) return UNKNOWN_SHELF;
  return shelves.find((s) => s.max == null || price <= s.max) || shelves[shelves.length - 1];
}

function imgSrc(slug, data) {
  if (!slug) return null;
  if (data.images && data.images[slug]) return data.images[slug];
  return `img/${slug}.webp`;
}

const STOPWORDS = new Set(['для', 'и', 'с', 'в', 'во', 'на', 'по', 'из', 'от', 'до', 'у', 'за', 'под', 'над', 'о', 'об', 'the', 'of', 'for', 'and', 'a', 'an']);

function monogram(title) {
  const words = String(title || '?')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !STOPWORDS.has(w));
  const letters = words.slice(0, 2).map((w) => w[0]).join('');
  return letters || '?';
}

function matches(item, q) {
  if (!q) return true;
  const hay = [item.title, item.variant, item.sku, item.store, item.seller, item.price_note]
    .join(' ').toLowerCase();
  return hay.includes(q);
}

function sortItems(list, mode) {
  if (mode === 'file') return list;
  const copy = list.slice();
  copy.sort((a, b) => {
    const pa = Number.isFinite(a.price) ? a.price : Infinity;
    const pb = Number.isFinite(b.price) ? b.price : Infinity;
    return mode === 'desc' ? pb - pa : pa - pb;
  });
  return copy;
}

function rowHTML(item, data) {
  const src = imgSrc(item.img, data);
  const thumb = src
    ? `<img class="row-thumb" src="${esc(src)}" alt="" width="56" height="56" loading="lazy" decoding="async">`
    : `<div class="mono-mark" aria-hidden="true">${esc(monogram(item.title))}</div>`;

  const metaBits = [];
  if (item.variant) metaBits.push(esc(item.variant));
  if (item.sku) metaBits.push(esc(item.sku));
  if (item.brand_url) {
    metaBits.push(`<a href="${esc(item.brand_url)}" target="_blank" rel="noopener noreferrer">у бренда</a>`);
  }
  const metaText = [item.variant, item.sku].filter(Boolean).join(' · ');
  const meta = metaBits.length ? `<div class="row-meta" title="${esc(metaText)}">${metaBits.join(' · ')}</div>` : '';

  const note = item.price_note ? `<span class="row-price-note">${esc(item.price_note)}</span>` : '';
  const store = esc(item.store || '');
  const id = esc(item.id || '');
  const hasLink = typeof item.url === 'string' && /^https?:\/\//i.test(item.url);
  const title = hasLink
    ? `<a class="row-title" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer" title="${esc(item.title)}">${esc(item.title)}</a>`
    : `<span class="row-title" title="${esc(item.title)}">${esc(item.title)}</span>`;

  return `<article class="row${hasLink ? '' : ' nolink'}" data-id="${id}">
    ${thumb}
    <div class="row-main">
      ${title}
      ${meta}
    </div>
    <div class="row-store">${store}</div>
    <div class="row-price">${esc(fmtPrice(item.price))}${note}</div>
    <div class="row-arrow" aria-hidden="true">→</div>
  </article>`;
}

function shelfHTML(shelf, list, data) {
  if (!list.length) return '';
  const count = `${list.length} ${plural(list.length, 'позиция', 'позиции', 'позиций')}`;
  return `<section class="shelf">
    <div class="shelf-head">
      <span class="shelf-mark" aria-hidden="true"></span>
      <h2 class="shelf-label">${esc(shelf.label)}</h2>
      <span class="shelf-count">${esc(count)}</span>
    </div>
    ${list.map((it) => rowHTML(it, data)).join('')}
  </section>`;
}

function specsHTML(dog) {
  const rows = (dog.specs || []).filter((s) => s && s.value);
  if (!rows.length) return '';
  return `<section class="specs">
    <h2 class="specs-title">${esc(dog.name ? `Параметры · ${dog.name}` : 'Параметры')}</h2>
    <div class="specs-grid">
      ${rows.map((s) => `<div class="specs-row"><span class="specs-k">${esc(s.label)}</span><span class="specs-v">${esc(s.value)}</span></div>`).join('')}
    </div>
  </section>`;
}

function renderTabs() {
  const tabs = state.data.site.tabs || [{ id: 'me', label: 'Мне' }];
  const items = state.data.items.items || [];
  $('#tabs').innerHTML = tabs
    .map((t) => {
      const n = items.filter((i) => (i.tab || 'me') === t.id).length;
      const active = t.id === state.tab;
      return `<button class="tab" role="tab" id="tab-${esc(t.id)}" data-tab="${esc(t.id)}"
        aria-selected="${active}" tabindex="${active ? 0 : -1}">${esc(t.label)}<span class="tab-count">${n}</span></button>`;
    })
    .join('');
}

function render() {
  const { site, items } = state.data;
  const all = items.items || [];
  const shelves = site.shelves || [{ id: 'all', label: 'Все', max: null }];
  const q = state.q.trim().toLowerCase();

  const inTab = all.filter((i) => (i.tab || 'me') === state.tab);
  const found = inTab.filter((i) => matches(i, q));
  const sorted = sortItems(found, state.sort);

  let html = '';
  if (state.tab === 'dog' && site.dog) html += specsHTML(site.dog);

  if (!sorted.length) {
    html += `<p class="empty">${q ? 'ничего не найдено по запросу' : 'в этом разделе пока пусто'}</p>`;
  } else if (state.tab === 'dog' && (site.dog?.flat !== false)) {
    html += shelfHTML({ label: 'Список', max: null }, sorted, state.data);
  } else {
    for (const shelf of shelves) {
      const list = sorted.filter((i) => shelfFor(i.price, shelves).id === shelf.id);
      html += shelfHTML(shelf, list, state.data);
    }
    html += shelfHTML(UNKNOWN_SHELF, sorted.filter((i) => !Number.isFinite(i.price)), state.data);
  }

  $('#content').innerHTML = html;
  renderTabs();

  const dates = all.map((i) => i.checked_at).filter(Boolean).sort();
  const latest = dates[dates.length - 1];
  $('#head-sub').textContent = latest
    ? `цены сняты ${fmtDate(latest)} · ${all.length} ${plural(all.length, 'позиция', 'позиции', 'позиций')}`
    : `${all.length} ${plural(all.length, 'позиция', 'позиции', 'позиций')}`;

  $('#foot').innerHTML = [
    site.subtitle ? esc(site.subtitle) : '',
    'Цены указаны на дату снятия и могли измениться — сверяйте карточку товара перед покупкой.',
    'Прежде чем купить, напишите мне: брони на сайте нет, чтобы не вышло двух одинаковых подарков.'
  ].filter(Boolean).join('<br>');
}

function showBanner(html) {
  const el = $('#banner');
  el.innerHTML = html;
  el.hidden = false;
}

function skeleton() {
  const row = `<div class="sk-row">
    <div class="sk-box sk-thumb"></div><div class="sk-box sk-title"></div>
    <div class="sk-box sk-store"></div><div class="sk-box sk-price"></div><div class="sk-box sk-arrow"></div>
  </div>`;
  $('#content').innerHTML = `<div class="skeleton">${row.repeat(5)}</div>`;
}

function setTab(id, { push = true } = {}) {
  const tabs = state.data.site.tabs || [];
  if (!tabs.some((t) => t.id === id)) id = tabs[0]?.id || 'me';
  state.tab = id;
  if (push) history.replaceState(null, '', `#${id}`);
  render();
}

function focusItem(id) {
  const item = (state.data.items.items || []).find((i) => i.id === id);
  if (!item) return;
  state.tab = item.tab || 'me';
  state.q = '';
  $('#q').value = '';
  render();
  const el = document.querySelector(`.row[data-id="${CSS.escape(id)}"]`);
  if (!el) return;
  el.classList.add('is-target');
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => el.classList.remove('is-target'), 2400);
}

function bindEvents() {
  $('#tabs').addEventListener('click', (e) => {
    const btn = e.target.closest('.tab');
    if (btn) setTab(btn.dataset.tab);
  });

  $('#tabs').addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const tabs = [...document.querySelectorAll('.tab')];
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
      : (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    tabs[next].focus();
    setTab(tabs[next].dataset.tab);
  });

  $('#q').addEventListener('input', (e) => { state.q = e.target.value; render(); });
  $('#sort').addEventListener('change', (e) => { state.sort = e.target.value; render(); });

  $('#content').addEventListener('click', (e) => {
    if (e.target.closest('a')) return;
    const row = e.target.closest('.row');
    if (!row) return;
    row.querySelector('a.row-title')?.click();
  });

  window.addEventListener('hashchange', () => applyHash());
}

function applyHash() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h) return;
  if (h.startsWith('item-')) focusItem(h.slice(5));
  else setTab(h, { push: false });
}

async function init() {
  skeleton();
  let data;
  let loadError = null;
  try {
    data = await loadData();
    if (!data?.site || !data?.items) throw new Error('в данных нет site или items');
    localStorage.setItem(LS_KEY, JSON.stringify(data));
  } catch (err) {
    loadError = err;
    let cached = null;
    try { cached = JSON.parse(localStorage.getItem(LS_KEY) || 'null'); } catch { cached = null; }
    if (cached) {
      data = cached;
      showBanner(`<strong>Свежие данные не загрузились.</strong> Показана последняя рабочая копия из этого браузера. Причина: ${esc(err.message)}`);
    } else {
      $('#content').innerHTML = '<p class="empty">список не загрузился</p>';
      showBanner(`<strong>Список не загрузился.</strong> ${esc(err.message)}`);
      $('#head-sub').textContent = 'данные недоступны';
      return;
    }
  }

  state.data = data;
  if (data.site.demo && !loadError) {
    showBanner('<strong>Демо-данные.</strong> Позиции, цены и ссылки ниже — заглушки для проверки вёрстки, не реальные товары. Настоящий список подключается заменой data/items.json.');
  }
  bindEvents();
  const tabs = data.site.tabs || [{ id: 'me' }];
  state.tab = tabs[0].id;
  render();
  applyHash();
}

init();
