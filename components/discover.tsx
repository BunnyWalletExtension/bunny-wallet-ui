"use client";

import CommunityFeed from "./community-feed";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Bookmark, Check, Newspaper, Plus, RefreshCw, Rss, X } from "lucide-react";
import { filterArticles, type Article, type NewsFeed, type NewsView, type Topic } from "../lib/news";
import { useEventJournal } from "./use-event-journal";
import { useFeed } from "./site-shell";
import { Modal } from "./dialogs";
import { TopicStrip } from "./topic-markets";
import type { TopicSelection } from "../lib/topic-quotes";
import { PostMarkets } from "./post-markets";
import { TopicBrowser } from "./topic-browser";

const publisherLogos: Record<string, string> = {
  "Al Jazeera": "al-jazeera.png", BBC: "bbc.png", CNBC: "cnbc.png", CoinDesk: "coindesk.jpg",
  Cointelegraph: "cointelegraph.png", ESPN: "espn.png", HLTV: "hltv.png", MarketWatch: "marketwatch.png",
  NASA: "nasa.png", "PBS News": "pbs-news.png", "The Guardian": "the-guardian.png", Variety: "variety.png",
};

function SourceBadge({ name }: { name: string }) {
  const logo = publisherLogos[name];
  if (!logo) return <Newspaper className="source-badge" aria-hidden="true" />;
  return <img className="source-badge" data-source={name} src={`/publishers/${logo}`}
    width={40} height={40} alt="" />;
}

