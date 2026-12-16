import { events, matchesCategory, type EditorialEvent } from "./events.ts";
import type { FeedPost } from "../components/use-event-journal";

export type Story = {
  event: EditorialEvent;
  post: FeedPost;
  // Illustrative 24-hour YES ask history and contract count, never used for orders.
  prices: number[];
  volume: number;
  change: number;
};

function story(slug: string, id: string, text: string, volume: number, history: number[]): Story {
  const event = events.find(item => item.slug === slug)!;
  const ask = event.markets[0].yes;
  return { event, post: { id: "desk-" + id, event: slug, text }, volume,
    prices: [...history, ask], change: ask - history[0] };
}

export const stories = [
  story("bitcoin-price", "bitcoin", "A brief spike and a daily close can tell two different stories. Which Bitcoin price are you tracking?", 1240000, [52,53,52,55,54,56,51,52,54,53,56,55,60,58,59,58,61,60,62,61,63]),
  story("nba-finals", "nba", "A split in the first two games could change the odds of a seven-game series. Which matchup matters most?", 854000, [39,38,39,37,38,36,38,39,35,37,36,34,35,31,34,32,35,33,32,31]),
  story("lunar-flight", "moon", "A launch window can move even when the crew is ready. Watch the flight readiness review ahead of liftoff.", 728000, [54,55,53,56,54,57]),
  story("fed-decision", "rates", "The statement and the rate decision can tell different stories. Which part of the next Fed meeting would change your view?", 652000, [47,45,46,42,44,43,45,44,42,40,44,43,44,42,40,41,39,40,37,39,38,36]),
  story("sp500", "stocks", "A record high during trading hours and a record closing price settle on different numbers.", 553000, [40,41,39,38,40,39,40,42,43,42,41,43,45,44,47,46,43,44,42,46,45,47]),
  story("us-budget", "funding", "What are you watching in the funding talks? Follow the vote calendar and check the cutoff for each contract.", 532000, [38,37,38,40,39,39,41,43]),
  story("atlantic-storms", "storms", "A named storm might never reach hurricane strength. Which seasonal total are you following?", 435000, [58,55,57,59,60,61]),
  story("ai-policy", "legislation", "A floor vote, House passage, and enactment are separate milestones. Which one are you following?", 386000, [39,41,40,38,36,37]),
  story("music-charts", "music", "A returning hit could take the top spot without being a debut. Watch both the rank and the chart history.", 349000, [49,47,45,48,46,45]),
  story("inflation-release", "inflation", "Two CPI contracts can react to the same print even when they have different thresholds. Compare them in a basket.", 246000, [37,38,36,34,38,40]),
  story("champions-league", "soccer", "Stoppage time counts toward regulation. What happens to the market if the match goes to penalties?", 205000, [25,24,26,24,27,28]),
  story("global-summit", "diplomacy", "A draft can change before leaders sign. Which trade commitments will survive the final round of talks?", 182000, [65,68,67,69,70]),
  story("esports-finals", "cs2", "A close first map can still lead to a sweep. How much weight do you give the map veto?", 167000, [42,41,44,46,43]),
  story("office-vacancy", "property", "A rebound this quarter can still leave prices below last year’s level. Compare the two reporting periods.", 128000, [48,50,49,50,51,49]),
];

export const orders = ["24h volume", "Biggest movers", "Competitive", "Newest posts"] as const;
export const defaults = { category: "", topic: "", search: "", view: "For you", order: orders[0] as typeof orders[number],
  hideSports: false, hideCrypto: false, sourcesOnly: false };
export type Filters = typeof defaults;
type Journal = { picks?: Record<string, "YES" | "NO">; posts: FeedPost[]; followed: string[]; savedPosts: Record<string, boolean> };

export function filterStories(filters: Filters, journal: Journal) {
  const query = filters.search.trim().toLowerCase();
  const local = journal.posts.slice().reverse().flatMap(post => {
    const match = stories.find(item => item.event.slug === post.event);
    return match ? [{ ...match, post }] : [];
  });
  return [...local, ...stories].filter(({ event, post }) => {
    // A practice pick belongs to the event, even when several posts discuss it.
    if (filters.view === "My picks" && (post.createdAt || !journal.picks?.[event.slug])) return false;
    if (filters.view === "Saved" && !journal.savedPosts[post.id]) return false;
    if (filters.view === "Following" && !journal.followed.includes(event.slug)) return false;
    if (!matchesCategory(event, filters.category)) return false;
    if (filters.topic && event.topic !== filters.topic) return false;
    if (filters.hideSports && event.category === "Sports" || filters.hideCrypto && event.category === "Crypto") return false;
    if (filters.sourcesOnly && !(post.createdAt ? post.url : event.sources.length)) return false;
    return [event.title, event.category, ...(event.secondary ?? []), event.topic, event.search, post.text, post.url,
      ...event.markets.map(m => m.question)].join(" ").toLowerCase().includes(query);
  }).sort((a, b) => {
    switch (filters.order) {
      case "24h volume": return b.volume - a.volume;
      case "Biggest movers": return Math.abs(b.change) - Math.abs(a.change);
      case "Competitive": return Math.abs(a.event.markets[0].yes - 50) - Math.abs(b.event.markets[0].yes - 50);
      case "Newest posts": return (b.post.createdAt ?? 0) - (a.post.createdAt ?? 0);
    }
  });
}
