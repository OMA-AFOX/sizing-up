# Sizing Up

The world's biggest companies, coins, funds and metals in one ranking. Pick any two and see what one would cost if it were as big as the other.

[Open it](https://afox.im/experiments/sizing-up/)

Called Pecking Order until 25 December 2026; the old address forwards here.

No build step: serve this folder with `python3 -m http.server`. `npm test` checks the sums and the Worker. Arthur Fox Consulting copies `main` when it's released.

## Where the numbers come from

`worker/` is a small Cloudflare Worker, `afox-market`. Every 5 minutes it does one job in turn: coins and gold, share prices (one of six pages of companies or one of funds each time, so each updates about every 105 minutes), then trade.xyz prices and SEC share counts. It saves one copy, and visitors only read that, so more visitors never means more API calls.

- **Coins and gold:** CoinGecko's top 250, without wrapped or staked copies. Gold's price comes from the PAXG token, times the World Gold Council's estimate of all gold ever mined.
- **US companies:** the price of a token that follows the share (xStocks or Ondo, also from CoinGecko) times the share count in the latest SEC filing. A company with no token, or no recent count, is left out.
- **Exchange rates:** from Frankfurter, every 6 hours, for [Adding Up](https://afox.im/experiments/adding-up/), which uses the same data.
- **Splits:** xStocks tokens follow a split. Ondo's ignore it, and stand for ten new shares instead. So a jump in the price or the share count is only believed once the other jumps too. For a past split, `companies.js` says how many shares an Ondo token stands for (Netflix 10, ServiceNow 5, Carvana 5, CrowdStrike 4). Check this when adding a company.
- **Everything else:** `world.json` lists the rest of the world's biggest companies, plus funds and metals. The Worker rereads it from GitHub every 6 hours, so editing and pushing that file is enough. Prices come from trade.xyz on Hyperliquid, then the daily holdings file of the iShares MSCI ACWI fund (closing prices in dollars for about 2,200 companies, read four times a day), then tokens. Nothing is listed without one of those, so nothing goes stale: a price older than 8 days drops off.
- **Moved to `world.json`** because the SEC count misled: Palantir, BlackRock and Carvana (diluted or partial counts), Toyota and SAP (counts that include shares the company holds itself).
- **Not in that fund:** China Mobile, CNOOC, International Holding Company and Southern Copper. They're in `world.json` and will appear if a price turns up.
- **Upkeep:** share counts drift by a percent or two a year. Refresh `world.json` once or twice a year, and when a company in it splits its shares, which makes it drop off the list.

## Limits, all on free plans

- CoinGecko: 2 calls every 15 minutes, about 6,000 a month. The free Demo plan allows 10,000. It needs the credit shown in the footer and doesn't cover commercial use.
- Cloudflare Workers: 100,000 requests a day, shared with the scoreboard. KV: 288 writes a day of 1,000 (one per update, plus one for each failure). Keep it under 500, as Cloudflare emails every day it passes half.

## Publishing the Worker

The last failure, if any, is under `error` in the KV namespace.

Pushing here doesn't publish it: run `npx wrangler deploy` in `worker/`, signed in to the Cloudflare account, or upload it through the Cloudflare API (list `COINGECKO_KEY` as an inherited binding, or the upload drops it). It needs `COINGECKO_KEY`, a free CoinGecko Demo key, saved as a secret on the Worker. Without one, CoinGecko refuses Cloudflare's shared addresses (error 429). All the companies take about 3 hours to fill in the first time.

## Adding a company

Add its ticker, name and SEC filer number to `worker/src/companies.js`. For a foreign company, also add how many ordinary shares one US-listed share stands for.
