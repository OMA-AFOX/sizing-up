# Pecking Order

Companies, coins and gold in one ranking by size. Pick any two and see what one would cost if it were as big as the other.

[Open it](https://afox.im/experiments/pecking-order/)

No build step: serve this folder with `python3 -m http.server`. `npm test` checks the sums and the Worker. Arthur Fox Consulting copies `main` when it's released.

## Where the numbers come from

`worker/` is a small Cloudflare Worker, `afox-market`. Every 5 minutes it does one job in turn: coins and gold, share prices, then SEC share counts. It saves one copy, and visitors only read that, so more visitors never means more API calls.

- **Coins and gold:** CoinGecko's top 250, without wrapped or staked copies. Gold's price comes from the PAXG token, times the World Gold Council's estimate of all gold ever mined.
- **Companies:** the price of a token that follows the share (xStocks or Ondo, also from CoinGecko) times the share count in the latest SEC filing. A company with no token, or no recent count, is left out.
- **Splits:** if a price halves or doubles between updates, the old value stays until a newer share count arrives.

## Limits, all on free plans

- CoinGecko: 2 calls every 15 minutes, about 6,000 a month. The free Demo plan allows 10,000. It needs the credit shown in the footer and doesn't cover commercial use.
- Cloudflare Workers: 100,000 requests a day, shared with the scoreboard. KV: 480 writes a day of 1,000.

## Publishing the Worker

Create a KV namespace, put its id in `worker/wrangler.jsonc`, then run `npx wrangler deploy` in `worker/`. Set `COINGECKO_KEY` with `npx wrangler secret put COINGECKO_KEY`. It runs without a key, but the shared limit is unreliable. All the companies take about 6 hours to fill in the first time.

## Adding a company

Add its ticker, name and SEC filer number to `worker/src/companies.js`. For a foreign company, also add how many ordinary shares one US-listed share stands for.
