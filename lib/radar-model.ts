// PRETOKEN PULSE — the launch-radar model.
//
// One sealed DefiLlama snapshot in, one ranked board out. The model answers a
// narrow question: if a protocol that has no token today launched one at the
// valuation its already-trading peers carry, what would that token be worth,
// and how much should a farmer trust the signal?
//
//   implied_value = TVL x category_multiple x momentum x breadth x maturity
//
// category_multiple is the median market-cap/TVL of token-bearing peers in the
// same DefiLlama category, shrunk toward the global median when the peer set
// is thin, so a two-peer category cannot shout. Every factor is printed on
// the dashboard next to the number it produced: no black box, no vibes.

export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  age_years: number | null;
  on_watchlist: boolean;
  implied_value_usd: number;
  category_multiple: number;
  peer_count: number;
  momentum_factor: number;
  breadth_factor: number;
  maturity_factor: number;
  conviction: number;
  conviction_parts: { size: number; momentum: number; breadth: number; maturity: number; heat: number };
  tier: string;
  signals: string[];
  farm_steps: string[];
  risk_note: string;
}

const WRAPPED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];
const VERSION_SUFFIX = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;

export function parseSnapshot(text: string): Snapshot {
  const raw = JSON.parse(text) as Snapshot;
  if (!Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) {
    throw new Error('snapshot is missing protocols[] or watchlist[]');
  }
  return raw;
}

/** A protocol whose token genuinely does not exist yet. */
export function isPreToken(p: SnapshotProtocol): boolean {
  if (p.gecko_id !== null || p.symbol !== null) return false; // token already trades
  if (p.category !== null && WRAPPED_CATEGORIES.has(p.category)) return false; // product of a live token
  if (WRAPPED_WORD.test(p.name)) return false;
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return false;
  if (VERSION_SUFFIX.test(p.name)) return false; // V2 of a tokenised V1
  return true;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));
const round3 = (x: number): number => Math.round(x * 1000) / 1000;

/** Median mcap/TVL per category from token-bearing peers, shrunk to the global median. */
export function categoryMultiples(snapshot: Snapshot): { global: number; byCategory: Map<string, { multiple: number; peers: number }> } {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.mcap_usd <= 0 || p.tvl_usd <= 0) continue;
    // Winsorise at 2x: a token worth more than twice its TVL is a governance
    // premium story, not a multiple a pre-token protocol should inherit whole.
    const ratio = Math.min(p.mcap_usd / p.tvl_usd, 2);
    allRatios.push(ratio);
    if (p.category !== null) {
      const list = ratiosByCategory.get(p.category) ?? [];
      list.push(ratio);
      ratiosByCategory.set(p.category, list);
    }
  }
  const global = median(allRatios);
  const byCategory = new Map<string, { multiple: number; peers: number }>();
  for (const [category, ratios] of ratiosByCategory) {
    const weight = ratios.length / (ratios.length + 8); // thin peer sets whisper
    const shrunk = weight * median(ratios) + (1 - weight) * global;
    byCategory.set(category, { multiple: clamp(shrunk, 0.03, 0.85), peers: ratios.length });
  }
  return { global, byCategory };
}

export function ageYears(listedAt: string | null, asOf: string): number | null {
  if (listedAt === null) return null;
  const ms = Date.parse(asOf) - Date.parse(listedAt);
  return ms < 0 ? 0 : ms / (365.25 * 24 * 3600 * 1000);
}

const momentumFactor = (change7d: number | null): number =>
  change7d === null ? 0.97 : clamp(1 + clamp(change7d, -25, 25) * 0.006, 0.85, 1.15);
const breadthFactor = (chainCount: number): number => clamp(1 + 0.04 * Math.log2(Math.max(1, chainCount)), 1, 1.16);
const maturityFactor = (age: number | null): number =>
  age === null ? 0.92 : clamp(0.82 + 0.09 * age, 0.82, 1.0);

