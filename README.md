# Long-tail Screener

**Solana pools the market stopped looking at — alive, fading, or dead?**

Thousands of Solana liquidity pools sit in the long tail: too small for
trending lists, too quiet for dashboards, but not all of them are dead. Some
still trade every day; others have not seen a swap in weeks. Long-tail
Screener pulls Solana pool data from the CoinGecko onchain API and screens it
by 24h volume, liquidity, pool age, turnover and transaction count, so you can
quickly separate pools that are still **alive** from ones that are **fading**
or **dead** — and find the overlooked ones in between.

Built for the **Long Tail hackathon** (Superteam × CoinGecko), Analytics,
Data & Media track. Working title; final project name may change before
submission.

## Screenshots

> TODO before submission: add 2–4 real screenshots here (Builder Kit
> requirement). Suggested captures, see `docs/SCREENSHOTS.md`:
>
> 1. Overview — summary cards, filters and the ranked pool table
>    (`docs/screenshot-overview.png`)
> 2. Dead pools view — status filter set to **Dead**
>    (`docs/screenshot-dead-pools.png`)
> 3. Pool detail — score breakdown and “why this status?”
>    (`docs/screenshot-pool-detail.png`)
>
> Screenshots taken in demo mode show the demo banner; retake with live data
> once the Analyst key is in `.env` if possible.

<!-- ![Overview](docs/screenshot-overview.png) -->
<!-- ![Dead pools](docs/screenshot-dead-pools.png) -->
<!-- ![Pool detail](docs/screenshot-pool-detail.png) -->

## Features

- **Pool table** — price, 24h price change, 24h volume, liquidity, turnover
  (volume ÷ liquidity), 24h transactions, pool age and DEX for each Solana pool.
- **Activity score (0–100)** and **alive / fading / dead** status for every
  pool, with a per-pool breakdown and plain-language reasons. These are this
  project's own calculations (see Methodology), not CoinGecko fields, and the
  UI labels them as such.
- **Filters** — free-text search (pool name, DEX, pool/token address), status,
  and min/max ranges for 24h volume, liquidity and pool age in hours.
- **Sorting** — by score, volume, liquidity, turnover, transactions, price
  change or age, ascending or descending (click a column header or use the
  sort controls).
- **Summary cards** — pools shown, alive/fading/dead counts, total 24h volume
  and median liquidity for the current filter set.
- **Pool detail panel** — full metrics, score breakdown, status reasons, pool
  and base-token addresses, and a Solscan link in live mode.
- **Demo mode** — with no API key configured the app runs fully on invented
  sample pools, clearly labelled with a demo banner, so it can be demoed and
  screenshotted before a key is available. Demo addresses are fake and do not
  exist on Solana.

## Setup

Requirements: Node.js ≥ 20.12. No external dependencies — nothing to install.

```bash
git clone <repo-url>
cd <repo>
cp env.example .env   # then fill in your own COINGECKO_API_KEY
npm start             # or: node server.mjs
```

Then open http://localhost:3000.

- With `COINGECKO_API_KEY` set in `.env` (or the environment), the app serves
  **live** Solana pool data from CoinGecko. The megafilter endpoint used here
  requires Analyst-level access or above.
- Without a key, it serves **demo mode** sample data with a visible banner.
- `PORT` in `.env` changes the local port (default `3000`).

`env.example` (never commit `.env`, never put a real key in `env.example`):

```dotenv
COINGECKO_API_KEY=
PORT=3000
```

The API key is read **server-side only** (`server.mjs` / `src/coingecko.mjs`)
and sent to CoinGecko in the `x-cg-pro-api-key` header. The browser only
talks to this app's own `/api/pools` endpoint and never sees the key.
`.gitignore` excludes `.env`.

## How CoinGecko API is used

CoinGecko onchain data is the core of the product — every pool, price,
volume, liquidity and transaction figure in the UI comes from it in live mode.

