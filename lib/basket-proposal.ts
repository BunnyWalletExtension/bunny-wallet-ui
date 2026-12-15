export const HOUR = 3600;
export const LOOKBACK_HOURS = 72;
export const PROPOSAL_HORIZON = 48;
export const MIN_OVERLAP = 24;

export type BasketSide = "YES" | "NO";
export type BasketMarket = {
  ticker: string;
  title: string;
  event: string;
  closeAt: string;
  sides: BasketSide[];
};
export type MarketHistory = BasketMarket & { prices: (number | null)[] };
export type ProposalMarket = BasketMarket & { volatility: number };
export type PairFeatures = {
  a: number;
  b: number;
  correlation: number;
  overlap: number;
  volatilityA: number;
  volatilityB: number;
  priceA: number;
  priceB: number;
  sameEvent: boolean;
};
export type PairSignal = Pick<PairFeatures, "a" | "b" | "correlation" | "overlap">;
export type BasketLeg = { index: number; side: BasketSide };
type Draft = { legs: BasketLeg[]; variance: number; score: number; covariance: number[][] };
type SearchOptions = {
  maxWeightBps?: number;
  pairFirst?: boolean;
  diverseSeeds?: boolean;
  score?: (legs: BasketLeg[], weights: number[], variance: number) => number;
};

const STEP = 100;
const MIN_WEIGHT = 1000;
const MAX_WEIGHT = 5000;
const BEAM_WIDTH = 35;

function moments(values: number[]) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return { mean, deviation: Math.sqrt(variance) };
}

export function releaseId(event: string) {
  return event.replace(/^(KXNFL|KXNCAAF)SPREAD-/, "$1GAME-")
    .replace(/^KXCPIYOY-/, "KXCPI-").replace(/^KXFEDDECISION-/, "KXFED-");
}

export function priceMoves(prices: (number | null)[]) {
  return prices.slice(1).map((price, i) => price == null || prices[i] == null ? null : price - prices[i]!);
}

export function sharedMoments(left: (number | null)[], right: (number | null)[]) {
  const x: number[] = [], y: number[] = [];
  for (let i = 0; i < left.length; i++) {
    if (left[i] != null && right[i] != null) {
      x.push(left[i]!);
      y.push(right[i]!);
    }
  }
  if (x.length < MIN_OVERLAP) return undefined;
  const a = moments(x), b = moments(y);
  if (Math.min(a.deviation, b.deviation) < 1e-12) return undefined;
  const covariance = x.reduce((total, v, i) => total + (v - a.mean) * (y[i] - b.mean), 0) / x.length;
  return { overlap: x.length, correlation: Math.max(-1, Math.min(1, covariance / (a.deviation * b.deviation))),
    volatilityA: a.deviation, volatilityB: b.deviation };
}

export function historicalSignals(history: MarketHistory[]) {
  const usable = history.flatMap(({ prices, ...market }) => {
    const valid = prices.map(p => p !== null && Number.isFinite(p) && p >= 0 && p <= 1 ? p : null);
    const price = valid.at(-1);
    if (price == null) return [];
    const moves = priceMoves(valid);
    const observations = moves.filter((v): v is number => v !== null);
    if (observations.length < MIN_OVERLAP) return [];
    const volatility = moments(observations).deviation;
    return volatility >= 1e-12 ? [{ market: { ...market, volatility }, moves, price }] : [];
  });
  function pairFor(a: number, b: number) {
    const stats = sharedMoments(usable[a].moves, usable[b].moves);
    if (stats) return { a, b, ...stats, priceA: usable[a].price, priceB: usable[b].price,
      sameEvent: usable[a].market.event === usable[b].market.event };
  }
  return { markets: usable.map(row => row.market), pairFor };
}

export function marketSignals(history: MarketHistory[]) {
  const { markets, pairFor } = historicalSignals(history);
  const pairs: PairFeatures[] = [];
  for (let a = 0; a < markets.length; a++) {
    for (let b = a + 1; b < markets.length; b++) {
      const pair = pairFor(a, b);
      if (pair) pairs.push(pair);
    }
  }
  return { markets, pairs };
}

type PairSource = PairSignal[] | ((a: number, b: number) => PairSignal | undefined);

export function shrinkCorrelations(pairs: PairFeatures[]): PairSignal[] {
  return pairs.map(({ a, b, correlation, overlap }) => ({ a, b, overlap, correlation: correlation * overlap / (overlap + 20) }));
}