/** 0-100 conviction: how much a farmer should trust that this launch matters. */
export function convictionScore(p: SnapshotProtocol, age: number | null, multiple: number, global: number) {
  const size = 40 * clamp((Math.log10(Math.max(p.tvl_usd, 1)) - 6.7) / (9.48 - 6.7), 0, 1);
  const momentum = p.change_7d === null ? 8 : 10 + clamp(p.change_7d, -20, 20) * 0.5;
  const breadth = 15 * clamp(Math.log2(Math.max(1, p.chains.length)) / 4, 0, 1);
  const maturity = age === null ? 7 : 15 * clamp(age / 3, 0, 1);
  const heat = 10 * clamp(multiple / (global * 2), 0, 1);
  const parts = {
    size: Math.round(size * 10) / 10,
    momentum: Math.round(momentum * 10) / 10,
    breadth: Math.round(breadth * 10) / 10,
    maturity: Math.round(maturity * 10) / 10,
    heat: Math.round(heat * 10) / 10,
  };
  return { total: Math.round(parts.size + parts.momentum + parts.breadth + parts.maturity + parts.heat), parts };
}

export function signalTags(p: SnapshotProtocol, age: number | null, onWatchlist: boolean): string[] {
  const tags: string[] = [];
  if (onWatchlist) tags.push('watchlist ≥$50M');
  else tags.push('early, below the floor');
  if (p.change_7d !== null && p.change_7d >= 10) tags.push('surging +10% / 7d');
  if (p.change_7d !== null && p.change_7d <= -10) tags.push('cooling −10% / 7d');
  if (p.chains.length >= 5) tags.push(`${p.chains.length} chains`);
  if (age !== null && age >= 3) tags.push('3y+ veteran');
  if (age !== null && age < 0.5) tags.push('fresh listing');
  if (p.tvl_usd >= 500_000_000) tags.push('half-billion TVL');
  return tags;
}

const money = (usd: number): string =>
  usd >= 1e9 ? `$${(usd / 1e9).toFixed(2)}B` : usd >= 1e6 ? `$${(usd / 1e6).toFixed(1)}M` : `$${Math.round(usd / 1e3)}K`;

/** Category playbooks: the concrete on-chain action that earns a future allocation. */
const FARM_PLAYBOOKS: Record<string, [string, string]> = {
  'Risk Curators': ['deposit into a curated vault and let the curator allocate it', 'split across two vaults with different risk tiers so both curator scorecards see you'],
  'Onchain Capital Allocator': ['allocate stablecoins to a strategy vault and keep them there through a full rebalance cycle', 'try a second strategy with a different risk profile instead of doubling the first'],
  'Dexs': ['provide liquidity in a core pair and route your normal swaps through the venue', 'keep a limit order resting on the book; makers are remembered at snapshot time'],
  'Lending': ['supply a blue-chip asset and borrow a small amount against it so both sides of the market know your wallet', 'keep utilisation healthy: repay before liquidation territory, every time'],
  'RWA': ['mint or hold the tokenised asset through a full yield distribution', 'complete any identity or eligibility step early; gated launches reward the already-verified'],
  'Yield': ['deposit into the flagship vault and auto-compound rather than harvesting weekly', 'add a second, smaller position in a newer vault where early depositors are scarce'],
  'Yield Aggregator': ['let the aggregator route a stablecoin position for at least a month of compounding', 'migrate one legacy position through its own migration tool instead of withdrawing'],
  'Derivatives': ['trade small, real size on the main market and keep margin posted between sessions', 'provide liquidity to the counterparty pool if one exists; both sides usually count'],
  'Basis Trading': ['hold the delta-neutral position through a funding-rate flip instead of chasing the headline APY', 'size for the quiet weeks: consistency beats one large weekend'],
  'CDP': ['mint the stablecoin against collateral and keep the ratio comfortably above liquidation', 'use the minted stablecoin inside the ecosystem instead of selling it immediately'],
  'Restaking': ['restake through the protocol and delegate to an operator with a clean record', 'avoid restaking the same capital through three wrappers; points rarely stack that way'],
  'Collateral Markets': ['post collateral and take a modest loan so the market sees two-sided usage', 'roll the position once at maturity instead of letting it lapse'],
  'Prediction Market': ['trade several markets with small, honest size rather than one heroic bet', 'provide liquidity in a long-dated market where depth is thin'],
  'Payments': ['route a real payment through the rails and keep a working balance topped up', 'use it on a second chain if supported; cross-chain users are the sticky cohort'],
  'Chain': ['bridge in, use two native apps, and keep a balance on the chain between visits', 'run the testnet or devnet tasks if a mainnet token is still missing'],
  'Insurance': ['buy a small cover policy or stake into the underwriting pool for a full term', 'file nothing frivolous: claims history is part of the record'],
  'Launchpad': ['participate in a sale at the minimum tier and hold the allocation past listing', 'complete the identity checks before the next sale window opens'],
  'Privacy': ['use the shielded pool with ordinary amounts over several weeks', 'keep the same wallet: a long, boring history is the credential'],
};
const GENERIC_PLAYBOOK: [string, string] = [
  'use the core product with real, modest size and keep the position open for weeks, not hours',
  'repeat the core action on a second chain or a second product surface if one exists',
];

