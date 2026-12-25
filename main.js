import { id, price, ratio, swap, unit, worth } from './calc.js';

const DATA = 'https://afox-market.afox-im.workers.dev/data';
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const EGG = 'M0-100C32-100 56-52 56-20 56 14 32 36 0 36S-56 14-56-20C-56-52-32-100 0-100Z'; // sits on y=36
const FILL = { c: '#2f7fb8', s: '#e9c39b', m: '#f3b61f', e: '#8fc27a' };
const SPOTS = { c: '#1f5f8e', s: '#a8703a', m: '#fbe08a', e: '#4c7f3a' };
const speckles = (k) => (k === 'm' ? `<path d="M-30-46q8-26 22-34" fill="none" stroke="${SPOTS.m}" stroke-width="9" stroke-linecap="round"/>` : [[-22, -40, 6], [14, -62, 5], [26, -18, 7], [-8, -8, 5], [-34, -8, 4], [2, -34, 3]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${SPOTS[k]}"/>`).join(''));
const METAL = { SILVER: '#b4bcc6', PLATINUM: '#d3d9d6', PALLADIUM: '#9aa0a8' };
const egg = (k, t) => `<path d="${EGG}" fill="${(k === 'm' && METAL[t]) || FILL[k]}"/>${k === 'm' && METAL[t] ? speckles(k).replace(SPOTS.m, '#fff') : speckles(k)}`;
const icon = (k, t) => `<svg viewBox="-60 -104 120 144" aria-hidden="true">${egg(k, t)}</svg>`;

const logo = (i) => (i[7] ? `<img src="https://coin-images.coingecko.com/coins/images/${esc(i[7])}" alt="" width="30" height="30" loading="lazy" data-kind="${i[0]}">` : icon(i[0], i[1]));

let items = [], a, b, kind = '', sort = 4, shown = 100, slot = 'a';
const find = (key) => items.find((i) => id(i).toLowerCase() === key?.toLowerCase());

function change(d, dated) {
  if (dated) return `<span class="chg flat">${new Date(dated).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>`;
  if (d == null) return '<span class="chg flat">–</span>';
  const flat = Math.abs(d) < 0.05;
  return `<span class="chg ${flat ? 'flat' : d > 0 ? 'up' : 'down'}">${flat ? '' : d > 0 ? '▲ ' : '▼ '}${Math.abs(d).toFixed(1)}%</span>`;
}
const matches = (i, q) => !q || i[1].toLowerCase().startsWith(q) || i[2].toLowerCase().includes(q);

function drawList() {
  const q = $('find').value.trim().toLowerCase();
  const all = items.map((i, n) => [i, n + 1]).filter(([i]) => (!kind || i[0] === kind) && matches(i, q));
  if (sort !== 4) all.sort(([x], [y]) => (y[sort] ?? -Infinity) - (x[sort] ?? -Infinity));
  $('list').innerHTML = all.slice(0, shown).map(([i, n]) => `<li><button class="row" data-id="${esc(id(i))}">
    <span class="rank">${n}</span>${logo(i)}
    <span><span class="name">${esc(i[2])}</span><span class="sub">${esc(i[1])}<span class="p"> · ${price(i[3])}</span></span></span>
    <span class="price">${price(i[3])}</span><span class="day">${change(i[5], i[8])}</span><span class="week">${change(i[6])}</span><span class="worth">${worth(i[4])}${change(i[5], i[8])}</span></button></li>`).join('');
  $('none').hidden = all.length > 0;
  $('more').hidden = all.length <= shown;
}

function drawTotals() {
  const sum = (k) => items.reduce((n, i) => n + (i[0] === k ? i[4] : 0), 0);
  $('totals').innerHTML = [['s', 'Companies'], ['e', 'Funds'], ['c', 'Coins'], ['m', 'Metals']].filter(([k]) => sum(k)).map(([k, n]) => `<div><dt>${n}</dt><dd>${worth(sum(k))}</dd></div>`).join('');
}

function show(view) {
  $('ranking').hidden = view !== 'ranking';
  $('compare').hidden = view !== 'compare';
  for (const x of document.querySelectorAll('.views button')) x.setAttribute('aria-pressed', x.dataset.view === view);
  try { history.replaceState(null, '', view === 'compare' ? `#${encodeURIComponent(id(a))}/${encodeURIComponent(id(b))}` : location.pathname + location.search); } catch { /* the page still works without a link */ }
}

function drawCompare() {
  $('slot-a').textContent = a[2];
  $('slot-b').textContent = b[2];
  const s = swap(a, b);
  const u = unit(a);
  $('answer').innerHTML = `${esc(u[0].toUpperCase() + u.slice(1))} would cost <em>${price(s.price)}</em>, not ${price(a[3])}.`;
  $('ratio').textContent = ratio(a, b);
  const big = Math.max(a[4], b[4]);
  const part = (i, x) => {
    const k = Math.max(0.018, Math.sqrt(i[4] / big)) * 1.62; // areas are to scale, down to a speck
    return `<g style="transform:translate(${x}px,${236 - 36 * k}px) scale(${k})">${egg(i[0], i[1])}</g>`;
  };
  $('eggs').innerHTML = `<path d="M20 239H700" stroke="#ffd25e" stroke-width="6" stroke-linecap="round"/>${part(a, 180)}${part(b, 540)}`;
  $('labels').innerHTML = [a, b].map((i) => `<div><b>${esc(i[2])}</b><br>${worth(i[4])}</div>`).join('');
  $('eggs').setAttribute('aria-label', `Two eggs drawn to scale: ${a[2]} at ${worth(a[4])} and ${b[2]} at ${worth(b[4])}`);
  if (!$('compare').hidden) show('compare');
}

function fromLink() {
  let keys = [];
  try { keys = decodeURIComponent(location.hash.slice(1)).split('/'); } catch { /* a mangled link */ }
  a = find(keys[0]) || find('c-DOGE') || items[1];
  b = find(keys[1]) || find('s-NKE') || items[0];
  if (a === b) b = items.find((i) => i !== a);
}

function openPicker(which) {
  slot = which;
  $('picker-find').value = '';
  drawPicker();
  $('picker').showModal();
}
function drawPicker() {
  const q = $('picker-find').value.trim().toLowerCase();
  const got = items.filter((i) => matches(i, q)).slice(0, 80);
  $('picker-list').innerHTML = got.map((i) => `<li><button class="pick" data-id="${esc(id(i))}">${icon(i[0], i[1])}<span class="name">${esc(i[2])}</span><span>${worth(i[4])}</span></button></li>`).join('') || '<li>Nothing by that name.</li>';
}
function choose(which, item) {
  const other = which === 'a' ? b : a;
  if (item === other) [a, b] = [b, a];
  else if (which === 'a') a = item;
  else b = item;
  drawCompare();
}

function wire() {
  $('slot-a').onclick = () => openPicker('a');
  $('slot-b').onclick = () => openPicker('b');
  $('picker-close').onclick = () => $('picker').close();
  $('picker').onclick = (e) => { if (e.target === $('picker')) $('picker').close(); };
  $('picker-find').oninput = drawPicker;
  $('picker-list').onclick = (e) => {
    const hit = e.target.closest('[data-id]');
    if (hit) { choose(slot, find(hit.dataset.id)); $('picker').close(); }
  };
  $('swap').onclick = () => { [a, b] = [b, a]; drawCompare(); };
  $('shuffle').onclick = () => {
    const pool = items.slice(0, 160);
    const any = () => pool[Math.floor(Math.random() * pool.length)];
    a = any();
    do b = any(); while (b === a);
    drawCompare();
  };
  $('share').onclick = async () => {
    const text = $('answer').textContent;
    try {
      if (navigator.share) await navigator.share({ title: 'Pecking Order', text: `If ${a[2]} were as big as ${b[2]}: ${text}`, url: location.href });
      else { await navigator.clipboard.writeText(location.href); $('share').textContent = 'Link copied'; setTimeout(() => { $('share').textContent = 'Share'; }, 2000); }
    } catch { /* closed without sharing */ }
  };
  $('list').onclick = (e) => {
    const hit = e.target.closest('[data-id]');
    if (!hit) return;
    choose('a', find(hit.dataset.id));
    show('compare');
    scrollTo(0, 0);
    $('slot-a').focus({ preventScroll: true });
  };
  document.querySelector('.kinds').onclick = (e) => {
    const hit = e.target.closest('button');
    if (!hit) return;
    kind = hit.dataset.kind; shown = 100;
    for (const x of document.querySelectorAll('.kinds button')) x.setAttribute('aria-pressed', x === hit);
    drawList();
  };
  $('views').onclick = (e) => { const v = e.target.closest('button')?.dataset.view; if (v) show(v); };
  $('head').onclick = (e) => {
    const hit = e.target.closest('button');
    if (!hit) return;
    sort = +hit.dataset.sort;
    for (const x of document.querySelectorAll('.head button')) x.setAttribute('aria-pressed', x === hit);
    drawList();
  };
  // A logo that won't load is swapped for an egg
  $('list').addEventListener('error', (e) => { if (e.target.dataset?.kind) e.target.outerHTML = icon(e.target.dataset.kind); }, true);
  $('find').oninput = () => { shown = 100; drawList(); };
  $('more').onclick = () => { shown += 100; drawList(); };
  addEventListener('hashchange', () => { if (location.hash.includes('/')) { fromLink(); drawCompare(); show('compare'); } });
}

function ago(at) {
  const m = Math.round((Date.now() - at) / 60e3);
  return m < 2 ? 'just now' : m < 90 ? `${m} minutes ago` : m < 2880 ? `${Math.round(m / 60)} hours ago` : `${Math.round(m / 1440)} days ago`;
}

try {
  const r = await fetch(DATA);
  if (!r.ok) throw new Error(r.status);
  const d = await r.json();
  items = d.items.filter((i) => i[3] > 0 && i[4] > 0);
  if (items.length < 2) throw new Error('empty');
  const linked = location.hash.includes('/');
  fromLink(); wire(); drawTotals(); drawCompare(); drawList();
  $('views').hidden = false;
  show(linked ? 'compare' : 'ranking');
  $('fresh').textContent = [d.coins && `Coins updated ${ago(d.coins)}`, d.companies && `companies ${ago(d.companies)}`].filter(Boolean).join(', ') + '.';
  $('status').hidden = true;
} catch {
  $('status').innerHTML = 'The prices didn’t load. <a href="">Try again</a>';
}
