// Server-side CoinGecko Analyst client for the Long Tail hackathon.
//
// The API key must never reach client code or the repo: keep it in `.env`
// (see env.example) and only import this module from server code. The browser
// only ever talks to this app's own `/api/*` endpoints.

const DEFAULT_BASE_URL = "https://pro-api.coingecko.com/api/v3";

export function hasApiKey() {
  return Boolean(process.env.COINGECKO_API_KEY?.trim());
}

function baseUrl() {
  // Optional override, mainly so tests can point at a local mock upstream.
  return (process.env.COINGECKO_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
}

export class CoinGeckoError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "CoinGeckoError";
    this.status = status;
  }
}

export async function cgGet(path, params = {}) {
  const key = process.env.COINGECKO_API_KEY?.trim();
  if (!key) {
    throw new CoinGeckoError(
      "COINGECKO_API_KEY is not set — copy env.example to .env and fill it in, " +
        "or run without a key to use the clearly labelled demo mode.",
      0,
    );
  }

  const url = new URL(baseUrl() + path);
  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(name, String(value));
    }
  }

  let res;
  try {
    res = await fetch(url, {
      headers: { "x-cg-pro-api-key": key, accept: "application/json" },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    throw new CoinGeckoError(
      `Could not reach the CoinGecko API (${err.name === "TimeoutError" ? "request timed out" : "network error"}). ` +
        "Check your connection and try again.",
      0,
    );
  }

  if (!res.ok) {
    // Never echo the key or the raw upstream body back to the browser.
    const hint =
      res.status === 401 || res.status === 403
        ? "The key was rejected — check that COINGECKO_API_KEY is correct and that the plan includes Analyst-level onchain access (megafilter is Analyst+ only)."
        : res.status === 429
          ? "Rate limit hit — wait a moment and refresh."
          : res.status === 400
            ? "CoinGecko rejected the request parameters."
            : "CoinGecko returned an unexpected error.";
    throw new CoinGeckoError(`CoinGecko ${path} failed: HTTP ${res.status}. ${hint}`, res.status);
  }

  return res.json();
}

// Endpoint map for this project (concept 1 — long-tail screener). The
// megafilter endpoint is Analyst+ only, which is why the free Analyst claim
// matters. Note: `no_honeypot` checks are unsupported on Solana.
export const endpoints = {
  megafilter: (params) => cgGet("/onchain/pools/megafilter", params),
  trendingPoolsSolana: () => cgGet("/onchain/networks/solana/trending_pools"),
  newPoolsSolana: () => cgGet("/onchain/networks/solana/new_pools"),
  tokenInfoSolana: (address) => cgGet(`/onchain/networks/solana/tokens/${address}/info`),
  poolOhlcvSolana: (pool, timeframe) =>
    cgGet(`/onchain/networks/solana/pools/${pool}/ohlcv/${timeframe}`),
};
