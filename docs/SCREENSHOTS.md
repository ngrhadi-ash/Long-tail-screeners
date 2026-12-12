# Screenshots

The three README screenshots in this folder were captured on 12 December 2026
from the running app with live CoinGecko Analyst data (Solana long-tail pools
screened by 24h volume and liquidity), at 1600×1000:

1. `screenshot-overview.png` — http://localhost:3000 with default filters.
   Summary cards, filter bar and the ranked table are visible.
2. `screenshot-dead-pools.png` — http://localhost:3000/?status=dead, the
   **Dead** status filter.
3. `screenshot-pool-detail.png` — http://localhost:3000/?detail=first, the
   score-breakdown panel open.

`demo.mp4` in this folder is a short demo video built from these captures.

To retake them:

- Run the app with your Analyst key in `.env` for live data (green
  “Live · CoinGecko” badge), or without a key for clearly labelled demo mode.
- Use a wide window (≥ 1280px) so the full table is readable.
- Never screenshot `.env` or anything containing the API key.
