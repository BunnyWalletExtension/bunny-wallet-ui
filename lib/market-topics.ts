import { readFile } from "node:fs/promises";
import { eventCategories } from "./events.ts";
import patterns from "./topic-patterns.json" with { type: "json" };

type Topic = typeof eventCategories[number];
type EventInfo = { event_ticker?: string; title?: string; category?: string };
type Lookup = Record<string, unknown>;

const rules = Object.entries(patterns).map(([topic, pattern]) =>
  [topic as Topic, new RegExp(`\\b(?:${pattern})\\b`, "i")] as const);

// Same rule order and broad-category corrections as v2_build.py, at event level.
export function baselineTopics(event: EventInfo): Topic[] {
  const text = event.title ?? "";
  let category = event.category ?? "";
  if (category === "Science and Technology") {
    category = rules.some(([t, re]) => t === "Technology" && re.test(text)) ? "Technology" : "Science";
  }
  const matches = (value: string) => rules.filter(([, re]) => re.test(value)).map(([t]) => t);
  const labels = [...new Set([...matches(category.replaceAll("-", " ")), ...matches(text)])].slice(0, 4);
  const first = labels[0];
  if (!first) return [];
  let primary = first;
  if (/^KX(?:CS2|VALORANT|LOL)GAME-/.test(event.event_ticker ?? "")) primary = "Esports";
  else if (/\bnato\b|travel advisory|ceasefire|peace agreement/i.test(text)) primary = "Geopolitics";
  else if (first === "Entertainment" && /youtube|tiktok|instagram|twitter/i.test(text)) primary = "Culture";
  else if (first === "Weather" && /earthquake|volcano|measles|virus|pandemic|covid/i.test(text)) primary = "Science";
  else if (first === "Weather" && /\bipo\b/i.test(text)) primary = "Finance";
  return [primary, ...labels.filter(t => t !== primary)].slice(0, 4);
}

export function classifyMarket(event: EventInfo, lookup?: Lookup) {
  const entry = event.event_ticker && lookup?.[event.event_ticker];
  if (event.title && Array.isArray(entry) && entry[0] === event.title && entry[1] === event.category &&
      Array.isArray(entry[2]) && entry[2].length && entry[2].every(t => eventCategories.includes(t))) {
    return { topics: [...new Set<Topic>(entry[2])], topicModel: "T4" as const };
  }
  const topics = baselineTopics(event);
  return topics.length ? { topics, topicModel: "T0" as const } : {};
}

export async function marketClassifier() {
  const mode = process.env.MARKET_TOPIC_MODE;
  if (mode !== "t0" && mode !== "t4") return undefined;
  let lookup: Lookup | undefined;
  if (mode === "t4") {
    try {
      const index = JSON.parse(await readFile("output/market-topics.json", "utf8"));
      if (index.version === "market_only-v1") lookup = index.events;
    } catch {
      // An absent or incomplete offline export must not affect live quotes.
    }
  }
  return (event: EventInfo) => classifyMarket(event, lookup);
}
