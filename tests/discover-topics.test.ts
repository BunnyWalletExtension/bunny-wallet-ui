import assert from "node:assert/strict";
import { test } from "node:test";
import { defaults, filterStories } from "../lib/discover.ts";
import { eventCategories } from "../lib/events.ts";

const journal = { posts: [], followed: [], savedPosts: {} };
test("each topic has a story and secondary tags are searchable without duplicate posts", () => {
  assert.equal(eventCategories.length, 12);
  for (const category of eventCategories) {
    const rows = filterStories({ ...defaults, category }, journal);
    assert.ok(rows.length, category);
    assert.equal(rows.length, new Set(rows.map(row => row.post.id)).size);
  }
  assert.ok(filterStories({ ...defaults, search: "Culture" }, journal).some(row => row.event.slug === "music-charts"));
  assert.ok(filterStories({ ...defaults, category: "Politics", topic: "AI" }, journal).some(row => row.event.slug === "ai-policy"));
});

test("filters combine saved posts, subtopics, text, linked sources and hidden categories", () => {
  const posts = [
    { id: "a", text: "August update", event: "inflation-release", createdAt: 1, url: "https://example.org/" },
    { id: "b", text: "August update", event: "inflation-release", createdAt: 3 },
    { id: "c", text: "August update", event: "fed-decision", createdAt: 2 },
  ];
  const local = { posts, followed: ["inflation-release"], savedPosts: { a: true, b: true } };
  assert.deepEqual(filterStories({ ...defaults, view: "Saved", topic: "Inflation", search: " AUGUST ", sourcesOnly: true }, local)
    .map(row => row.post.id), ["a"]);
  assert.deepEqual(filterStories({ ...defaults, view: "Following", search: "August", order: "Newest posts" }, local)
    .map(row => row.post.id), ["b", "a"]);
  const filtered = filterStories({ ...defaults, hideSports: true, hideCrypto: true }, local);
  assert.ok(!filtered.some(({ event }) => ["Sports", "Crypto"].includes(event.category)));
});
