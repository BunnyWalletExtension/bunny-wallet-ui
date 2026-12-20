import { binary } from "./polymarket";
import { Invalid } from "./social-local";
async function get(path: string) {
  const response = await fetch("https://gamma-api.polymarket.com/" + path, {
    cache: "no-store",
    signal: AbortSignal.timeout(6500),
  }).catch(() => null);
  if (!response?.ok) throw new Invalid("Polymarket is unavailable. Try again.");
  return response.json();
}
function snapshot(m: Record<string, unknown>) {
  const info = binary(m, Date.now());
  if (
    !info ||
    typeof m.bestAsk !== "number" ||
    typeof m.bestBid !== "number" ||
    m.bestBid <= 0 ||
    m.bestAsk >= 1 ||
    m.bestBid > m.bestAsk
  )
    return;
  const price = Math.round((m.bestAsk + m.bestBid) * 50);
  if (!(price >= 1 && price <= 99)) return;
  return { mid: info.ticker, title: info.title, close: Date.parse(info.closeAt), price };
}
export async function marketById(mid: string) {
  if (!/^PM-\d{1,18}$/.test(mid)) throw new Invalid("Invalid market ID");
  const result = snapshot(await get("markets/" + mid.slice(3)));
  if (!result || result.mid !== mid) throw new Invalid("No open binary market for this ID.");
  return result;
}
export async function searchMarkets(query: string) {
  if (/^PM-\d+$/i.test(query)) return [await marketById(query.toUpperCase())];
  const payload = await get(
    "public-search?events_status=active&limit_per_type=12&q=" + encodeURIComponent(query),
  );
  const terms = query.toLowerCase().split(/\s+/);
  const matches = new Map();
  for (const event of payload.events ?? [])
    for (const item of event.markets ?? []) {
      const m = snapshot(item);
      if (!m) continue;
      const label = (m.title + " " + (event.title ?? "")).toLowerCase();
      if (!terms.every((t) => label.includes(t))) continue;
      matches.set(m.mid, { ...m, rank: label.includes(query.toLowerCase()) ? 1 : 0 });
    }
  return [...matches.values()].sort((a, b) => b.rank - a.rank || a.close - b.close).slice(0, 30);
}
