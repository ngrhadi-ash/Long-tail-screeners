// DEMO DATA — invented sample pools, NOT real market data.
//
// Used only when COINGECKO_API_KEY is not set, so the app can be run,
// demoed and screenshotted before the Analyst key arrives. The UI shows a
// prominent "Demo mode" banner whenever this data is served, and every
// address below is a fake "Demo…" string that does not exist on Solana.

import { enrich } from "./screener.mjs";

// name, dex, priceUsd, change24h %, volume24h $, liquidity $, txns24h, ageHours, fdv $
const SAMPLES = [
  ["ALPHA / SOL", "raydium", 0.8421, 12.4, 486_200, 612_000, 4_812, 2_160, 8_420_000],
  ["BRAVO / SOL", "orca", 1.204, -3.1, 298_750, 845_000, 2_940, 5_040, 12_040_000],
  ["CHARLIE / USDC", "meteora", 0.0532, 28.9, 612_400, 388_000, 7_205, 312, 5_320_000],
  ["DELTA / SOL", "raydium", 0.00187, -8.6, 154_300, 210_500, 1_866, 1_440, 1_870_000],
  ["ECHO / SOL", "orca", 3.412, 1.8, 96_800, 1_240_000, 842, 8_760, 34_120_000],
  ["FOXTROT / SOL", "raydium", 0.229, 44.2, 388_100, 96_400, 5_530, 96, 2_290_000],
  ["GOLF / USDC", "meteora", 0.774, -1.2, 58_420, 402_000, 611, 3_360, 7_740_000],
  ["HOTEL / SOL", "raydium", 0.00931, 6.7, 41_260, 88_900, 927, 720, 931_000],
  ["INDIA / SOL", "orca", 0.512, -12.8, 23_840, 154_000, 402, 1_920, 5_120_000],
  ["JULIET / SOL", "raydium", 0.000642, 91.5, 210_900, 41_200, 6_318, 26, 642_000],
  ["KILO / USDC", "meteora", 1.008, 0.4, 18_650, 520_000, 288, 6_720, 10_080_000],
  ["LIMA / SOL", "orca", 0.118, -4.9, 9_840, 67_300, 214, 2_880, 1_180_000],
  ["MIKE / SOL", "raydium", 0.0345, 2.3, 6_120, 29_800, 156, 4_320, 345_000],
  ["NOVEMBER / SOL", "raydium", 0.00218, -18.4, 3_470, 18_600, 98, 5_760, 218_000],
  ["OSCAR / USDC", "orca", 0.461, -0.8, 2_180, 96_000, 41, 9_600, 4_610_000],
  ["PAPA / SOL", "meteora", 0.00754, -6.1, 1_240, 12_400, 37, 3_840, 75_400],
  ["QUEBEC / SOL", "raydium", 0.000391, -22.7, 486, 8_150, 19, 7_200, 39_100],
  ["ROMEO / SOL", "orca", 0.092, 0.9, 312, 44_700, 12, 12_480, 920_000],
  ["SIERRA / USDC", "meteora", 0.0158, -2.4, 148, 6_920, 8, 8_640, 158_000],
  ["TANGO / SOL", "raydium", 0.000087, -31.2, 64, 3_480, 4, 10_080, 8_700],
  ["UNIFORM / SOL", "orca", 0.00412, -0.3, 38, 1_260, 2, 14_400, 41_200],
  ["VICTOR / SOL", "raydium", 0.000512, -9.8, 12, 842, 1, 16_800, 5_120],
  ["WHISKEY / USDC", "meteora", 0.221, 0.0, 0, 5_640, 0, 19_200, 2_210_000],
  ["XRAY / SOL", "raydium", 0.00104, 15.6, 74_900, 52_600, 1_104, 9, 1_040_000],
];

const fakeAddress = (label, i) =>
  `Demo${label}${String(i + 1).padStart(2, "0")}1111111111111111111111111111111111`.slice(0, 44);

export function demoPools() {
  const now = Date.now();
  return SAMPLES.map(([name, dex, priceUsd, change, volume, liquidity, txns, ageHours, fdv], i) =>
    enrich({
      id: `demo-${i + 1}`,
      name,
      dex,
      poolAddress: fakeAddress("Pool", i),
      baseTokenAddress: fakeAddress("Token", i),
      quoteTokenAddress: fakeAddress("Quote", i),
      priceUsd,
      priceChange24h: change,
      volume24hUsd: volume,
      liquidityUsd: liquidity,
      fdvUsd: fdv,
      marketCapUsd: null,
      txns24h: txns,
      buys24h: Math.round(txns * 0.54),
      sells24h: txns - Math.round(txns * 0.54),
      poolCreatedAt: new Date(now - ageHours * 3_600_000).toISOString(),
      ageHours,
    }),
  );
}
