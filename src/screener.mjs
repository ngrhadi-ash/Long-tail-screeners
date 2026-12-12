// Screener logic: normalising CoinGecko onchain pool payloads, the activity
// score, alive/fading/dead classification, filtering and sorting.
//
// IMPORTANT (Builder Kit rule): the score, status and reasons produced here
// are this project's own calculations from CoinGecko fields — they are not
// CoinGecko fields, and the UI labels them as such.

const num = (value) => {
  const n = typeof value === "string" ? Number(value) : value;
  return Number.isFinite(n) ? n : null;
};

// CoinGecko onchain payloads nest some metrics per timeframe
// (e.g. volume_usd: { h24: "1234.5" }); accept flat numbers too.
const pickWindow = (value, window = "h24") => {
  if (value && typeof value === "object") return num(value[window]);
  return num(value);
};

const stripNetworkPrefix = (id) =>
  typeof id === "string" && id.includes("_") ? id.slice(id.indexOf("_") + 1) : id;

/**
 * Normalise one pool object from the CoinGecko onchain API
 * (megafilter / trending_pools / new_pools share this shape) into the flat
 * record the UI consumes. Defensive about missing/renamed fields so a
 * payload change degrades to "—" in the UI instead of crashing.
 */
export function normalizePool(raw) {
  const attrs = raw?.attributes ?? {};
  const rel = raw?.relationships ?? {};
  const tx = attrs.transactions?.h24 ?? {};
  const buys = num(tx.buys);
  const sells = num(tx.sells);

  const createdAt = attrs.pool_created_at ?? null;
  const ageHours = createdAt
    ? Math.max(0, (Date.now() - new Date(createdAt).getTime()) / 3_600_000)
    : null;

  const pool = {
    id: raw?.id ?? attrs.address ?? null,
    name: attrs.name ?? "Unknown pool",
    dex: rel.dex?.data?.id ?? attrs.dex ?? null,
    poolAddress: attrs.address ?? stripNetworkPrefix(raw?.id) ?? null,
    baseTokenAddress: stripNetworkPrefix(rel.base_token?.data?.id) ?? null,
    quoteTokenAddress: stripNetworkPrefix(rel.quote_token?.data?.id) ?? null,
    priceUsd: num(attrs.base_token_price_usd),
    priceChange24h: pickWindow(attrs.price_change_percentage),
    volume24hUsd: pickWindow(attrs.volume_usd),
    liquidityUsd: num(attrs.reserve_in_usd),
    fdvUsd: num(attrs.fdv_usd),
    marketCapUsd: num(attrs.market_cap_usd),
    txns24h: buys !== null || sells !== null ? (buys ?? 0) + (sells ?? 0) : num(tx.count),
    buys24h: buys,
    sells24h: sells,
    poolCreatedAt: createdAt,
    ageHours,
  };
  return enrich(pool);
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));
const logScore = (value, floorLog, ceilLog, max) =>
  value === null || value <= 0
    ? 0
    : max * clamp01((Math.log10(value) - floorLog) / (ceilLog - floorLog));

/**
 * Activity score 0–100, this project's own calculation:
 *   liquidity  0–25  log scale, $1k → 0, $1M → 25
 *   volume24h  0–25  log scale, $100 → 0, $1M → 25
 *   turnover   0–25  sqrt(volume / liquidity), capped at 1.0x
 *   txns24h    0–25  log scale, 1 → ~0, 1,000 → 25
 */
export function scorePool(pool) {
  const turnover =
    pool.volume24hUsd !== null && pool.liquidityUsd
      ? pool.volume24hUsd / pool.liquidityUsd
      : null;

  const breakdown = {
    liquidity: logScore(pool.liquidityUsd, 3, 6, 25),
    volume: logScore(pool.volume24hUsd, 2, 6, 25),
    turnover: turnover === null ? 0 : 25 * Math.sqrt(clamp01(turnover)),
    transactions:
      pool.txns24h === null ? 0 : 25 * clamp01(Math.log10(pool.txns24h + 1) / 3),
  };
  const score = Math.round(
    breakdown.liquidity + breakdown.volume + breakdown.turnover + breakdown.transactions,
  );
  return { score, breakdown, turnover };
}

/**
 * Alive / fading / dead, this project's own classification:
 *   dead   — 24h volume < $100, or < 5 transactions, or liquidity < $1k
 *            (a pool younger than 2h is never called dead yet)
 *   fading — 24h volume < $5k, or turnover < 0.05x, or < 50 transactions
 *   alive  — everything else
 */
