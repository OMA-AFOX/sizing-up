// Sizing Up's data. A timer fetches prices and saves one copy; visitors only ever read that copy,
// so the number of visitors never changes the number of API calls. See README.md for the sums.
import { COMPANIES } from './companies.js';

const GECKO = 'https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&price_change_percentage=7d';
const SEC = 'https://data.sec.gov/api/xbrl/companyconcept/CIK';
const OZ_PER_TONNE = 32150.7466;
// World Gold Council, all gold ever mined, end of Q3 2026
const GOLD_TONNES = 224200;
// Every holding of a fund that owns most of the world's big companies, with its closing price in dollars. Published each trading day.
const HOLDINGS = 'https://www.ishares.com/us/products/239600/ishares-msci-acwi-etf/latest-holdings.csv';
// How much of each currency a dollar buys, for Adding Up. Free, with no key.
const RATES = 'https://api.frankfurter.dev/v2/rates?base=usd';
const CURRENCIES = new Set('GBP EUR BRL AUD CAD CHF JPY INR CNY HKD SGD NZD SEK NOK DKK PLN CZK MXN ZAR AED SAR KRW TRY ILS THB'.split(' '));
const WORLD = 'https://raw.githubusercontent.com/OMA-AFOX/sizing-up/main/world.json';
const AGENT = 'afox-market/1.0 (https://afox.im)';
const DAY = 86400e3;
// The list of share tokens is long, so read one page of it at a time, busiest first
const STOCK_PAGES = 6;

// Copies of something already in the list: wrapped or staked coins, and tokens standing in for gold, stocks, loans or funds
const COPY = /wrapped|staked|bridged|\bpeg(ged)?\b|xstock|tokenized|\bgold\b|treasury|heloc|\bfunds?\b|\bCLO\b|\bSS(TN|TL|L)\b|\bvault\b|warrants|dollar yield|usyc|fasanara|\b[a-z]{1,3}eth\b/i;
const COPY_IDS = new Set(['pax-gold', 'tether-gold', 'coinbase-wrapped-btc', 'lombard-staked-btc', 'blackrock-usd-institutional-digital-liquidity-fund', 'figure-heloc', 'susds', 'ethena-staked-usde', 'jito-staked-sol', 'weth']);
export const isCopy = (c) => COPY_IDS.has(c.id) || (c.id !== 'ethereum' && COPY.test(c.name));

// Pictures all live in one folder, so only the end of the address is kept
const picture = (url) => /\/coins\/images\/([^?]+)/.exec(url || '')?.[1].replace('/large/', '/small/') || null;
const round = (n) => (n == null || !Number.isFinite(n) ? null : +n.toPrecision(6));

