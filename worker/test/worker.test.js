import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import worker, { tick, isCopy, sharePrices, latestShares, valueCompany, nextShares, priceCompanies, livePrice, readXyz, build, setRefs, readHoldings } from '../src/index.js';

const WORLD = JSON.parse(readFileSync(new URL('../../world.json', import.meta.url)));
const CSV = (date, up) => `iShares MSCI ACWI ETF\nFund Holdings as of,"${date}"\n\nTicker,Name,Sector,Asset Class,Market Value,Weight (%),Notional Value,Quantity,Price,Location\n` + WORLD.companies.map((x) => { const [t, l] = x[5].split('|'); return `"${t}","X, INC","Y","Equity","1,000","0.1","1,000","5","${(x[3] * up).toLocaleString('en-US')}","${l}","E","USD","1.00","USD","-"`; }).join('\n') + '\n"USD","CASH","Cash","Money Market","1","0","1","1","100.00","United States"';
const NOW = Math.floor(Date.parse('2026-12-24T00:00:00Z') / 900e3) * 900e3; // job 0
const coin = (id, symbol, name, p, m) => ({ id, symbol, name, current_price: p, market_cap: m, price_change_percentage_24h: 1.5, total_volume: 5 });

test('copies are left out, real coins stay', () => {
  for (const [id, n] of [['wrapped-bitcoin', 'Wrapped Bitcoin'], ['staked-ether', 'Lido Staked Ether'], ['pax-gold', 'PAX Gold'], ['weth', 'WETH'], ['wrapped-eeth', 'Wrapped eETH'], ['a', 'Tradable Singapore Fintech SSL'], ['b', 'Spiko US T-Bills Money Market Fund'], ['c', 'Janus Henderson Anemoy AAA CLO Fund'], ['d', 'Circle USYC']]) assert.ok(isCopy({ id, name: n }), n);
  for (const [id, n] of [['bitcoin', 'Bitcoin'], ['ethereum', 'Ethereum'], ['ethereum-classic', 'Ethereum Classic'], ['tether', 'Tether'], ['dogecoin', 'Dogecoin'], ['ondo-finance', 'Ondo'], ['usd-coin', 'USDC'], ['solana', 'Solana'], ['canton', 'Canton'], ['uniswap', 'Uniswap']]) assert.ok(!isCopy({ id, name: n }), n);
});
test('the most traded token sets the share price', () => {
  const p = sharePrices([{ symbol: 'aaplx', name: 'Apple xStock', current_price: 200, total_volume: 9 }, { symbol: 'aaplon', name: 'Apple (Ondo Tokenized Stock)', current_price: 201, total_volume: 3 }, { symbol: 'xx', name: 'Other', current_price: 1 }]);
  assert.equal(p.AAPL.price, 200); assert.equal(Object.keys(p).length, 1);
});
test('newest filing wins and old ones are refused', () => {
  const r = { units: { shares: [{ end: '2026-10-01', filed: '2026-10-30', val: 5e9 }, { end: '2026-07-01', filed: '2026-07-30', val: 6e9 }] } };
  assert.equal(latestShares(r, NOW, 220).n, 5e9);
  assert.equal(latestShares({ units: { shares: [{ end: '2020-01-01', filed: '2020-02-01', val: 5e9 }] } }, NOW, 220), null);
});
test('a split is held until the next filing', () => {
  const a = valueCompany(100, { n: 1e9, end: 'a' }, 1);
  const b = valueCompany(10, { n: 1e9, end: 'a' }, 1, a);
  assert.equal(b.cap, 1e11); assert.ok(b.held);
  assert.equal(valueCompany(10.2, { n: 1e9, end: 'a' }, 1, b).cap, 1e11);
  assert.equal(valueCompany(10, { n: 1e10, end: 'b' }, 1, b).cap, 1e11);
  assert.equal(valueCompany(50, { n: 1e9, end: 'a' }, 5).cap, 1e10);
});
test('a full round, then an outage keeps the last good copy', async () => {
  const kv = {}, calls = [];
  const env = { DATA: { get: async (k, t) => (kv[k] == null ? null : t === 'json' ? JSON.parse(kv[k]) : kv[k]), put: async (k, v) => { kv[k] = v; } } };
  let down = false;
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (down) return new Response('busy', { status: 429 });
    if (url.includes('githubusercontent')) return Response.json(WORLD);
    if (url.includes('frankfurter')) return Response.json([{ base: 'USD', quote: 'GBP', rate: 0.78 }, { base: 'USD', quote: 'AAVE', rate: 0.01 }]);
    if (url.includes('ishares')) return new Response(CSV('Dec 23, 2026', 1));
    if (url.includes('hyperliquid')) return Response.json([{ universe: [{ name: 'xyz:SMSN' }, { name: 'xyz:SILVER' }] }, [{ oraclePx: '140', prevDayPx: '133.33' }, { oraclePx: '43', prevDayPx: '43' }]]);
    if (url.includes('sec.gov')) return url.includes('/dei/') && !url.includes('0001326801') ? Response.json({ units: { shares: [{ end: '2026-10-20', filed: '2026-10-30', val: 1e10 }] } }) : url.includes('us-gaap') ? Response.json({ units: { shares: [{ end: '2026-09-30', filed: '2026-10-30', val: 2.5e9 }] } }) : new Response('', { status: 404 });
    if (url.includes('category')) return Response.json([{ symbol: 'nvdax', name: 'NVIDIA xStock', current_price: 180, total_volume: 1 }, { symbol: 'metax', name: 'Meta xStock', current_price: 600, total_volume: 1 }]);
    return Response.json([coin('bitcoin', 'btc', 'Bitcoin', 90000, 1.8e12), coin('pax-gold', 'paxg', 'PAX Gold', 4000, 1e9), ...Array.from({ length: 120 }, (_, i) => coin('x' + i, 'x' + i, 'Coin ' + i, 1, 1e9 - i))]);
  };
  assert.equal((await worker.fetch(new Request('https://x/data'), env)).status, 503);
  for (const j of [2, 0, 5, 7]) await tick(env, NOW + j * 300e3);
  const d = await (await worker.fetch(new Request('https://x/data'), env)).json();
  const by = Object.fromEntries(d.items.map((i) => [i[1], i]));
  assert.equal(by.NVDA[4], 1.8e12); assert.equal(by.META[4], 1.5e12); assert.ok(by.GOLD[4] > 2.8e13 && by.GOLD[4] < 2.9e13); assert.ok(!by.PAXG);
  assert.equal(d.items[0][1], 'GOLD'); assert.deepEqual(d.fx, { GBP: 0.78 });
  assert.equal(by['005930.KS'][3], 140); assert.ok(by['005930.KS'][4] > 9e11 && by['005930.KS'][4] < 9.2e11); assert.equal(by['005930.KS'].length, 8);
  assert.equal(by['2222.SR'][4], 1.694e12); assert.equal(by['2222.SR'].length, 8);
  assert.ok(by.SILVER[4] > 2.4e12); assert.equal(new Set(d.items.map((i) => i[0] + i[1])).size, d.items.length);
  assert.deepEqual(Object.keys(kv), ['all']);
  const before = kv.all, n = calls.length; down = true;
  await tick(env, NOW + 2700e3);
  assert.equal(kv.all, before);
  for (let i = 0; i < 50; i++) await worker.fetch(new Request('https://x/data'), env);
  assert.equal(calls.length, n + 1); // visitors never cause a call
});
test('a token that ignores a split keeps its value, and one that follows it moves over', () => {
  const shares = { ...nextShares({ n: 1e9, end: 'a' }, { n: 1e10, end: 'b' }), checked: 1 };
  assert.equal(shares.n, 1e9);
  const state = { shares: { NVDA: shares, NFLX: { n: 4e9, end: 'a' } } };
  priceCompanies(state, { NVDA: { price: 100 }, NFLX: { price: 650, ondo: true } }, 1, NOW);
  assert.equal(state.companies.NVDA.cap, 1e11);
  assert.equal(state.companies.NFLX.price, 65); assert.equal(state.companies.NFLX.cap, 2.6e11);
  priceCompanies(state, { NFLX: { price: 66 } }, 1, NOW + 1);
  assert.equal(state.companies.NFLX.price, 66); assert.ok(!state.companies.NFLX.held);
  priceCompanies(state, { NVDA: { price: 10 } }, 1, NOW + 1);
  assert.equal(state.companies.NVDA.cap, 1e11); assert.equal(state.companies.NVDA.price, 10); assert.ok(!state.companies.NVDA.held);
  priceCompanies(state, { NVDA: { price: 12 } }, 2, NOW + 2);
  assert.equal(state.companies.NVDA.price, 10);
});
test('a price in the wrong units is ignored, and funds move with their price', () => {
  const x = { t: 'A', hl: 'A', price: 100 };
  assert.equal(livePrice({ xyz: { A: { p: 100000, at: NOW } }, tokens: { A: { p: 110, at: NOW } } }, x, NOW).p, 110);
  assert.equal(livePrice({ xyz: { A: { p: 100000, at: NOW } } }, x, NOW), null);
  const s = { world: WORLD, tokens: { VOO: { p: 600, at: NOW } } };
  setRefs(s, NOW); s.tokens.VOO.p = 660; setRefs(s, NOW);
  assert.equal(build(s, NOW).items.find((i) => i[1] === 'VOO')[4], round6(1052.67e9 * 1.1));
});
const round6 = (n) => +n.toPrecision(6);
test('the hand-checked list is tidy', () => {
  const all = [...WORLD.companies, ...WORLD.funds, ...WORLD.metals];
  assert.equal(new Set(all.map((x) => x[0])).size, all.length);
  assert.equal(new Set(WORLD.companies.map((x) => x[5])).size, WORLD.companies.length);
  for (const x of [...WORLD.companies, ...WORLD.metals]) assert.ok(x[2] > 50 && x[3] > 0 && x[2] / x[3] < 500, x[0]);
});
test('a week of trade.xyz prices gives the change over seven days', () => {
  const s = { world: WORLD }, meta = { universe: [{ name: 'xyz:SMSN' }] }, day = 864e5;
  for (let i = 0; i <= 7; i++) readXyz(s, meta, [{ oraclePx: String(100 + i), prevDayPx: '100' }], NOW + i * day);
  assert.ok(Math.abs(s.xyz.SMSN.w - 7) < 1e-9); assert.ok(s.xyz.SMSN.days.length <= 8);
});
test('closing prices move the value, and nothing is listed without a price', () => {
  const s = { world: WORLD };
  assert.equal(build(s, NOW).items.length, 0);
  readHoldings(s, CSV('Dec 15, 2026', 1)); readHoldings(s, CSV('Dec 22, 2026', 1.1)); readHoldings(s, CSV('Dec 23, 2026', 1.21)); readHoldings(s, CSV('Dec 23, 2026', 1.21));
  const now = Date.parse('2026-12-24T12:00:00Z'), a = build(s, now).items.find((i) => i[1] === '2222.SR');
  const base = WORLD.companies[0][6] ? WORLD.companies[0][3] / WORLD.companies[0][6] : 1;
  assert.ok(Math.abs(a[4] / (1.694e12 * 1.21 * base) - 1) < 0.01); assert.ok(Math.abs(a[5] - 10) < 0.3); assert.ok(Math.abs(a[6] - 21) < 0.5);
  assert.equal(build(s, now + 9 * 864e5).items.length, 0);
});
