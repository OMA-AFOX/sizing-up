// Pecking Order's data. A timer fetches prices and saves one copy; visitors only ever read that copy,
// so the number of visitors never changes the number of API calls. See README.md for the sums.
import { COMPANIES } from './companies.js';

const GECKO = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd';
const SEC = 'https://data.sec.gov/api/xbrl/companyconcept/CIK';
const OZ_PER_TONNE = 32150.7466;
// World Gold Council, all gold ever mined, end of Q3 2026
const GOLD_TONNES = 224200;
const DAY = 86400e3;
// The list of share tokens is long, so read one page of it at a time, busiest first
const STOCK_PAGES = 6;

// Copies of something already in the list: wrapped or staked coins, and tokens standing in for gold, stocks, loans or funds
const COPY = /wrapped|staked|bridged|\bpeg(ged)?\b|xstock|tokenized|\bgold\b|treasury|heloc|\bfunds?\b|\bCLO\b|\bSS(TN|TL|L)\b|\bvault\b|warrants|dollar yield|usyc|fasanara|\b[a-z]{1,3}eth\b/i;
const COPY_IDS = new Set(['pax-gold', 'tether-gold', 'coinbase-wrapped-btc', 'lombard-staked-btc', 'blackrock-usd-institutional-digital-liquidity-fund', 'figure-heloc', 'susds', 'ethena-staked-usde', 'jito-staked-sol', 'weth']);
export const isCopy = (c) => COPY_IDS.has(c.id) || (c.id !== 'ethereum' && COPY.test(c.name));

const round = (n) => (n == null || !Number.isFinite(n) ? null : +n.toPrecision(6));

/** Tokens that follow a share price, such as AAPLX or AAPLON, by share ticker. The most traded one wins. */
export function sharePrices(tokens) {
  const best = {};
  for (const t of tokens) {
    const m = /^([A-Z.]+?)(X|ON)$/.exec((t.symbol || '').toUpperCase());
    if (!m || !/xstock|ondo/i.test(t.name) || !(t.current_price > 0)) continue;
    const volume = t.total_volume || 0;
    if (!best[m[1]] || volume > best[m[1]].volume) best[m[1]] = { price: t.current_price, change: t.price_change_percentage_24h ?? null, volume, ondo: m[2] === 'ON' };
  }
  return best;
}

/** The newest share count in an SEC reply, or null if it's too old to trust */
export function latestShares(reply, now, maxAgeDays) {
  const rows = (reply?.units?.shares || []).filter((r) => r.val > 1e6 && r.val < 1e12);
  if (!rows.length) return null;
  const last = rows.reduce((a, b) => (b.end > a.end || (b.end === a.end && b.filed >= a.filed) ? b : a));
  return now - Date.parse(last.end) > maxAgeDays * DAY ? null : { n: last.val, end: last.end };
}

/**
 * A stock split changes the price at once, but the share count only at the next filing.
 * If a price jumps or falls by half between two updates, keep the old value until a newer count arrives.
 */
export function valueCompany(price, shares, adr, before) {
  const jump = before ? price / before.price : 1;
  if (before && before.end === shares.end && (before.held || jump > 1.8 || jump < 0.55)) return { ...before, held: true };
  return { price, cap: (price * shares.n) / adr, end: shares.end };
}

export function build(state, now) {
  const items = [];
  for (const c of state.coins?.rows || []) items.push(['c', c.s, c.n, c.p, c.m, c.d]);
  for (const [t, name] of COMPANIES) {
    const v = state.companies?.[t];
    if (v && now - v.at < 2 * DAY && v.cap > 1e8 && v.cap < 2e13) items.push(['s', t, name, round(v.price), round(v.cap), v.held ? null : round(v.change)]);
  }
  if (state.gold) items.push(['m', 'GOLD', 'Gold', round(state.gold.p), round(state.gold.p * OZ_PER_TONNE * GOLD_TONNES), round(state.gold.d)]);
  items.sort((a, b) => b[4] - a[4]);
  return { built: now, coins: state.coins?.at || null, companies: state.stocksAt || null, items };
}

