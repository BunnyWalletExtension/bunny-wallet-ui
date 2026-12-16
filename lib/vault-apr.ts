export const DAY_MS = 86_400_000;
export type AprPoint = { day: number; apr: number };

// Anchor Pool layout after discriminator, mint, oracle, three u64 totals and bump.
export function poolApr(data: Buffer, now: number): AprPoint[] {
  const start = Number(data.readBigInt64LE(97));
  const last = Number(data.readBigInt64LE(105));
  const today = Math.floor(now / DAY_MS);
  const history = [];
  for (let day = Math.max(start, today - 89); day <= today; day++) {
    const daily = day > last ? 0 : Number(data.readBigUInt64LE(113 + day % 90 * 8)) / 1e12;
    history.push({ day: day * DAY_MS, apr: daily * 365 });
  }
  return history;
}
