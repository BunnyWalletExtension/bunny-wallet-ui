import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { decodeHTML } from "entities";
import { XMLParser } from "fast-xml-parser";
import { baselineTopics } from "./market-topics.ts";
import type { Article, NewsFeed, Topic } from "./news.ts";

export type FeedSource = { publisher: string; topic: Topic; url: string; site: string };
const sources: FeedSource[] = [
  ["PBS News", "Politics", "www.pbs.org/newshour/feeds/rss/politics", "pbs.org"],
  ["The Guardian", "Politics", "www.theguardian.com/us-news/us-politics/rss", "theguardian.com"],
  ["BBC", "Geopolitics", "feeds.bbci.co.uk/news/world/rss.xml", "bbc.co.uk"],
  ["Al Jazeera", "Geopolitics", "www.aljazeera.com/xml/rss/all.xml", "aljazeera.com"],
  ["CNBC", "Economy", "www.cnbc.com/id/20910258/device/rss/rss.html", "cnbc.com"],
  ["The Guardian", "Economy", "www.theguardian.com/business/economics/rss", "theguardian.com"],
  ["MarketWatch", "Finance", "feeds.content.dowjones.io/public/rss/mw_topstories", "marketwatch.com"],
  ["CNBC", "Finance", "www.cnbc.com/id/100003114/device/rss/rss.html", "cnbc.com"],
  ["CoinDesk", "Crypto", "www.coindesk.com/arc/outboundfeeds/rss/", "coindesk.com"],
  ["Cointelegraph", "Crypto", "cointelegraph.com/rss", "cointelegraph.com"],
  ["ESPN", "Sports", "www.espn.com/espn/rss/news", "espn.com"],
  ["BBC", "Sports", "feeds.bbci.co.uk/sport/rss.xml", "bbc.co.uk"],
  ["HLTV", "Esports", "www.hltv.org/rss/news", "hltv.org"],
  ["BBC", "Technology", "feeds.bbci.co.uk/news/technology/rss.xml", "bbc.co.uk"],
  ["Variety", "Entertainment", "variety.com/feed/", "variety.com"],
  ["The Guardian", "Weather", "www.theguardian.com/us-news/us-weather/rss", "theguardian.com"],
  ["NASA", "Science", "www.nasa.gov/feed/", "nasa.gov"],
  ["BBC", "Science", "feeds.bbci.co.uk/news/science_and_environment/rss.xml", "bbc.co.uk"],
  ["The Guardian", "Culture", "www.theguardian.com/culture/rss", "theguardian.com"],
].map(([publisher, topic, path, site]) => ({ publisher, topic: topic as Topic, url: "https://" + path, site }));

// HLTV only permits same-origin image requests. Keep its stories text-only.
const imageHosts = new Set(["d3i6fh83elv35t.cloudfront.net", "i.guim.co.uk", "ichef.bbci.co.uk", "images.mktw.net",
  "cdn.sanity.io", "s3-images.ctmedia.io", "variety.com"]);
const parser = new XMLParser({ ignoreAttributes: false, processEntities: false, parseTagValue: false });
const ttl = 5 * 60_000;

function plain(value: unknown) {
  if (typeof value !== "string") return "";
  return decodeHTML(decodeHTML(value).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

function excerpt(value: unknown) {
  if (typeof value !== "string") return "";
  const paragraphs = decodeHTML(value).split(/<\/p\s*>/i);
  for (const paragraph of paragraphs) {
    const text = plain(paragraph).replace(/\s*Continue reading.*$/i, "").replace(/\s+([,.!?])/g, "$1");
    if (text && !/^(sign up|subscribe|get our breaking news|read more)\b/i.test(text)) return text;
  }
  return "";
}

const sections = new Map<string, Topic>([
  ["sport", "Sports"], ["sports", "Sports"], ["technology", "Technology"],
  ["film", "Entertainment"], ["tv-and-radio", "Entertainment"], ["music", "Entertainment"],
  ["weather", "Weather"], ["science", "Science"], ["politics", "Politics"],
]);

function articleTopics(source: FeedSource, url: string, title: string) {
  const section = sections.get(new URL(url).pathname.split("/")[1]);
  const topics = [section ?? source.topic];
  if (source.topic === "Culture") topics.push(source.topic);
  return [...new Set([...topics, ...baselineTopics({ title })])].slice(0, 4);
}

function link(raw: unknown, site?: string) {
  if (typeof raw !== "string") return;
  try {
    const url = new URL(decodeHTML(raw));
    if (url.protocol !== "https:" || url.username || url.password || url.port) return;
    if (!site) return imageHosts.has(url.hostname) ? url.href : undefined;
    if (url.hostname !== site && !url.hostname.endsWith("." + site)) return;
    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|at_|ref$|rss$|traffic_source$|guccounter|cmpid)/i.test(key)) url.searchParams.delete(key);
    }
    return url.href;
  } catch { return; }
}