async function getJson(url, headers = {}) {
  const r = await fetch(url, { headers: { 'User-Agent': 'afox-market/1.0 (https://afox.im)', Accept: 'application/json', ...headers } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${new URL(url).host} said ${r.status}`);
  return r.json();
}

async function fetchCoins(state, env, now) {
  const all = await getJson(`${GECKO}&order=market_cap_desc&per_page=250&page=1`, key(env));
  if (!Array.isArray(all) || all.length < 100) throw new Error('Coin list looks wrong');
  const gold = all.find((c) => c.id === 'pax-gold') || all.find((c) => c.id === 'tether-gold');
  if (gold?.current_price > 0) state.gold = { p: gold.current_price, d: gold.price_change_percentage_24h };
  state.coins = {
    at: now,
    rows: all.filter((c) => c.market_cap > 0 && c.current_price > 0 && !isCopy(c))
      .map((c) => ({ s: c.symbol.toUpperCase(), n: c.name, p: round(c.current_price), m: round(c.market_cap), d: round(c.price_change_percentage_24h) })),
  };
}

async function fetchStocks(state, env, now) {
  const page = (Math.floor(now / 60e3 / (env.PACE || 5) / 3) % STOCK_PAGES) + 1;
  const tokens = await getJson(`${GECKO}&category=tokenized-stock&order=volume_desc&per_page=250&page=${page}`, key(env));
  if (!Array.isArray(tokens)) throw new Error('Stock list looks wrong');
  priceCompanies(state, sharePrices(tokens), page, now);
  state.stocksAt = now;
}

export function priceCompanies(state, prices, page, now) {
  state.companies ||= {};
  for (const [t, , , adr = 1, split = 1] of COMPANIES) {
    const p = prices[t], shares = state.shares?.[t], old = state.companies[t];
    if (!p || !shares?.n) continue;
    if (old?.page < page && now - old.at < DAY / 4) continue; // an earlier page has a busier token for it
    let v = valueCompany(p.price / (p.ondo ? split : 1), shares, adr, old);
    if (v.held && shares.next) { // the price and the filings agree there was a split
      Object.assign(shares, shares.next, { next: undefined });
      v = valueCompany(p.price / (p.ondo ? split : 1), shares, adr);
    }
    state.companies[t] = { ...v, change: p.change, page, at: now };
  }
}

/** Some tokens ignore a split and stand for ten new shares. So don't take a count that has jumped until the price jumps too. */
export function nextShares(had, found) {
  const jump = had?.n && found ? found.n / had.n : 1;
  return jump > 1.8 || jump < 0.55 ? { ...had, next: found } : { ...had, ...found };
}

/** Share counts move slowly, so check a few companies at a time, those never checked first */
async function fetchShares(state, now, count) {
  state.shares ||= {};
  const due = COMPANIES.map((c) => [c, state.shares[c[0]]?.checked || 0])
    .filter(([, at]) => now - at > 3 * DAY).sort((a, b) => a[1] - b[1]).slice(0, count);
  let done = 0;
  for (const [[t, , cik, adr]] of due) {
    const id = String(cik).padStart(10, '0');
    const maxAge = adr ? 500 : 220;
    // The cover-page count leaves out companies with several share classes; their earnings-per-share count covers all of them
    let found;
    try {
      found = latestShares(await getJson(`${SEC}${id}/dei/EntityCommonStockSharesOutstanding.json`), now, maxAge)
        || latestShares(await getJson(`${SEC}${id}/us-gaap/WeightedAverageNumberOfDilutedSharesOutstanding.json`), now, maxAge);
    } catch (e) {
      if (!done) throw e;
      break; // keep the ones that worked, and carry on from here next time
    }
    state.shares[t] = { ...nextShares(state.shares[t], found), checked: now };
    done++;
  }
}

const key = (env) => (env.COINGECKO_KEY ? { 'x-cg-demo-api-key': env.COINGECKO_KEY } : {});

/** One small job each time, to stay inside the free plan's 10 milliseconds of computing */
export async function tick(env, now) {
  const state = (await env.DATA.get('state', 'json')) || {};
  const job = Math.floor(now / 60e3 / (env.PACE || 5)) % 3;
  try {
    if (job === 0) await fetchCoins(state, env, now);
    else if (job === 1) await fetchStocks(state, env, now);
    else await fetchShares(state, now, 12);
  } catch (e) {
    await env.DATA.put('error', `${new Date(now).toISOString()} job ${job}: ${e}`); // the last good copy stays up
    return;
  }
  await env.DATA.put('state', JSON.stringify(state));
  if (job !== 2) await env.DATA.put('out', JSON.stringify(build(state, now)));
}

export default {
  scheduled: (event, env) => tick(env, event.scheduledTime),
  async fetch(request, env) {
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (request.method !== 'GET' || new URL(request.url).pathname !== '/data') return new Response('Not found', { status: 404, headers: cors });
    const body = await env.DATA.get('out');
    if (!body) return new Response('No data yet', { status: 503, headers: cors });
    return new Response(body, { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } });
  },
};