export function farmSteps(p: SnapshotProtocol, row: { implied: number; conviction: number }): string[] {
  const [core, second] = FARM_PLAYBOOKS[p.category ?? ''] ?? GENERIC_PLAYBOOK;
  const homeChain = p.chains[0] ?? 'its home chain';
  const chainNote = p.chains.length > 1
    ? `It runs on ${p.chains.length} chains (${p.chains.slice(0, 4).join(', ')}${p.chains.length > 4 ? ', …' : ''}); start on ${homeChain} where your gas is cheapest and bridge only if a campaign asks.`
    : `It lives on ${homeChain} only, so budget gas there and avoid scattering dust across wallets.`;
  return [
    `Size the farm first: ${p.name} holds ${money(p.tvl_usd)} of TVL and this radar prices a launch near ${money(row.implied)} (conviction ${row.conviction}/100), so commit only capital you can leave untouched for a full quarter.`,
    `Do the core action: ${core}. One honest position held for weeks outranks ten wallets touched once.`,
    `Add the second surface: ${second}. Depth of usage is what snapshot criteria usually reward.`,
    chainNote,
    `Claim every points, quest or role credential ${p.name} offers and link the same wallet everywhere; unclaimed points are the most common way farmers lose an allocation.`,
    `Review monthly: if TVL falls 30% from ${money(p.tvl_usd)} or the team announces a token with no user allocation, unwind calmly instead of farming a corpse.`,
  ];
}

export function riskNote(p: SnapshotProtocol, age: number | null): string {
  if (p.change_7d !== null && p.change_7d <= -10) return 'TVL is leaving fast (−10% or worse this week); a launch into outflows rarely prices well.';
  if (age !== null && age < 0.5) return 'Listed less than six months ago: the track record is thin and a token is unlikely to be first on the roadmap.';
  if (p.chains.length === 1) return 'Single-chain protocol: one exploit or one chain outage ends the story, so size accordingly.';
  if (p.tvl_usd < 20_000_000) return 'Small TVL means a small implied launch and thin liquidity if a token does arrive.';
  return 'No snapshot red flag; the main risk is the ordinary one — a token may never launch at all.';
}

export interface Radar {
  rows: RadarRow[];
  stats: {
    scanned: number; pre_token: number; watchlist: number; categories: number; chains: number;
    token_peers: number; global_multiple: number; total_implied_usd: number; total_tvl_usd: number;
  };
  category_board: { category: string; protocols: number; tvl_usd: number; implied_usd: number; multiple: number; peers: number }[];
}

