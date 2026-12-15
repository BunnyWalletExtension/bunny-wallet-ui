import bundle from "./kalshi-split.json" with { type: "json" };
import { MIN_OVERLAP, priceMoves, sharedMoments } from "./basket-proposal.ts";

type Tree = number | [number, number, Tree, Tree];
type Channel = "price" | "volume" | "pair";
const trees = Object.fromEntries(Object.entries(bundle).map(([key, model]) => [key, model.trees])) as Record<Channel, Tree[]>;
export const signalVersion = ["48h-v1", bundle.price.sha256, bundle.volume.sha256, bundle.pair.sha256].join("/");
type Values = (number | null)[];
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
const observed = (xs: Values) => xs.filter((x): x is number => x !== null);

function predict(channel: Channel, features: number[]) {
  // All three estimators are invoked only for complete, finite feature vectors.
  let prediction = 0;
  for (let node of trees[channel]) {
    while (typeof node !== "number") node = features[node[0]] <= node[1] ? node[2] : node[3];
    prediction += node;
  }
  return prediction;
}

export function scoreMarket(prices: Values, volume: Values) {
  if (prices.length !== 49 || volume.length !== 48) throw new Error("Expected a 48-hour signal window");
  const moves = priceMoves(prices);
  const values = observed(moves);
  const last = prices.at(-1);
  if (values.length < MIN_OVERLAP || last == null) return { moves, signal: { price: null } };
  const weights = moves.map((v, i) => v == null ? 0 : 2 ** (-(47 - i) / 12));
  const total = sum(weights);
  const center = sum(moves.map((v, i) => (v ?? 0) * weights[i])) / total;
  const ewma = Math.sqrt(sum(moves.map((v, i) => weights[i] * ((v ?? 0) - center) ** 2)) / total);
  if (ewma < 1e-12) return { moves, signal: { price: null } };
  const mean = sum(values) / values.length;
  const std = Math.sqrt(sum(values.map(x => (x - mean) ** 2)) / values.length);
  const price = Math.max(0, predict("price", [ewma, std, last, values.length]));
  const prior = observed(volume.slice(0, -6)), recent = observed(volume.slice(-6));
  const coverage = (prior.length + recent.length) / 48;
  let activity: number | null = null;
  if (prior.length >= 21 && recent.length >= 3 && sum(prior) > 0) {
    activity = Math.max(0, predict("volume", [sum(recent) / recent.length / (sum(prior) / prior.length),
      coverage, recent.filter(v => v > 0).length / recent.length, prior.filter(v => v > 0).length / prior.length]));
  }
  const weight = activity === null ? 0 : 0.35 * coverage;
  return { moves, signal: { price: ewma, priceForecast: price, volume: activity, volumeWeight: weight,
    moves: values.length, volatility: Math.sqrt((1 - weight) * price ** 2 + weight * (activity ?? 0) ** 2) } };
}

export function scorePair(a: number, b: number, left: Values, right: Values, sameEvent: boolean) {
  const pair = sharedMoments(left, right);
  if (!pair) return undefined;
  const { overlap, volatilityA, volatilityB } = pair;
  const prediction = predict("pair", [pair.correlation, overlap, Math.min(volatilityA, volatilityB),
    Math.max(volatilityA, volatilityB), Number(sameEvent)]);
  return { a, b, overlap, correlation: Math.max(-1, Math.min(1, prediction)) };
}
