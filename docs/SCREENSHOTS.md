# Screenshots to capture before submission

The Builder Kit requires 2–4 screenshots in the README. Capture these three
from the running app and save them in this `docs/` folder with exactly these
names, then uncomment the image lines in `README.md`:

1. `screenshot-overview.png` — open http://localhost:3000 with default
   filters. Summary cards, filter bar and the ranked table should all be
   visible.
2. `screenshot-dead-pools.png` — open http://localhost:3000/?status=dead
   (or click the **Dead** status filter).
3. `screenshot-pool-detail.png` — open http://localhost:3000/?detail=first
   (or click any pool row) so the score-breakdown panel is open.

Tips:

- Use a wide window (≥ 1280px) so the full table is readable.
- Demo mode shows an amber “Demo mode” banner. That is honest and fine, but
  if the Analyst API key has arrived, put it in `.env`, restart, and retake
  the screenshots with live data (green “Live · CoinGecko” badge) for the
  final submission.
- Never screenshot `.env` or anything containing the API key.
