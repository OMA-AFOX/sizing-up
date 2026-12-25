# Pecking Order

The world's biggest companies, coins, funds and metals in one ranking. Pick any two and see what one would cost if it were as big as the other.

[Open it](https://afox.im/experiments/pecking-order/)

No build step: serve this folder with `python3 -m http.server`. `npm test` checks the sums and the Worker. Arthur Fox Consulting copies `main` when it's released.

## Where the numbers come from

`worker/` is a small Cloudflare Worker, `afox-market`. Every 5 minutes it does one job in turn: coins and gold, share prices (one of six pages of companies or one of funds each time, so each updates about every 105 minutes), then trade.xyz prices and SEC share counts. It saves one copy, and visitors only read that, so more visitors never means more API calls.

- **Coins and gold:** CoinGecko's top 250, without wrapped or staked copies. Gold's price comes from the PAXG token, times the World Gold Council's estimate of all gold ever mined.
- **US companies:** the price of a token that follows the share (xStocks or Ondo, also from CoinGecko) times the share count in the latest SEC filing. A company with no token, or no recent count, is left out.
- **Splits:** xStocks tokens follow a split. Ondo's ignore it, and stand for ten new shares instead. So a jump in the price or the share count is only believed once the other jumps too. For a past split, `companies.js` says how many shares an Ondo token stands for (Netflix 10, ServiceNow 5, Carvana 5, CrowdStrike 4). Check this when adding a company.
- **Everything else:** `world.json` holds the rest of the world's biggest companies (Saudi Aramco, Samsung, the Chinese banks), US ones the SEC route misses, funds and metals, checked by hand. The Worker rereads it from GitHub every 6 hours, so editing and pushing that file is enough. Live prices come from trade.xyz on Hyperliquid (no key) or a token when there is one. Otherwise the page shows the checked price and its date. Refresh it every month or two, mainly for the ones with a date.

## Limits, all on free plans

- CoinGecko: 2 calls every 15 minutes, about 6,000 a month. The free Demo plan allows 10,000. It needs the credit shown in the footer and doesn't cover commercial use.
- Cloudflare Workers: 100,000 requests a day, shared with the scoreboard. KV: 576 writes a day of 1,000.

## Publishing the Worker

The last failure, if any, is under `error` in the KV namespace.

Pushing here doesn't publish it: run `npx wrangler deploy` in `worker/`, signed in to the Cloudflare account, or upload it through the Cloudflare API (list `COINGECKO_KEY` as an inherited binding, or the upload drops it). It needs `COINGECKO_KEY`, a free CoinGecko Demo key, saved as a secret on the Worker. Without one, CoinGecko refuses Cloudflare's shared addresses (error 429). All the companies take about 3 hours to fill in the first time.

## Adding a company

Add its ticker, name and SEC filer number to `worker/src/companies.js`. For a foreign company, also add how many ordinary shares one US-listed share stands for.