export function buildRadar(snapshot: Snapshot): Radar {
  const watchlist = new Set(snapshot.watchlist);
  const { global, byCategory } = categoryMultiples(snapshot);
  const preToken = snapshot.protocols.filter(isPreToken);

  const scored = preToken.map((p) => {
    const category = p.category ?? 'Uncategorised';
    const peer = byCategory.get(category);
    const multiple = peer?.multiple ?? global;
    const age = ageYears(p.listed_at, snapshot.as_of);
    const momentum = momentumFactor(p.change_7d);
    const breadth = breadthFactor(p.chains.length);
    const maturity = maturityFactor(age);
    const implied = Math.max(1, Math.round(p.tvl_usd * multiple * momentum * breadth * maturity));
    const conviction = convictionScore(p, age, multiple, global);
    return { p, category, multiple, peers: peer?.peers ?? 0, age, momentum, breadth, maturity, implied, conviction };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));

  const rows: RadarRow[] = scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    listed_at: s.p.listed_at,
    age_years: s.age === null ? null : Math.round(s.age * 10) / 10,
    on_watchlist: watchlist.has(s.p.slug),
    implied_value_usd: s.implied,
    category_multiple: round3(s.multiple),
    peer_count: s.peers,
    momentum_factor: round3(s.momentum),
    breadth_factor: round3(s.breadth),
    maturity_factor: round3(s.maturity),
    conviction: s.conviction.total,
    conviction_parts: s.conviction.parts,
    tier: s.conviction.total >= 70 ? 'S' : s.conviction.total >= 55 ? 'A' : s.conviction.total >= 40 ? 'B' : 'C',
    signals: signalTags(s.p, s.age, watchlist.has(s.p.slug)),
    farm_steps: farmSteps(s.p, { implied: s.implied, conviction: s.conviction.total }),
    risk_note: riskNote(s.p, s.age),
  }));

  const categoryBoard = new Map<string, Radar['category_board'][number]>();
  for (const row of rows) {
    const entry = categoryBoard.get(row.category) ?? {
      category: row.category, protocols: 0, tvl_usd: 0, implied_usd: 0,
      multiple: row.category_multiple, peers: row.peer_count,
    };
    entry.protocols += 1;
    entry.tvl_usd += row.tvl_usd;
    entry.implied_usd += row.implied_value_usd;
    categoryBoard.set(row.category, entry);
  }

  return {
    rows,
    stats: {
      scanned: snapshot.protocols.length,
      pre_token: rows.length,
      watchlist: snapshot.watchlist.length,
      categories: categoryBoard.size,
      chains: new Set(rows.flatMap((r) => r.chains)).size,
      token_peers: snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0).length,
      global_multiple: round3(global),
      total_implied_usd: rows.reduce((sum, r) => sum + r.implied_value_usd, 0),
      total_tvl_usd: rows.reduce((sum, r) => sum + r.tvl_usd, 0),
    },
    category_board: [...categoryBoard.values()].sort((a, b) => b.implied_usd - a.implied_usd),
  };
}

/** The gate's shape, checked before anything is written. */
export function boardIssue(rows: RadarRow[], snapshot: Snapshot): string | null {
  if (rows.length < 100 || rows.length > 4000) return `board holds ${rows.length} rows, outside 100..4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let previous = Number.POSITIVE_INFINITY;
  for (const [i, row] of rows.entries()) {
    if (row.rank !== i + 1) return `rank ${row.rank} at position ${i + 1}`;
    if (!slugs.has(row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `bad implied value at rank ${row.rank}`;
    if (row.implied_value_usd > previous) return `implied value rises at rank ${row.rank}`;
    previous = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `farm steps at rank ${row.rank}`;
    for (const step of row.farm_steps) {
      if (step.trim().length < 20 || step.trim().length > 600) return `farm step length at rank ${row.rank}`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist protocol ${slug} is missing from the board`;
  }
  return null;
}