export function classify(pool) {
  const { volume24hUsd: vol, liquidityUsd: liq, txns24h: tx, ageHours } = pool;
  const turnover = vol !== null && liq ? vol / liq : null;
  const reasons = [];

  const veryNew = ageHours !== null && ageHours < 2;
  const deadSignals = [];
  if (vol !== null && vol < 100) deadSignals.push(`24h volume is only $${fmtUsd(vol)} (< $100)`);
  if (tx !== null && tx < 5) deadSignals.push(`only ${tx} transactions in 24h (< 5)`);
  if (liq !== null && liq < 1_000) deadSignals.push(`liquidity is only $${fmtUsd(liq)} (< $1k)`);

  if (deadSignals.length > 0 && !veryNew) {
    return { status: "dead", reasons: deadSignals };
  }

  const fadingSignals = [];
  if (vol !== null && vol < 5_000) fadingSignals.push(`24h volume $${fmtUsd(vol)} is below $5k`);
  if (turnover !== null && turnover < 0.05)
    fadingSignals.push(`turnover is ${turnover.toFixed(3)}x liquidity (< 0.05x)`);
  if (tx !== null && tx < 50) fadingSignals.push(`only ${tx} transactions in 24h (< 50)`);
  if (veryNew && deadSignals.length > 0)
    fadingSignals.push("pool is under 2h old — too new to call dead, watch closely");

  if (fadingSignals.length > 0) return { status: "fading", reasons: fadingSignals };

  reasons.push(
    `24h volume $${fmtUsd(vol)} on $${fmtUsd(liq)} liquidity (${turnover?.toFixed(2)}x turnover)`,
  );
  if (tx !== null) reasons.push(`${tx} transactions in the last 24h`);
  return { status: "alive", reasons };
}

function fmtUsd(n) {
  if (n === null || n === undefined) return "—";
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toFixed(n < 10 ? 2 : 0);
}

/** Attach score/status/reasons/turnover to a normalised pool record. */
export function enrich(pool) {
  const { score, breakdown, turnover } = scorePool(pool);
  const { status, reasons } = classify(pool);
  return { ...pool, turnover, score, scoreBreakdown: breakdown, status, statusReasons: reasons };
}

const SORTERS = {
  score: (p) => p.score,
  volume: (p) => p.volume24hUsd,
  liquidity: (p) => p.liquidityUsd,
  age: (p) => p.ageHours,
  change: (p) => p.priceChange24h,
  turnover: (p) => p.turnover,
  txns: (p) => p.txns24h,
};

/**
 * Apply the UI filters locally. This always runs — even in live mode, where
 * the same ranges are also sent to megafilter — so what the user sees always
 * matches the filters they set, whatever the upstream returns.
 */
export function applyFilters(pools, query) {
  const {
    q = "",
    status = "all",
    minVolume,
    maxVolume,
    minLiquidity,
    maxLiquidity,
    minAgeHours,
    maxAgeHours,
    sort = "score",
    order = "desc",
    limit = 50,
  } = query;

  const needle = q.trim().toLowerCase();
  const inRange = (value, min, max) =>
    (min === undefined || (value !== null && value >= min)) &&
    (max === undefined || (value !== null && value <= max));

  const filtered = pools.filter(
    (p) =>
      (status === "all" || p.status === status) &&
      (!needle ||
        p.name.toLowerCase().includes(needle) ||
        (p.dex ?? "").toLowerCase().includes(needle) ||
        (p.poolAddress ?? "").toLowerCase().includes(needle) ||
        (p.baseTokenAddress ?? "").toLowerCase().includes(needle)) &&
      inRange(p.volume24hUsd, minVolume, maxVolume) &&
      inRange(p.liquidityUsd, minLiquidity, maxLiquidity) &&
      inRange(p.ageHours, minAgeHours, maxAgeHours),
  );

  const key = SORTERS[sort] ?? SORTERS.score;
  const dir = order === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    const av = key(a);
    const bv = key(b);
    if (av === null && bv === null) return 0;
    if (av === null) return 1; // nulls last, either direction
    if (bv === null) return -1;
    return (av - bv) * dir;
  });

  return filtered.slice(0, Math.min(Math.max(limit, 1), 100));
}

export function summarize(pools) {
  const byStatus = { alive: 0, fading: 0, dead: 0 };
  let totalVolume = 0;
  const liquidities = [];
  for (const p of pools) {
    byStatus[p.status] = (byStatus[p.status] ?? 0) + 1;
    if (p.volume24hUsd) totalVolume += p.volume24hUsd;
    if (p.liquidityUsd !== null) liquidities.push(p.liquidityUsd);
  }
  liquidities.sort((a, b) => a - b);
  const medianLiquidity = liquidities.length
    ? liquidities[Math.floor(liquidities.length / 2)]
    : null;
  return { total: pools.length, byStatus, totalVolume24hUsd: totalVolume, medianLiquidityUsd: medianLiquidity };
}

/**
 * Map UI filter ranges onto megafilter query parameters.
 *
 * NOTE: these parameter names were verified against the live Analyst API
 * on 12 December 2026 (HTTP 200, filtered Solana pools returned). The server
 * still retries once with minimal parameters if CoinGecko answers HTTP 400,
 * and local filtering (applyFilters) always runs on top.
 */
export function megafilterParams(query) {
  return {
    networks: "solana",
    h24_volume_usd_min: query.minVolume,
    h24_volume_usd_max: query.maxVolume,
    reserve_in_usd_min: query.minLiquidity,
    reserve_in_usd_max: query.maxLiquidity,
    pool_created_hour_min: query.minAgeHours,
    pool_created_hour_max: query.maxAgeHours,
    sort: "h24_volume_usd_desc",
    page: 1,
  };
}
