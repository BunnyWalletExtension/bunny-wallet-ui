// Warm the same server process that serves basket drafts. Pass --watch for hourly refresh.
import { setTimeout as sleep } from "node:timers/promises";

const url = new URL("/api/basket-proposal", process.env.BUNNY_WEB_ORIGIN || "http://localhost:3000");
url.search = new URLSearchParams({ method: "kalshi_split", mode: "warm", days: "45" }).toString();
const watch = process.argv.includes("--watch");
do {
  try {
    const response = await fetch(url, {signal: AbortSignal.timeout(30 * 60_000)});
    if (!response.ok) throw Error(`HTTP ${response.status}`);
    console.log(JSON.stringify(await response.json()));
  } catch (error) {
    console.error(`Hourly Kalshi refresh failed: ${error.message}`);
    if (!watch) process.exitCode = 1;
    else { await sleep(60_000); continue; }
  }
  if (watch) await sleep(3_600_000 - Date.now() % 3_600_000 + 5_000);
} while (watch);
