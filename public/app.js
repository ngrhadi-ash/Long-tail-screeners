// Long-tail screener frontend. Talks only to this app's own /api/pools
// endpoint — the CoinGecko API key never reaches the browser.

const $ = (id) => document.getElementById(id);

const state = {
  status: "all",
  sort: "score",
  order: "desc",
  pools: [],
  mode: null,
};

// Allow deep links / screenshots: ?status=dead&sort=volume&detail=first
const initial = new URLSearchParams(location.search);
if (["alive", "fading", "dead"].includes(initial.get("status"))) {
  state.status = initial.get("status");
}
if (initial.get("sort")) state.sort = initial.get("sort");
if (initial.get("order") === "asc") state.order = "asc";

const fmtUsd = (n) => {
  if (n === null || n === undefined) return "—";
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}k`;
  return `$${n.toFixed(n < 10 ? 2 : 0)}`;
};
const fmtPrice = (n) => {
  if (n === null || n === undefined) return "—";
  if (n >= 1) return `$${n.toFixed(3)}`;
  if (n >= 0.01) return `$${n.toFixed(4)}`;
  return `$${n.toPrecision(3)}`;
};
const fmtAge = (hours) => {
  if (hours === null || hours === undefined) return "—";
  if (hours < 1) return `${Math.round(hours * 60)}m`;
  if (hours < 48) return `${hours.toFixed(1)}h`;
  if (hours < 24 * 60) return `${(hours / 24).toFixed(1)}d`;
  return `${(hours / (24 * 30)).toFixed(1)}mo`;
};
const fmtInt = (n) => (n === null || n === undefined ? "—" : Math.round(n).toLocaleString("en-US"));
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[c]);

function currentParams() {
  const params = new URLSearchParams();
  const q = $("q").value.trim();
  if (q) params.set("q", q);
  if (state.status !== "all") params.set("status", state.status);
  for (const id of ["minVolume", "maxVolume", "minLiquidity", "maxLiquidity", "minAgeHours", "maxAgeHours"]) {
    if ($(id).value !== "") params.set(id, $(id).value);
  }
  params.set("sort", state.sort);
  params.set("order", state.order);
  return params;
}

async function load() {
  $("status-line").textContent = "Loading pools…";
  $("error-box").hidden = true;
  try {
    const res = await fetch(`/api/pools?${currentParams()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Request failed (HTTP ${res.status})`);

    state.pools = data.pools;
    state.mode = data.mode;
    renderMode(data);
    renderSummary(data.summary);
    renderRows(data.pools);
    $("status-line").textContent =
      `${data.count} pool${data.count === 1 ? "" : "s"} · ${data.source} · ` +
      `updated ${new Date(data.fetchedAt).toLocaleTimeString()}`;

    if (initial.get("detail") === "first" && data.pools.length > 0) {
      openDetail(data.pools[0]);
      initial.delete("detail"); // only auto-open once
    }
  } catch (err) {
    $("error-box").textContent = err.message;
    $("error-box").hidden = false;
    $("status-line").textContent = "Could not load pools.";
    renderRows([]);
  }
}

function renderMode(data) {
  const badge = $("mode-badge");
  badge.hidden = false;
  badge.textContent = data.mode === "live" ? "● Live · CoinGecko" : "● Demo data";
  badge.className = `mode-badge ${data.mode}`;
  $("demo-banner").hidden = data.mode !== "demo";
  $("attribution").innerHTML =
    data.mode === "live"
      ? 'Pool data by <a href="https://www.coingecko.com/en/api" rel="noopener">CoinGecko</a> ' +
        "(onchain API, Solana network)."
      : "Demo mode: invented sample pools, not real market data. " +
        'Live mode uses pool data by <a href="https://www.coingecko.com/en/api" rel="noopener">CoinGecko</a>.';
}

function renderSummary(summary) {
  $("stat-total").textContent = fmtInt(summary.total);
  $("stat-alive").textContent = fmtInt(summary.byStatus.alive);
  $("stat-fading").textContent = fmtInt(summary.byStatus.fading);
  $("stat-dead").textContent = fmtInt(summary.byStatus.dead);
  $("stat-volume").textContent = fmtUsd(summary.totalVolume24hUsd);
  $("stat-liquidity").textContent = fmtUsd(summary.medianLiquidityUsd);
}

function renderRows(pools) {
  const tbody = $("pool-rows");
  $("empty-state").hidden = pools.length > 0;
  tbody.innerHTML = pools
    .map((p, i) => {
      const change =
        p.priceChange24h === null
          ? "—"
          : `<span class="${p.priceChange24h >= 0 ? "pos" : "neg"}">` +
            `${p.priceChange24h >= 0 ? "+" : ""}${p.priceChange24h.toFixed(1)}%</span>`;
      return `<tr data-index="${i}" tabindex="0">
        <td><div class="score-cell">
          <span class="score-num">${p.score}</span>
          <span class="score-bar"><span class="score-fill ${p.status}" style="width:${p.score}%"></span></span>
        </div></td>
        <td><div class="pool-name">${esc(p.name)}</div>
            <div class="pool-sub">${esc(p.dex ?? "unknown DEX")} · Solana</div></td>
        <td class="num">${fmtPrice(p.priceUsd)}</td>
        <td class="num">${change}</td>
        <td class="num">${fmtUsd(p.volume24hUsd)}</td>
        <td class="num">${fmtUsd(p.liquidityUsd)}</td>
        <td class="num">${p.turnover === null ? "—" : `${p.turnover.toFixed(2)}x`}</td>
        <td class="num">${fmtInt(p.txns24h)}</td>
        <td class="num">${fmtAge(p.ageHours)}</td>
        <td><span class="badge ${p.status}">${p.status}</span></td>
      </tr>`;
    })
    .join("");

  for (const row of tbody.querySelectorAll("tr")) {
    const open = () => openDetail(state.pools[Number(row.dataset.index)]);
    row.addEventListener("click", open);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    });
  }
}

function openDetail(p) {
  const breakdown = [
    ["Liquidity", p.scoreBreakdown.liquidity],
    ["24h volume", p.scoreBreakdown.volume],
    ["Turnover", p.scoreBreakdown.turnover],
    ["Transactions", p.scoreBreakdown.transactions],
  ]
    .map(
      ([label, value]) => `<div class="breakdown-row">
        <span>${label}</span>
        <span class="score-bar"><span class="score-fill ${p.status}" style="width:${(value / 25) * 100}%"></span></span>
        <span>${value.toFixed(1)} / 25</span>
      </div>`,
    )
    .join("");

  const explorer =
    state.mode === "live" && p.poolAddress
      ? `<p><a href="https://solscan.io/account/${encodeURIComponent(p.poolAddress)}" rel="noopener" target="_blank">View pool on Solscan ↗</a></p>`
      : `<p class="muted">Demo pool — no on-chain explorer link.</p>`;

  $("detail-body").innerHTML = `
    <h2>${esc(p.name)}</h2>
    <p class="muted">${esc(p.dex ?? "unknown DEX")} · Solana ·
      <span class="badge ${p.status}">${p.status}</span></p>
    <dl class="detail-grid">
      <div><dt>Price</dt><dd>${fmtPrice(p.priceUsd)}</dd></div>
      <div><dt>24h change</dt><dd>${p.priceChange24h === null ? "—" : `${p.priceChange24h.toFixed(1)}%`}</dd></div>
      <div><dt>Volume 24h</dt><dd>${fmtUsd(p.volume24hUsd)}</dd></div>
      <div><dt>Liquidity</dt><dd>${fmtUsd(p.liquidityUsd)}</dd></div>
      <div><dt>Turnover</dt><dd>${p.turnover === null ? "—" : `${p.turnover.toFixed(3)}x`}</dd></div>
      <div><dt>Txns 24h</dt><dd>${fmtInt(p.txns24h)} (${fmtInt(p.buys24h)} buys / ${fmtInt(p.sells24h)} sells)</dd></div>
      <div><dt>Pool age</dt><dd>${fmtAge(p.ageHours)}</dd></div>
      <div><dt>FDV</dt><dd>${fmtUsd(p.fdvUsd)}</dd></div>
    </dl>
    <h3>Activity score: ${p.score} / 100</h3>
    <p class="muted">Our own calculation from the metrics above — not a CoinGecko field.</p>
    ${breakdown}
    <h3>Why “${p.status}”?</h3>
    <ul>${p.statusReasons.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>
    <h3>Addresses</h3>
    <p class="address">Pool: ${esc(p.poolAddress ?? "—")}<br />
    Base token: ${esc(p.baseTokenAddress ?? "—")}</p>
    ${explorer}`;

  $("detail").hidden = false;
  $("detail-backdrop").hidden = false;
}

function closeDetail() {
  $("detail").hidden = true;
  $("detail-backdrop").hidden = true;
}

// --- wiring -------------------------------------------------------------
let debounce;
const reloadSoon = () => {
  clearTimeout(debounce);
  debounce = setTimeout(load, 250);
};

for (const id of ["q", "minVolume", "maxVolume", "minLiquidity", "maxLiquidity", "minAgeHours", "maxAgeHours"]) {
  $(id).addEventListener("input", reloadSoon);
}

for (const button of $("status-group").querySelectorAll("button")) {
  button.classList.toggle("active", button.dataset.status === state.status);
  button.addEventListener("click", () => {
    state.status = button.dataset.status;
    for (const b of $("status-group").querySelectorAll("button")) {
      b.classList.toggle("active", b === button);
    }
    load();
  });
}

$("sort").value = state.sort;
$("sort").addEventListener("change", () => { state.sort = $("sort").value; load(); });
$("order").textContent = state.order === "desc" ? "↓ desc" : "↑ asc";
$("order").addEventListener("click", () => {
  state.order = state.order === "desc" ? "asc" : "desc";
  $("order").textContent = state.order === "desc" ? "↓ desc" : "↑ asc";
  load();
});

for (const th of document.querySelectorAll("th.sortable")) {
  th.addEventListener("click", () => {
    if (state.sort === th.dataset.sort) {
      state.order = state.order === "desc" ? "asc" : "desc";
    } else {
      state.sort = th.dataset.sort;
      state.order = "desc";
    }
    $("sort").value = state.sort;
    $("order").textContent = state.order === "desc" ? "↓ desc" : "↑ asc";
    load();
  });
}

$("reset").addEventListener("click", () => {
  for (const id of ["q", "minVolume", "maxVolume", "minLiquidity", "maxLiquidity", "minAgeHours", "maxAgeHours"]) {
    $(id).value = "";
  }
  state.status = "all";
  state.sort = "score";
  state.order = "desc";
  $("sort").value = "score";
  $("order").textContent = "↓ desc";
  for (const b of $("status-group").querySelectorAll("button")) {
    b.classList.toggle("active", b.dataset.status === "all");
  }
  load();
});

$("refresh").addEventListener("click", load);
$("detail-close").addEventListener("click", closeDetail);
$("detail-backdrop").addEventListener("click", closeDetail);
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeDetail(); });

load();
