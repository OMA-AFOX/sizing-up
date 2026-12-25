import { id, price, ratio, swap, unit, worth } from './calc.js';

const DATA = 'https://afox-market.afox-im.workers.dev/data';
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const SYMBOL = { GOLD: 'Au', SILVER: 'Ag', PLATINUM: 'Pt', PALLADIUM: 'Pd' };
// Initials stand in where there's no logo, or it won't load
const initials = (i) => `<span class="mark ${i[0] === 'm' ? i[1] : ''}" aria-hidden="true">${esc(SYMBOL[i[1]] || i[2].replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map((x) => x[0]).join('').toUpperCase())}</span>`;
const logo = (i) => (i[7] ? `<img class="mark" src="https://coin-images.coingecko.com/coins/images/${esc(i[7])}" alt="" width="32" height="32" loading="lazy" data-key="${esc(id(i))}">` : initials(i));

let items = [], a, b, kind = '', sort = 4, shown = 100, slot = 'a';
const find = (key) => items.find((i) => id(i).toLowerCase() === key?.toLowerCase());

function change(d) {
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
    <span class="price">${price(i[3])}</span><span class="day">${change(i[5])}</span><span class="week">${change(i[6])}</span><span class="worth">${worth(i[4])}${change(i[5])}</span></button></li>`).join('');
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
  $('slot-a').innerHTML = `${logo(a)}<span>${esc(a[2])}</span>`;
  $('slot-b').innerHTML = `${logo(b)}<span>${esc(b[2])}</span>`;
  const s = swap(a, b), u = unit(a);
  $('answer').innerHTML = `${esc(u[0].toUpperCase() + u.slice(1))} would cost <em>${price(s.price)}</em>, not ${price(a[3])}.`;
  $('ratio').textContent = ratio(a, b);
  $('facts').innerHTML = `<tr><th></th><th>Price</th><th>7 days</th><th>Worth</th></tr>` + [a, b].map((i, n) => `<tr><td><i class="${n ? 'b' : 'a'}"></i>${esc(i[2])}</td><td>${price(i[3])}</td><td>${change(i[6])}</td><td>${worth(i[4])}</td></tr>`).join('');
  // The smaller square sits inside the bigger one
  const big = Math.max(a[4], b[4]);
  $('scale').innerHTML = [[a, 'a'], [b, 'b']].sort(([x], [y]) => y[4] - x[4]).map(([i, c]) => { const w = Math.max(0.8, Math.sqrt(i[4] / big) * 100); return `<div class="${c}" style="width:${w}%;height:${w}%"></div>`; }).join('');
  $('scale').setAttribute('aria-label', `Two squares drawn to scale: ${a[2]} at ${worth(a[4])} and ${b[2]} at ${worth(b[4])}`);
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
  $('picker-list').innerHTML = got.map((i) => `<li><button class="pick" data-id="${esc(id(i))}">${logo(i)}<span class="name">${esc(i[2])}</span><span>${worth(i[4])}</span></button></li>`).join('') || '<li>Nothing by that name.</li>';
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
  document.addEventListener('error', (e) => { const i = find(e.target.dataset?.key); if (i) e.target.outerHTML = initials(i); }, true);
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