function timeLabel(published: number, now: number) {
  const minutes = Math.floor((now - published) / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return minutes + "m ago";
  if (minutes < 1440) return Math.floor(minutes / 60) + "h ago";
  return new Date(published).toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

function NewsCard({ venue, article, index, now, select, activeTopics, activeSource, follow, saved, following, save, matches }: {
  venue: TopicSelection["venue"]; article: Article; index: number; now: number; select: () => void;
  activeTopics: Topic[]; activeSource: boolean;
  follow: () => void; saved: boolean; following: boolean; save: () => void; matches: (selection: TopicSelection) => void;
}) {
  const [failed, setFailed] = useState(false);
  const { id, publisher, title, url, summary, topics, image, published } = article;
  const stamp = new Date(published);
  const selection = { venue, article, topic: topics.find(topic => activeTopics.includes(topic)) ?? topics[0], offset: index };
  const openMarkets = () => matches(selection);
  return <article className="social-post news-card" aria-labelledby={id}>
    <header className="post-author">
      <button className="publisher-name" onClick={select} aria-pressed={activeSource} aria-label={`Filter by ${publisher}`}>
        <SourceBadge name={publisher} /><strong>{publisher}</strong>
      </button>
      <time dateTime={stamp.toISOString()} title={stamp.toLocaleString()}>{timeLabel(published, now)}</time>
      <button className="post-follow" aria-pressed={following} onClick={follow} aria-label={`${following ? "Unfollow" : "Follow"} ${publisher}`}>
        {following ? <Check size={15} /> : <Plus size={15} />}{following ? "Following" : "Follow"}
      </button>
      <button className="save-story" onClick={save} aria-pressed={saved}
        aria-label={saved ? "Unsave story" : "Save story"} title={saved ? "Unsave story" : "Save story"}>
        <Bookmark size={18} aria-hidden="true" fill={saved ? "currentColor" : "none"} />
      </button>
    </header>
    <a className="news-link" title="Read original" href={url} target="_blank" rel="noreferrer">
      <span className="bw-news-tag"><Newspaper size={13}/> Publisher news</span>
      <h2 id={id}>{title}</h2>
      {summary && <p>{summary}</p>}
      {image && !failed && <img src={image} loading="lazy" alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />}
    </a>
    <TopicStrip selection={selection} open={openMarkets} />
  </article>;
}

const pageSize = 15;
const refreshInterval = 5 * 60_000;
const storyCount = (n: number) => n === 1 ? "1 story" : n + " stories";

function toggleItem<T>(items: T[], item: T) {
  return items.includes(item) ? items.filter(value => value !== item) : [...items, item];
}

export function Discover() {
  const { search, setSearch } = useFeed();
  const { journal, update } = useEventJournal();
  const [view, setView] = useState<NewsView>("Latest");
  const [topics, setTopics] = useState<Topic[]>([]);
  const [sources, setSources] = useState<string[]>([]);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const sourcesChanged = useRef(false);
  const [match, setMatch] = useState<TopicSelection>();
  const [feed, setFeed] = useState<NewsFeed>();
  const [incoming, setIncoming] = useState<NewsFeed>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(0);
  const [limit, setLimit] = useState(pageSize);
  const more = useRef<HTMLButtonElement>(null);
  const request = useRef<AbortController | null>(null);
  const latest = useRef("");
  const lastCheck = useRef(0);

  const refresh = useCallback(async (automatic = false) => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const response = await fetch("/api/news", { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw Error();
      const data: NewsFeed = await response.json();
      if (controller.signal.aborted) return;
      lastCheck.current = data.checked;
      const head = data.articles[0]?.id;
      if (automatic && latest.current && head !== latest.current && window.scrollY > 120) {
        setIncoming(data);
      } else {
        setFeed(data);
        setIncoming(undefined);
        latest.current = head;
      }
      setNow(Date.now());
      setError("");
    } catch {
      if (!controller.signal.aborted) setError("Could not refresh the news feed. Try again.");
    } finally {
      if (!controller.signal.aborted) { setLoading(false); request.current = null; }
    }
  }, []);

  useEffect(() => {
    setNow(Date.now());
    void refresh();
    const tick = window.setInterval(() => setNow(Date.now()), 60000);
    const poll = window.setInterval(() => { if (!document.hidden) void refresh(true); }, refreshInterval);
    function resume() {
      if (document.hidden) return;
      setNow(Date.now());
      if (Date.now() - lastCheck.current >= refreshInterval) void refresh(true);
    }
    document.addEventListener("visibilitychange", resume);
    return () => {
      document.removeEventListener("visibilitychange", resume);
      clearInterval(tick); clearInterval(poll);
      request.current?.abort(); request.current = null;
    };
  }, [refresh]);

  const news = feed?.articles ?? [];
  const publishers = [...new Set([...news.map(a => a.publisher), ...journal.publishers,
    ...Object.values(journal.savedNews).map(a => a.publisher), ...sources])].sort();
  // Count before applying source selection so each row shows how many stories it would add.
  const candidates = filterArticles(news, journal.savedNews, journal.publishers, view, topics, [], search);
  const totals = new Map<string, number>();
  for (const article of candidates) totals.set(article.publisher, (totals.get(article.publisher) ?? 0) + 1);
  const results = sources.length ? candidates.filter(article => sources.includes(article.publisher)) : candidates;
  const hasMore = limit < results.length;
  useEffect(() => { setLimit(pageSize); }, [topics, search, sources, view]);
  useEffect(() => {
    if (!hasMore || !more.current || !window.IntersectionObserver) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setLimit(n => n + pageSize);
    }, { rootMargin: "400px" });
    observer.observe(more.current);
    return () => observer.disconnect();
  }, [hasMore, limit]);

  function togglePublisher(name: string) {
    const success = update(prev => ({ ...prev, publishers: toggleItem(prev.publishers, name) }));
    setNotice(success ? "" : "Could not save your followed sources.");
  }
  function toggleSave(article: Article) {
    const success = update(prev => {
      const savedNews = { ...prev.savedNews };
      if (savedNews[article.id]) delete savedNews[article.id];
      else savedNews[article.id] = article;
      return { ...prev, savedNews };
    });
    setNotice(success ? "" : "Could not save this story in your browser.");
  }
  function onFilterChange() {
    if (sourcesOpen) sourcesChanged.current = true;
    else window.scrollTo({ top: 0, behavior: "instant" });
  }
  function selectTopic(topic: Topic) {
    setTopics(prev => toggleItem(prev, topic));
    onFilterChange();
  }
  function selectSource(name: string) {
    setSources(prev => toggleItem(prev, name));
    onFilterChange();
  }
  function clear() {
    setSearch("");
    setTopics([]);
    setSources([]);
    onFilterChange();
  }
  function closeSources() {
    setSourcesOpen(false);
    if (sourcesChanged.current) window.scrollTo({ top: 0, behavior: "instant" });
    sourcesChanged.current = false;
  }

  const filtered = Boolean(topics.length || sources.length || search.trim());
  const sourceList = <div className="publisher-list" role="group" aria-label="Filter by source">
    {publishers.map(name => <button key={name} aria-pressed={sources.includes(name)} onClick={() => selectSource(name)}>
      <SourceBadge name={name} />{name}
      <span className="source-total" aria-hidden="true" title={storyCount(totals.get(name) ?? 0)}>
        <Check className="source-check" size={15} strokeWidth={2.5} />
        {loading && !feed ? "–" : totals.get(name) ?? 0}
      </span>
    </button>)}
    {!publishers.length && <p className="muted">{loading ? "Loading sources…" : "No sources available."}</p>}
    {feed && feed.unavailable.length > 0 && <details><summary>Feed updates unavailable ({feed.unavailable.length})</summary>
      {feed.unavailable.map(s => <p key={s}>{s}</p>)}</details>}
  </div>;

  return <main id="main" className="content-section discovery news-discover">
    <TopicBrowser topics={topics} toggle={selectTopic} reset={() => { setTopics([]); onFilterChange(); }}
      openSources={() => setSourcesOpen(true)} />
    <section className="feed-stream" aria-label="Discover feed">
      <h1 className="visually-hidden" id="feed-title">{view} news</h1>
      <div className="feed-bar">
        <div className="feed-tabs" role="group" aria-label="News views">
          {(["Latest", "Following", "Saved"] as const).map(name => <button key={name} aria-pressed={view === name}
            onClick={() => { setView(name); window.scrollTo({ top: 0 }); }}>{name}</button>)}
        </div>
        <button className="filter-toggle" aria-label="Refresh news" title="Refresh news" disabled={loading} onClick={() => refresh()}>
          <RefreshCw size={17} aria-hidden="true" />
        </button>
      </div>
      {filtered && <div className="filter-summary news-selection">
        <div className="selection-chips">
          {topics.map(topic => <button key={topic} className="topic-reset" aria-label={`Remove ${topic}`}
            onClick={() => selectTopic(topic)}>{topic}<X size={14} /></button>)}
          {sources.map(source => <button key={source} className="source-reset" aria-label={`Remove ${source}`}
            onClick={() => selectSource(source)}><SourceBadge name={source} />{source}<X size={14} /></button>)}
        </div>
        <button onClick={clear}>Clear all</button>
      </div>}
      {incoming && <button className="new-stories" onClick={() => {
        setFeed(incoming); latest.current = incoming.articles[0].id; setIncoming(undefined); window.scrollTo({ top: 0 });
      }}><ArrowUp size={15} /> New stories</button>}
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="alert" className="error">{notice}</p>}
      {feed?.stale && <p className="muted">Some sources are showing their last successful update.</p>}
      {loading && !feed && !results.length && <div className="news-skeleton" aria-hidden="true"><i /><i /><i /></div>}
      <CommunityFeed view={view} search={search} filtered={!!sources.length} topics={topics} limit={limit}
        empty={!loading && !results.length && <div className="event-empty">
        <Newspaper size={28} />
        <p>{filtered ? "No stories match these filters." : view === "Saved" ? "Save a story to read it later in this browser."
          : view === "Following" ? "Follow a source to see its stories here." : "No recent stories available."}</p>
        <button className="button outline" onClick={error ? () => refresh() : filtered ? clear : () => setView("Latest")}>
          {error ? "Try again" : filtered ? "Clear filters" : "See latest news"}</button>
      </div>}>
        {results.slice(0, limit).map((article, index) => <NewsCard key={article.id} index={index} article={article} now={now}
          select={() => selectSource(article.publisher)}
          venue="polymarket" activeTopics={topics} activeSource={sources.includes(article.publisher)}
          following={journal.publishers.includes(article.publisher)} follow={() => togglePublisher(article.publisher)}
          saved={!!journal.savedNews[article.id]} save={() => toggleSave(article)} matches={setMatch} />)}
      </CommunityFeed>
      {hasMore && <button ref={more} className="feed-end" onClick={() => setLimit(n => n + pageSize)}>Load more</button>}
      {!!results.length && <button className="feed-end" onClick={() => window.scrollTo({ top: 0 })}><ArrowUp size={15} /> Back to top</button>}
    </section>
    <aside className="feed-rail" aria-label="News sources">
      <div className="source-panel">
        <h2><Rss size={18} /> Sources
          {sources.length > 0 && <button className="reset-sources" onClick={() => { setSources([]); onFilterChange(); }}>Clear ({sources.length})</button>}
        </h2>
        {sourceList}
      </div>
      <p className="demo-note">Checked every 5 minutes. Publisher follows and saved news stay in this browser.</p>
    </aside>
    {sourcesOpen && <Modal title="Sources" close={closeSources}>
      <div className="source-picker">
        {sourceList}
        <div className="source-commands">
          <button disabled={!sources.length} onClick={() => { setSources([]); onFilterChange(); }}>Reset</button>
          <button className="button dark" onClick={closeSources}>Show {storyCount(results.length)}</button>
        </div>
      </div>
    </Modal>}
    {match && <PostMarkets key={match.article.id} news={match.article.id} selection={match} text={match.article.title} close={() => setMatch(undefined)} />}
  </main>;
}
