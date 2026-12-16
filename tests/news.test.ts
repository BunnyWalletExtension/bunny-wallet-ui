import assert from "node:assert/strict";
import test from "node:test";
import { mergeNews, newsFeed, parseFeed, type FeedSource } from "../lib/news-server.ts";
import { filterArticles } from "../lib/news.ts";

const source: FeedSource = { publisher: "BBC", site: "bbc.co.uk", topic: "Geopolitics", url: "https://feeds.bbci.co.uk/news/world/rss.xml" };
const now = Date.UTC(2026, 10, 30);
const rss = (items: string) => `<rss><channel>${items}</channel></rss>`;
function item(path: string, timestamp = now) {
  return `<item>
    <title><![CDATA[Tom &amp; Luis win]]></title>
    <link>${path}</link>
    <description><![CDATA[<p><img src="https://example.org/ads" /></p><p>Big <b>game</b>!</p><p>Sign up now</p>]]></description>
    <pubDate>${new Date(timestamp).toUTCString()}</pubDate>
    <media:content url="https://example.org/photo.jpg" width="1000"/>
    <media:content url="https://ichef.bbci.co.uk/image.jpg" width="800"/>
  </item>`;
}
const url = "https://www.bbc.co.uk/sport/football";
const [story] = parseFeed(rss(item(url)), source, now);

test("RSS uses the publisher's story section and shows only plain summary text and trusted media", () => {
  assert.equal(story.title, "Tom & Luis win");
  assert.equal(story.summary, "Big game!");
  assert.equal(story.image, "https://ichef.bbci.co.uk/image.jpg");
  assert.deepEqual(story.topics, ["Sports"]);
});

test("HLTV articles keep their source link without requesting restricted thumbnails", () => {
  const site = "hltv.org";
  const link = "https://www.hltv.org/news/12345";
  const xml = rss(item(link).replace("ichef.bbci.co.uk", "img-cdn.hltv.org"));
  const [article] = parseFeed(xml, { publisher: "HLTV", site, topic: "Esports", url: "https://www.hltv.org/rss/news" }, now);
  assert.equal(article.url, link);
  assert.equal(article.image, undefined);
});

test("RSS skips external URLs, stale stories, future dates and XML document types", () => {
  const invalid = [item("https://bbc.co.uk.example.org/a"), item("http://bbc.co.uk/"),
    item(url, now + 10_000), item(url, now - 8 * 86400000), item("invalid")];
  assert.deepEqual(parseFeed(rss(invalid.join("")), source, now), []);
  assert.deepEqual(parseFeed("<!DOCTYPE rss>" + rss(item(url)), source, now), []);
});

test("Tracking parameters and repeated headlines collapse into the newest item with all topic labels", () => {
  const [other] = parseFeed(rss(item(url + "?utm_source=test&amp;traffic_source=rss#section")), source, now);
  assert.equal(story.id, other.id);
  const stories = mergeNews([story, { ...other, published: now - 60000, topics: ["Culture"] }, { ...story, id: "other" }]);
  assert.deepEqual(stories, [{ ...story, topics: ["Sports", "Culture"] }]);
  assert.deepEqual(story.topics, ["Sports"]);
});

test("Publisher follows, topic and search intersect, saved stories survive leaving the feed", () => {
  const feed = [story, { ...story, publisher: "Another" }];
  assert.deepEqual(filterArticles(feed, {}, ["BBC"], "Following", ["Sports"], [], "game TOM"), [story]);
  assert.deepEqual(filterArticles(feed, {}, [], "Latest", ["Sports"], ["BBC"], "tom"), [story]);
  assert.deepEqual(filterArticles(feed, {}, [], "Latest", ["Science"], [], ""), []);
  assert.deepEqual(filterArticles([], { [story.id]: story }, [], "Saved", [], [], ""), [story]);
});

test("Multi-select matches any topic and any source, without duplicates or losing the current view", () => {
  const feed: typeof story[] = [
    story,
    { ...story, id: "second", publisher: "ESPN", topics: ["Culture", "Sports", "Science"] },
    { ...story, id: "wrong-source", publisher: "Other", topics: ["Science"] },
    { ...story, id: "wrong-topic", topics: ["Economy"] },
  ];
  const topics = ["Sports", "Science"] as const;
  const sources = ["BBC", "ESPN"];
  assert.deepEqual(filterArticles(feed, {}, [], "Latest", topics, sources, ""), feed.slice(0, 2));
  assert.deepEqual(filterArticles(feed, {}, ["ESPN"], "Following", topics, sources, ""), [feed[1]]);
  assert.deepEqual(filterArticles([], { a: story, b: feed[1] }, [], "Saved", topics, sources, "bbc"), [story]);
  assert.deepEqual(filterArticles(feed, {}, [], "Latest", topics, [], ""), feed.slice(0, 3));
  assert.deepEqual(filterArticles(feed, {}, [], "Latest", [], sources, ""), [story, feed[1], feed[3]]);
  assert.deepEqual(filterArticles(feed, {}, [], "Latest", [], [], ""), feed);
});

test("Concurrent refreshes share requests and one healthy source keeps the feed available", async t => {
  const request = t.mock.method(globalThis, "fetch", async (input: string) => {
    if (input !== source.url) throw Error("Offline");
    return new Response(rss(item(url, Date.now() - 10000)));
  });
  const [first, second] = await Promise.all([newsFeed(), newsFeed()]);
  assert.deepEqual(first, second);
  assert.equal(first.articles[0].url, url);
  assert.ok(first.unavailable.length > 0);
  assert.equal(first.stale, false);
  const count = first.unavailable.length + 1;
  await newsFeed();
  assert.equal(request.mock.callCount(), count);
  const later = Date.now() + 6 * 60_000;
  t.mock.method(Date, "now", () => later);
  request.mock.mockImplementation(async () => { throw Error("Offline"); });
  const cached = await newsFeed();
  assert.equal(cached.stale, true);
  assert.deepEqual(cached.articles, first.articles);
});
