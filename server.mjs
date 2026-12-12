// Long-tail screener — zero-dependency Node.js server.
//
//   node server.mjs        (or: npm start)
//
// With COINGECKO_API_KEY set (in .env or the environment) it serves live
// Solana pool data from the CoinGecko onchain megafilter endpoint
// (Analyst+). Without a key it serves clearly labelled demo data so the
// app can be run, demoed and screenshotted before the key arrives.
//
// The API key is only ever read here, server-side. The browser talks to
// this server's /api/* endpoints and never sees the key.

import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

import { CoinGeckoError, endpoints, hasApiKey } from "./src/coingecko.mjs";
import { applyFilters, megafilterParams, normalizePool, summarize } from "./src/screener.mjs";
import { demoPools } from "./src/demo-data.mjs";

// Built-in .env loading (Node >= 20.12). A missing .env is fine: demo mode.
try {
  process.loadEnvFile(new URL(".env", import.meta.url));
} catch {
  /* no .env file — environment variables / demo mode */
}

const ROOT = fileURLToPath(new URL(".", import.meta.url));
const PUBLIC_DIR = join(ROOT, "public");
const PORT = Number(process.env.PORT) || 3000;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(payload);
}

const parseNum = (value) => {
  if (value === null || value === "") return undefined;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

function parseQuery(searchParams) {
  const status = searchParams.get("status");
  const sort = searchParams.get("sort");
  const order = searchParams.get("order");
  return {
    q: searchParams.get("q") ?? "",
    status: ["alive", "fading", "dead"].includes(status) ? status : "all",
    minVolume: parseNum(searchParams.get("minVolume")),
    maxVolume: parseNum(searchParams.get("maxVolume")),
    minLiquidity: parseNum(searchParams.get("minLiquidity")),
    maxLiquidity: parseNum(searchParams.get("maxLiquidity")),
    minAgeHours: parseNum(searchParams.get("minAgeHours")),
    maxAgeHours: parseNum(searchParams.get("maxAgeHours")),
    sort: ["score", "volume", "liquidity", "age", "change", "turnover", "txns"].includes(sort)
      ? sort
      : "score",
    order: order === "asc" ? "asc" : "desc",
    limit: parseNum(searchParams.get("limit")) ?? 50,
  };
}

// Short-lived cache so repeated UI refreshes don't burn the Analyst rate
// limit. Keyed by the megafilter parameters actually sent upstream.
const liveCache = new Map();
const CACHE_TTL_MS = 60_000;

async function fetchLivePools(query) {
  const params = megafilterParams(query);
  const cacheKey = JSON.stringify(params);
  const cached = liveCache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.pools;

  let payload;
  try {
    payload = await endpoints.megafilter(params);
  } catch (err) {
    // If CoinGecko rejects our parameter set (names not yet verified live),
    // retry once with the minimal known-good set and filter locally.
    if (err instanceof CoinGeckoError && err.status === 400) {
      payload = await endpoints.megafilter({ networks: "solana", page: 1 });
    } else {
      throw err;
    }
  }

  const rows = Array.isArray(payload?.data) ? payload.data : [];
  const pools = rows.map(normalizePool);
  liveCache.set(cacheKey, { at: Date.now(), pools });
  return pools;
}

async function handlePools(url, res) {
  const query = parseQuery(url.searchParams);
  const live = hasApiKey();

  let allPools;
  try {
    allPools = live ? await fetchLivePools(query) : demoPools();
  } catch (err) {
    const message =
      err instanceof CoinGeckoError
        ? err.message
        : "Unexpected error while loading pool data. Please try again.";
    return sendJson(res, 502, { error: message, mode: "live" });
  }

  const pools = applyFilters(allPools, query);
  return sendJson(res, 200, {
    mode: live ? "live" : "demo",
    source: live
      ? "CoinGecko onchain API — GET /onchain/pools/megafilter (networks=solana)"
      : "Demo data (invented sample pools — not real market data)",
    fetchedAt: new Date().toISOString(),
    count: pools.length,
    summary: summarize(pools),
    pools,
  });
}

async function serveStatic(pathname, res) {
  const relative = pathname === "/" ? "index.html" : pathname.slice(1);
  const filePath = normalize(join(PUBLIC_DIR, relative));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "content-type": "text/plain" });
    return res.end("Forbidden");
  }
  try {
    const body = await readFile(filePath);
    res.writeHead(200, {
      "content-type": MIME[extname(filePath)] ?? "application/octet-stream",
      "cache-control": "no-cache",
    });
    res.end(body);
  } catch {
    res.writeHead(404, { "content-type": "text/plain" });
    res.end("Not found");
  }
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
    if (req.method !== "GET") {
      return sendJson(res, 405, { error: "Method not allowed" });
    }
    if (url.pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        mode: hasApiKey() ? "live" : "demo",
        time: new Date().toISOString(),
      });
    }
    if (url.pathname === "/api/pools") return await handlePools(url, res);
    if (url.pathname.startsWith("/api/")) {
      return sendJson(res, 404, { error: "Unknown API endpoint" });
    }
    return await serveStatic(url.pathname, res);
  } catch (err) {
    console.error(err);
    return sendJson(res, 500, { error: "Internal server error" });
  }
});

server.listen(PORT, () => {
  console.log(`Long-tail screener running at http://localhost:${PORT}`);
  console.log(
    hasApiKey()
      ? "Mode: LIVE — CoinGecko Analyst onchain data (key read server-side from environment)"
      : "Mode: DEMO — no COINGECKO_API_KEY set, serving clearly labelled sample data",
  );
});
