import type { EditorialEvent } from "./events.ts";

export type Topic = EditorialEvent["category"];
export type Article = {
  id: string;
  publisher: string;
  title: string;
  url: string;
  image?: string;
  summary: string;
  published: number;
  topics: Topic[];
};
export type NewsFeed = {
  articles: Article[];
  checked: number;
  unavailable: string[];
  stale: boolean;
};
export type NewsView = "Latest" | "Following" | "Saved";

export function filterArticles(feed: Article[], saved: Record<string, Article>, followed: string[],
  view: NewsView, topics: readonly Topic[], publishers: readonly string[], query: string) {
  const words = query.toLowerCase().trim().split(/\s+/);
  const articles = view === "Saved" ? Object.values(saved).sort((a,b) => b.published - a.published) : feed;
  return articles.filter(article => {
    if (view === "Following" && !followed.includes(article.publisher)) return false;
    if (topics.length && !article.topics.some(topic => topics.includes(topic))) return false;
    if (publishers.length && !publishers.includes(article.publisher)) return false;
    const text = [article.title, article.summary, article.publisher, ...article.topics].join(" ").toLowerCase();
    return words.every(word => text.includes(word));
  });
}
