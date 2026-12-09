import type { Leg } from "./strategies.ts";

export type ReviewLeg = Pick<Leg, "question" | "group" | "drivers" | "weight">;

const stop = new Set("will would could should the a an at go be of for in its by above below to on any".split(" "));

function tokens(question: string) {
  return new Set((question.toLowerCase().match(/[a-z]{2,}/g) ?? []).filter((word) => !stop.has(word)));
}

export function assessDependence(legs: ReviewLeg[]) {
  const pairs = legs.flatMap((left, i) => legs.slice(i + 1).map((right, offset) => {
    const a = tokens(left.question);
    const b = tokens(right.question);
    const overlap = [...a].filter((word) => b.has(word));
    const similarity = overlap.length / Math.max(1, new Set([...a, ...b]).size);
    const group = left.group.toLowerCase() === right.group.toLowerCase();
    const drivers = (left.drivers ?? []).filter((driver) => right.drivers?.includes(driver));
    const score = Math.round(100 * (1 - (1 - similarity) * (group ? 0.25 : 1) * (drivers.length ? 0.55 : 1)));
    const reasons = [
      ...(group ? [`Same event group: ${left.group}`] : []),
      ...drivers.map((driver) => `Shared driver: ${driver}`),
      ...(overlap.length ? [`Overlapping terms: ${overlap.join(", ")}`] : []),
    ];
    return {
      left: i,
      right: i + 1 + offset,
      score,
      reasons,
      severity: score >= 70 ? "High" : score >= 40 ? "Review" : "Low signal",
    };
  }));

  const pressure = legs.map(() => 0);
  for (const { left, right, score } of pairs) {
    if (score < 40) continue;
    pressure[left] += legs[right].weight * score / 10_000;
    pressure[right] += legs[left].weight * score / 10_000;
  }
  const adjusted = legs.map(({ weight }, index) => weight / (1 + pressure[index]));
  const total = adjusted.reduce((sum, weight) => sum + weight, 0);
  const weights = total > 0 ? adjusted.map((value) => Math.floor(value / total * 100)) : [];
  const remaining = 100 - weights.reduce((sum, value) => sum + value, 0);
  const byRemainder = weights.map((weight, index) => ({ index, remainder: adjusted[index] / total * 100 - weight }))
    .sort((a, b) => b.remainder - a.remainder);
  for (const { index } of byRemainder.slice(0, remaining)) weights[index] += 1;
  return { pairs, weights };
}