type Media = { "@_url"?: string; "@_type"?: string; "@_width"?: string };
type Item = { title?: string; link?: string; pubDate?: string; description?: string;
  "media:content"?: Media | Media[]; "media:thumbnail"?: Media; enclosure?: Media };

export function parseFeed(xml: string, source: FeedSource, now: number): Article[] {
  if (/<!DOCTYPE/i.test(xml)) return [];
  const items = parser.parse(xml)?.rss?.channel?.item as Item | Item[] | undefined;
  return [items ?? []].flat().flatMap(item => {
    const title = plain(item?.title);
    const url = link(item?.link, source.site);
    const published = Date.parse(item?.pubDate ?? "");
    if (!url || !title || title.length > 500 || !Number.isFinite(published) || published > now || now - published > 7 * 86400000) return [];
    const media = [item["media:content"], item["media:thumbnail"], item.enclosure].flat()
      .filter((m): m is Media => !!m && (!m["@_type"] || m["@_type"].startsWith("image/")))
      .sort((a,b) => Number(b["@_width"] ?? 0) - Number(a["@_width"] ?? 0));
    const image = media.map(m => link(m["@_url"])).find(Boolean);
    const description = excerpt(item.description);
    const summary = description === title ? "" : description.length > 200
      ? description.slice(0, 200).replace(/\s+\S*$/, "") + "…" : description;
    return [{
      id: "rss-" + createHash("sha256").update(url).digest("hex").slice(0, 32),
      url, title, publisher: source.publisher, image, summary, published,
      topics: articleTopics(source, url, title),
    }];
  }).sort((a,b) => b.published - a.published).slice(0, 20);
}

export function mergeNews(rows: Article[]) {
  const byId = new Map<string, Article>();
  const headlines = new Map<string, Article>();
  for (const item of rows.slice().sort((a,b) => b.published - a.published)) {
    const key = item.publisher + ":" + item.title.toLowerCase().replace(/\s+/g, " ");
    const existing = byId.get(item.id) ?? headlines.get(key);
    if (existing) {
      existing.topics = [...new Set([...existing.topics, ...item.topics])];
      existing.image ??= item.image;
    } else {
      const current = { ...item };
      byId.set(item.id, current);
      headlines.set(key, current);
    }
  }
  return [...byId.values()];
}

async function fetchSource(source: FeedSource) {
  const response = await fetch(source.url, { cache: "no-store", signal: AbortSignal.timeout(5500) });
  if (!response.ok || !response.body) throw Error("Feed unavailable");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let size = 0, xml = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 2_000_000) { await reader.cancel(); throw Error("Feed too large"); }
    xml += decoder.decode(value, { stream: true });
  }
  const articles = parseFeed(xml + decoder.decode(), source, Date.now());
  if (!articles.length) throw Error("No recent items");
  return articles;
}

const snapshotVersion = 2;
type Snapshot = { version: typeof snapshotVersion; checked: number; feeds: Record<string, { fetched: number; articles: Article[] }>; unavailable: string[] };
let memory: Snapshot | undefined;
let pending: Promise<Snapshot> | undefined;
const file = process.env.DISCOVER_NEWS_FILE;
async function load() {
  if (memory && Date.now() - memory.checked < ttl) return memory;
  if (file) {
    try {
      const cached: Snapshot = JSON.parse(await readFile(file, "utf8"));
      if (cached.version === snapshotVersion && cached.feeds && cached.checked > (memory?.checked ?? 0)) memory = cached;
    } catch { /* The first request populates the local cache. */ }
    if (memory && Date.now() - memory.checked < ttl) return memory;
  }
  const results = await Promise.allSettled(sources.map(fetchSource));
  const checked = Date.now();
  const feeds: Snapshot["feeds"] = {};
  const unavailable: string[] = [];
  results.forEach((result, index) => {
    const source = sources[index];
    if (result.status === "fulfilled") feeds[source.url] = { fetched: checked, articles: result.value };
    else {
      unavailable.push(source.publisher + " · " + source.topic);
      const old = memory?.feeds[source.url];
      if (old && checked - old.fetched < 86400000) feeds[source.url] = old;
    }
  });
  if (!Object.keys(feeds).length) throw Error("No feeds available");
  memory = { version: snapshotVersion, feeds, checked, unavailable };
  if (file) {
    const temp = file + "." + randomUUID();
    await mkdir(dirname(file), { recursive: true });
    await writeFile(temp, JSON.stringify(memory), { mode: 0o600 });
    await rename(temp, file);
  }
  return memory;
}

export async function newsFeed(): Promise<NewsFeed> {
  pending ??= load().finally(() => { pending = undefined; });
  const { feeds, checked, unavailable } = await pending;
  const entries = Object.values(feeds);
  return { articles: mergeNews(entries.flatMap(f => f.articles)), checked, unavailable,
    stale: entries.some(f => f.fetched !== checked) };
}