| Endpoint | Used for |
| --- | --- |
| `GET https://pro-api.coingecko.com/api/v3/onchain/pools/megafilter?networks=solana` | The screener itself: Solana pools screened by 24h volume, liquidity (reserve) and pool age. The UI's volume/liquidity/age ranges are mapped onto megafilter parameters (`h24_volume_usd_min/max`, `reserve_in_usd_min/max`, `pool_created_hour_min/max`) and also applied locally so displayed results always match the chosen filters. Analyst+ only. |
| `GET /onchain/networks/solana/trending_pools`, `/new_pools`, `/tokens/{address}/info`, `/pools/{pool}/ohlcv/{timeframe}` | Mapped in `src/coingecko.mjs` for follow-up features (trending/new pool tabs, token safety info, mini charts); not yet wired into the UI. |

Implementation notes:

- Base URL `https://pro-api.coingecko.com/api/v3`, Solana network ID `solana`.
- Responses are normalised defensively in `src/screener.mjs`
  (`normalizePool`), so missing/renamed fields degrade to “—” instead of
  crashing the UI.
- If CoinGecko rejects the megafilter parameter set with HTTP 400, the server
  retries once with minimal parameters (`networks=solana`) and filters
  locally. Other upstream errors (401/403 key or plan problems, 429 rate
  limit, timeouts) are surfaced in the UI with a plain-language explanation;
  the key and raw upstream body are never echoed to the browser.
- Live responses are cached in memory for 60 seconds per parameter set to
  respect Analyst rate limits.
- Attribution: “Pool data by CoinGecko” is shown in the footer wherever data
  is displayed, per the CoinGecko attribution guide
  (https://brand.coingecko.com/resources/attribution-guide).

## How Solana is used

The screener is entirely about **Solana onchain liquidity pools**: every row
is a Solana DEX pool (Raydium, Orca, Meteora, …) identified by its pool
account address and base-token mint address, with onchain-derived metrics
(reserve/liquidity, swap volume, buy/sell transaction counts, pool creation
time). In live mode each pool links out to its Solscan account page so users
can verify the pool on-chain. The app is read-only: it does not connect a
wallet, sign transactions, or trade.

## Methodology (our calculations, not CoinGecko fields)

**Activity score, 0–100** (`scorePool` in `src/screener.mjs`):

| Component | Points | Scale |
| --- | --- | --- |
| Liquidity | 0–25 | log scale, $1k → 0, $1M → 25 |
| 24h volume | 0–25 | log scale, $100 → 0, $1M → 25 |
| Turnover (volume ÷ liquidity) | 0–25 | √turnover, capped at 1.0x |
| 24h transactions | 0–25 | log scale, 1 → ~0, 1,000 → 25 |

**Status** (`classify` in `src/screener.mjs`):

- **Dead** — 24h volume < $100, or < 5 transactions in 24h, or liquidity
  < $1k. A pool younger than 2 hours is never called dead yet.
- **Fading** — 24h volume < $5k, or turnover < 0.05x, or < 50 transactions
  in 24h.
- **Alive** — everything else.

Each pool's detail panel shows the exact reasons behind its status. This is a
discovery tool, not financial advice; a high score says a pool is active, not
that its token is safe or a good buy.

## Project structure

```
server.mjs          Zero-dependency Node HTTP server + /api/pools, /api/health
src/coingecko.mjs   Server-side CoinGecko Analyst client (key stays server-side)
src/screener.mjs    Normalisation, activity score, alive/fading/dead, filters/sort
src/demo-data.mjs   Invented sample pools for demo mode (labelled in the UI)
public/             index.html, styles.css, app.js, favicon.svg (no build step)
env.example         COINGECKO_API_KEY= / PORT=3000 template, no real key
docs/SCREENSHOTS.md How to capture the README screenshots
```

## Notes and limitations

- Live mode needs an Analyst-level (or above) CoinGecko key because
  `/onchain/pools/megafilter` is Analyst+ only. Without one, demo mode is
  used and labelled as such everywhere sample data appears.
- Megafilter parameter names follow the Builder Kit / CoinGecko docs notes
  and are pending final verification against the live Analyst API; the
  HTTP 400 fallback + local filtering above keep the screener correct either
  way.
- Only the first megafilter page is fetched; very deep long-tail pools beyond
  that page are out of scope for this hackathon build.
- `checks=good_gt_score` and token safety data (mint/freeze authority,
  holder distribution) are deliberately not used as default filters, because
  the point of this screener is to *see* fading and dead pools, not hide
  them. (`no_honeypot` checks are unsupported on Solana.)