function portfolioVariance(covariance: number[][], weights: number[]) {
  return covariance.reduce((total, row, i) =>
    total + row.reduce((sum, value, j) => sum + value * weights[i] * weights[j], 0), 0) / 100_000_000;
}

function isPositiveSemidefinite(matrix: number[][]) {
  const lower = matrix.map((row) => row.map(() => 0));
  for (let i = 0; i < matrix.length; i++) {
    for (let j = 0; j <= i; j++) {
      const value = matrix[i][j] - lower[i].slice(0, j).reduce((sum, prior, k) => sum + prior * lower[j][k], 0);
      if (i === j) {
        if (value < -1e-12) return false;
        lower[i][j] = Math.sqrt(Math.max(value, 1e-15));
      } else {
        lower[i][j] = value / lower[j][j];
      }
    }
  }
  return true;
}

const sign = (side: BasketSide) => side === "YES" ? 1 : -1;
const evenly = (size: number) => Array.from({ length: size }, (_, i) =>
  Math.floor(10_000 / size) + Number(i < 10_000 % size));

function improveWeights(legs: BasketLeg[], covariance: number[][], maxWeight: number, scoreFor: NonNullable<SearchOptions["score"]>) {
  let weights = evenly(legs.length);
  let best = scoreFor(legs, weights, portfolioVariance(covariance, weights));
  // Each accepted transfer strictly reduces the objective while preserving the bounds and total.
  while (true) {
    let improved = weights;
    for (let i = 0; i < weights.length; i++) {
      if (weights[i] - STEP < MIN_WEIGHT) continue;
      for (let j = 0; j < weights.length; j++) {
        if (i === j || weights[j] + STEP > maxWeight) continue;
        const candidate = [...weights];
        candidate[i] -= STEP;
        candidate[j] += STEP;
        const score = scoreFor(legs, candidate, portfolioVariance(covariance, candidate));
        if (score < best - 1e-14) { best = score; improved = candidate; }
      }
    }
    if (improved === weights) return { weights, score: best, variance: portfolioVariance(covariance, weights) };
    weights = improved;
  }
}