/** Tokens that follow a share price, such as AAPLX or AAPLON, by share ticker. The most traded one wins. */
export function sharePrices(tokens) {
  const best = {};
  for (const t of tokens) {
    const m = /^([A-Z.]+?)(X|ON)$/.exec((t.symbol || '').toUpperCase());
    if (!m || !/xstock|ondo/i.test(t.name) || !(t.current_price > 0)) continue;
    const volume = t.total_volume || 0;
    if (!best[m[1]] || volume > best[m[1]].volume) best[m[1]] = { price: t.current_price, change: t.price_change_percentage_24h ?? null, week: t.price_change_percentage_7d_in_currency ?? null, pic: picture(t.image), volume, ondo: m[2] === 'ON' };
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

/** world.json, with the counts worked out. See the note at the top of that file. */
export function world(state) {
  const w = state.world || {}, priced = ([t, name, worth, price, hl, close, base]) => ({ t, name, count: (worth / price) * 1e9, price, hl, close, base });
  return {
    companies: (w.companies || []).map(priced), metals: (w.metals || []).map(priced),
    funds: (w.funds || []).map(([t, name, worth, hl]) => ({ t, name, worth: worth * 1e9, hl })),
  };
}

/** A live price for something in world.json: trade.xyz first, then the last
 *  close from the holdings file, then a token that follows it. None if it's far from the checked one, which means a split or another currency. */
export function livePrice(state, x, now) {
  const c = state.closes?.[x.close], base = x.base || state.refs?.[x.close]?.p;
  const close = c && base ? { p: (x.price * c.p) / base, d: c.d, w: c.w, at: c.at, daily: true } : null;
  for (const l of [state.xyz?.[x.hl], close, state.tokens?.[x.t]]) {
    if (!l || now - l.at > (l.daily ? 8 : 2) * DAY) continue;
    if (!x.price || (l.p < x.price * 1.6 && l.p > x.price / 1.6)) return l;
  }
  return null;
}

/** Each item: kind, ticker, name, price, worth, change over a day, over a week, picture */
export function build(state, now) {
  const items = [], seen = new Set(), all = world(state);
  const add = (kind, t, name, price, worth, day, week, pic) => {
    seen.add(t);
    items.push([kind, t, name, round(price), round(worth), round(day), round(week), pic || null]);
  };
  for (const c of state.coins?.rows || []) items.push(['c', c.s, c.n, c.p, c.m, c.d, c.w ?? null, c.i ?? null]);
  for (const [t, name] of COMPANIES) {
    const v = state.companies?.[t], c = state.closes?.[`${t}|United States`], s = state.shares?.[t], n = (s?.next || s)?.n;
    const closed = c && n && now - c.at < 8 * DAY;
    // Tokens on the later pages hardly trade, so their price can be days old or a few percent out. The last close beats them.
    if (v && now - v.at < 2 * DAY && v.cap > 1e8 && v.cap < 2e13 && !(closed && v.page > 2)) add('s', t, name, v.price, v.cap, v.held ? null : v.change, v.held ? null : v.week, v.pic);
    else if (closed) add('s', t, name, c.p, c.p * n, c.d, c.w, v?.pic);
  }
  for (const x of all.companies) {
    if (seen.has(x.t)) continue;
    const l = livePrice(state, x, now);
    if (l) add('s', x.t, x.name, l.p, l.p * x.count, l.d, l.w, state.tokens?.[x.t]?.pic);
  }
  for (const x of all.funds) {
    const l = livePrice(state, x, now), ref = state.refs?.[x.t];
    if (l && ref) add('e', x.t, x.name, l.p, (x.worth * l.p) / ref.p, l.d, l.w, state.tokens?.[x.t]?.pic);
  }
  for (const x of all.metals) {
    const l = livePrice(state, x, now);
    if (l) add('m', x.t, x.name, l.p, l.p * x.count, l.d, l.w);
  }
  if (state.gold) add('m', 'GOLD', 'Gold', state.gold.p, state.gold.p * OZ_PER_TONNE * GOLD_TONNES, state.gold.d, state.gold.w);
  items.sort((a, b) => b[4] - a[4]);
  return { built: now, coins: state.coins?.at || null, companies: state.stocksAt || null, fx: state.fx, items };
}

/** A fund's checked size belongs to the price on that day, so remember the first price seen for it */
export function setRefs(state, now) {
  state.refs ||= {};
  for (const x of world(state).funds) {
    if (state.refs[x.t]?.worth === x.worth) continue;
    const l = livePrice(state, x, now);
    if (l) state.refs[x.t] = { p: l.p, worth: x.worth };
  }
}

export const readRates = (rows) => Object.fromEntries(rows.filter((x) => CURRENCIES.has(x.quote) && x.rate > 0).map((x) => [x.quote, x.rate]));

async function getJson(url, headers = {}, init = {}) {
  const r = await fetch(url, { ...init, headers: { 'User-Agent': AGENT, Accept: 'application/json', ...headers } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${new URL(url).host} said ${r.status}`);
  return r.json();
}

async function fetchCoins(state, env, now) {
  const all = await getJson(`${GECKO}&order=market_cap_desc&per_page=250&page=1`, key(env));
  if (!Array.isArray(all) || all.length < 100) throw new Error('Coin list looks wrong');
  const gold = all.find((c) => c.id === 'pax-gold') || all.find((c) => c.id === 'tether-gold');
  if (gold?.current_price > 0) state.gold = { p: gold.current_price, d: gold.price_change_percentage_24h, w: gold.price_change_percentage_7d_in_currency };
  state.coins = {
    at: now,
    rows: all.filter((c) => c.market_cap > 0 && c.current_price > 0 && !isCopy(c))
      .map((c) => ({ s: c.symbol.toUpperCase(), n: c.name, p: round(c.current_price), m: round(c.market_cap), d: round(c.price_change_percentage_24h), w: round(c.price_change_percentage_7d_in_currency), i: picture(c.image) })),
  };
}

async function fetchStocks(state, env, now) {
  const page = (Math.floor(now / 60e3 / (env.PACE || 5) / 3) % (STOCK_PAGES + 1)) + 1;
  const list = page > STOCK_PAGES ? 'tokenized-exchange-traded-funds-etfs' : 'tokenized-stock'; // the last turn is for funds
  const tokens = await getJson(`${GECKO}&category=${list}&order=volume_desc&per_page=250&page=${page > STOCK_PAGES ? 1 : page}`, key(env));
  if (!Array.isArray(tokens)) throw new Error('Stock list looks wrong');
  const prices = sharePrices(tokens);
  priceCompanies(state, prices, page, now);
  state.tokens ||= {};
  const listed = world(state);
  for (const { t } of [...listed.companies, ...listed.funds]) {
    const p = prices[t], old = state.tokens[t];
    if (p && !(old?.page < page && now - old.at < DAY / 4)) state.tokens[t] = { p: p.price, d: p.change, w: p.week, pic: p.pic, page, at: now };
  }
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
    state.companies[t] = { ...v, change: p.change, week: p.week, pic: p.pic, page, at: now };
  }
}

/** Some tokens ignore a split and stand for ten new shares. So don't take a count that has jumped until the price jumps too. */
export function nextShares(had, found) {
  const jump = had?.n && found ? found.n / had.n : 1;
  return jump > 1.8 || jump < 0.55 ? { ...had, next: found } : { ...had, ...found };
}

/** Prices from trade.xyz on Hyperliquid: Samsung, SK Hynix, silver and others that trade nowhere else we can read */
async function fetchXyz(state, now) {
  const [meta, live] = await getJson('https://api.hyperliquid.xyz/info', { 'Content-Type': 'application/json' }, { method: 'POST', body: '{"type":"metaAndAssetCtxs","dex":"xyz"}' });
  readXyz(state, meta, live, now);
}

export function readXyz(state, meta, live, now) {
  const { companies, funds, metals } = world(state);
  const wanted = new Set([...companies, ...funds, ...metals].map((x) => x.hl).filter(Boolean));
  const today = Math.floor(now / DAY);
  state.xyz ||= {};
  meta.universe.forEach(({ name, isDelisted }, i) => {
    const t = name.replace('xyz:', ''), p = +(live[i]?.oraclePx || live[i]?.markPx), before = +live[i]?.prevDayPx;
    if (!wanted.has(t) || isDelisted || !(p > 0)) return;
    // One price a day is kept, to work out the change over a week
    const days = (state.xyz[t]?.days || []).filter(([d]) => d > today - 8 && d < today);
    const old = days.find(([d]) => d <= today - 7);
    state.xyz[t] = { p, d: before > 0 ? (p / before - 1) * 100 : null, w: old ? (p / old[1] - 1) * 100 : null, at: now, days: [...days, [today, state.xyz[t]?.days?.find(([d]) => d === today)?.[1] ?? p]] };
  });
}

/** Reads the holdings file. Keeps a price per day for the ones we list, for the change over a day and a week. */
export function readHoldings(state, csv) {
  const day = Date.parse((/Fund Holdings as of,"([^"]+)"/.exec(csv.slice(0, 2000))?.[1] || '') + ' UTC');
  if (!day) throw new Error('Holdings file looks wrong');
  const wanted = new Map([...world(state).companies.map((x) => x.close), ...COMPANIES.map(([t]) => `${t}|United States`)].map((k) => [k, null])), tickers = new Set([...wanted.keys()].map((k) => k?.split('|')[0]));
  for (const line of csv.split('\n')) {
    const t = line.slice(1, line.indexOf('"', 1));
    if (!tickers.has(t)) continue;
    // Ticker, name, sector, class, value, weight, notional, quantity, price, location
    const f = line.trim().slice(1, -1).split('","');
    const k = `${t}|${f[9]}`, p = +(f[8] || '').replaceAll(',', '');
    if (wanted.has(k) && f[3] === 'Equity' && p > 0) wanted.set(k, p);
  }
  const d = day / DAY;
  state.closes ||= {}; state.refs ||= {};
  let found = 0;
  for (const [k, p] of wanted) {
    if (!p) continue;
    found++;
    state.refs[k] ||= { p };
    const days = (state.closes[k]?.days || []).filter(([x]) => x < d && x > d - 9);
    const last = days.at(-1), week = days.findLast(([x]) => x <= d - 7);
    state.closes[k] = { p, d: last ? (p / last[1] - 1) * 100 : null, w: week ? (p / week[1] - 1) * 100 : null, at: day, days: [...days, [d, p]] };
  }
  if (found < 50) throw new Error(`Only ${found} companies in the holdings file`);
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

/**
 * Everything is saved under one key, `all`: the list visitors see, a line break, then the working data. Saving once
 * instead of twice keeps the free plan's daily writes under half, which is when Cloudflare starts sending emails.
 * `out` and `state` are the older separate copies, read only if `all` is missing.
 */
const pack = (out, state) => `${JSON.stringify(out)}\n${JSON.stringify(state)}`;
async function readState(env) {
  const all = await env.DATA.get('all');
  return (all ? JSON.parse(all.slice(all.indexOf('\n') + 1)) : await env.DATA.get('state', 'json')) || {};
}
async function readOut(env) {
  const all = await env.DATA.get('all');
  return all ? all.slice(0, all.indexOf('\n')) : env.DATA.get('out');
}

/** One small job each time, to stay inside the free plan's 10 milliseconds of computing */
export async function tick(env, now) {
  const state = await readState(env);
  const job = Math.floor(now / 60e3 / (env.PACE || 5)) % 3;
  try {
    if (job === 0) await fetchCoins(state, env, now);
    else if (job === 1) await fetchStocks(state, env, now);
    else {
      if (now - (state.worldAt || 0) > DAY / 4) { // a turn of its own four times a day, as the file is big
        state.worldAt = now;
        const w = await getJson(WORLD).catch(() => null);
        if (w?.companies?.length) state.world = w;
        const rates = await getJson(RATES).catch(() => null);
        if (Array.isArray(rates)) state.fx = { ...state.fx, ...readRates(rates) };
        try {
          const r = await fetch(HOLDINGS, { headers: { 'User-Agent': AGENT } });
          if (!r.ok) throw new Error(`iShares said ${r.status}`);
          readHoldings(state, await r.text());
        } catch (e) { await env.DATA.put('error', `${new Date(now).toISOString()} holdings: ${e}`); }
      } else {
        await fetchXyz(state, now).catch((e) => env.DATA.put('error', `${new Date(now).toISOString()} trade.xyz: ${e}`));
        await fetchShares(state, now, 6);
      }
    }
    setRefs(state, now);
  } catch (e) {
    await env.DATA.put('error', `${new Date(now).toISOString()} job ${job}: ${e}`); // the last good copy stays up
    return;
  }
  await env.DATA.put('all', pack(build(state, now), state));
}

export default {
  scheduled: (event, env) => tick(env, event.scheduledTime),
  async fetch(request, env) {
    const cors = { 'Access-Control-Allow-Origin': '*' };
    if (request.method !== 'GET' || new URL(request.url).pathname !== '/data') return new Response('Not found', { status: 404, headers: cors });
    const body = await readOut(env);
    if (!body) return new Response('No data yet', { status: 503, headers: cors });
    return new Response(body, { headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' } });
  },
};