export function createBasketSearch(markets: ProposalMarket[], pairs: PairSource, options: SearchOptions = {}) {
  const maxWeight = options.maxWeightBps ?? MAX_WEIGHT;
  const scoreFor = options.score ?? ((_legs, _weights, variance) => variance);
  const pairKey = (a: number, b: number) => Math.min(a, b) * markets.length + Math.max(a, b);
  const signals = new Map<number, PairSignal | undefined>();
  if (Array.isArray(pairs)) for (const pair of pairs) signals.set(pairKey(pair.a, pair.b), pair);
  function pairFor(a: number, b: number) {
    const key = pairKey(a, b);
    if (!signals.has(key) && typeof pairs === "function") signals.set(key, pairs(Math.min(a, b), Math.max(a, b)));
    return signals.get(key);
  }
  const key = (legs: BasketLeg[]) => legs.map(({ index, side }) => `${index}${side}`).join(",");
  const order = (a: Draft, b: Draft) => a.score - b.score || key(a.legs).localeCompare(key(b.legs));
  function covarianceFor(legs: BasketLeg[]) {
    const covariance = legs.map((a) => legs.map((b) => {
      const volatility = markets[a.index].volatility * markets[b.index].volatility;
      return a.index === b.index ? volatility :
        volatility * pairFor(a.index, b.index)!.correlation * sign(a.side) * sign(b.side);
    }));
    return isPositiveSemidefinite(covariance) ? covariance : null;
  }
  function supports(legs: BasketLeg[], index: number) {
    return legs.every((leg) => markets[leg.index].event !== markets[index].event &&
      (pairFor(leg.index, index)?.overlap ?? 0) >= MIN_OVERLAP);
  }
  function draftFor(legs: BasketLeg[], weights: number[], covariance: number[][]) {
    const variance = portfolioVariance(covariance, weights);
    return { legs, weights, covariance, variance, score: scoreFor(legs, weights, variance) };
  }
  function finalists(size: number) {
    if (!Number.isInteger(size) || size < 3 || size > 5 || markets.length < size || maxWeight * size < 10_000) return [];
    let beam: Draft[] = [{ legs: [], covariance: [], variance: 0, score: 0 }];
    for (let count = 1; count <= size; count++) {
      let drafts = new Map<string, Draft>();
      const compare = options.pairFirst && count === 2
        ? (a: Draft, b: Draft) => a.variance - b.variance || order(a, b) : order;
      const keepAllSeeds = count === 1 && (options.pairFirst || options.diverseSeeds);
      let threshold: Draft | undefined;
      // Stream expansions. A discarded partial basket can never enter the top beam later.
      function retain(identifier: string, candidate: Draft) {
        if (threshold && compare(candidate, threshold) > 0) return;
        drafts.set(identifier, candidate);
        if (!keepAllSeeds && drafts.size >= BEAM_WIDTH * 4) {
          const top = [...drafts.values()].sort(compare).slice(0, BEAM_WIDTH);
          drafts = new Map(top.map(item => [key(item.legs), item]));
          threshold = top.at(-1);
        }
      }
      for (const draft of beam) {
        for (const [index, market] of markets.entries()) {
          if (!supports(draft.legs, index)) continue;
          for (const side of market.sides) {
            const legs = [...draft.legs, { index, side }].sort((a, b) => a.index - b.index);
            const identifier = key(legs);
            if (drafts.has(identifier)) continue;
            const covariance = covarianceFor(legs);
            if (covariance) retain(identifier, draftFor(legs, evenly(count), covariance));
          }
        }
      }
      const ranked = [...drafts.values()];
      if (count === 1 && options.diverseSeeds) {
        // Seed several releases and risk levels. Later expansions can still add any market.
        const sorted = ranked.sort(order);
        const groups = new Map<string, Draft[]>();
        for (const seed of sorted) {
          const { index } = seed.legs[0];
          const group = markets[index].event;
          if (!groups.has(group)) groups.set(group, []);
          groups.get(group)!.push(seed);
        }
        const byRisk = [...groups.values()].sort((a,b) =>
          markets[a[0].legs[0].index].volatility - markets[b[0].legs[0].index].volatility);
        const count = Math.min(byRisk.length, 8);
        beam = Array.from({ length: count }, (_, i) => {
          const index = Math.round(i * (byRisk.length - 1) / Math.max(1, count - 1));
          return byRisk[index][0];
        });
      } else if (options.pairFirst && count === 1) beam = ranked;
      else {
        beam = ranked.sort(compare).slice(0, BEAM_WIDTH);
      }
      if (!beam.length) return [];
    }
    return beam.map((draft) => ({
      ...draft, ...improveWeights(draft.legs, draft.covariance, maxWeight, scoreFor),
    })).sort(order);
  }
  function fixed(legs: BasketLeg[], weights: number[]) {
    if (legs.length !== weights.length || legs.length < 3 || legs.length > 5 ||
        weights.some((weight) => !Number.isInteger(weight) || weight < MIN_WEIGHT || weight > maxWeight) ||
        weights.reduce((total, weight) => total + weight, 0) !== 10_000 ||
        legs.some(({ index, side }, i) => !markets[index]?.sides.includes(side) || !supports(legs.slice(0, i), index))) return null;
    const covariance = covarianceFor(legs);
    return covariance ? draftFor(legs, weights, covariance) : null;
  }
  return { best: (size: number) => finalists(size)[0] ?? null, finalists, fixed, pairFor };
}

export function proposeBasket(markets: ProposalMarket[], pairs: PairSource, size: number, options: SearchOptions = {}) {
  const { best, pairFor } = createBasketSearch(markets, pairs, options);
  const selected = best(size);
  if (!selected) return null;
  const review = selected.legs.flatMap((a, i) => selected.legs.slice(i + 1).map((b) => {
    const pair = pairFor(a.index, b.index)!;
    return {
      left: markets[a.index].ticker, right: markets[b.index].ticker,
      correlation: pair.correlation * sign(a.side) * sign(b.side), overlap: pair.overlap,
    };
  }));
  return {
    legs: selected.legs.map(({ index, side }, i) => ({
      ticker: markets[index].ticker, title: markets[index].title, event: markets[index].event,
      closeAt: markets[index].closeAt, side, weightBps: selected.weights[i],
    })),
    hourlyVolatility: Math.sqrt(Math.max(0, selected.variance)),
    pairs: review,
  };
}

export type BasketDraft = NonNullable<ReturnType<typeof proposeBasket>>;
