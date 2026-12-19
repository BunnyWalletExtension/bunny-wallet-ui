"use client";

import { ChevronRight, ChartNoAxesCombined } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Topic } from "../lib/news";
import { browseTopic, type TopicQuote, type TopicQuotes, type TopicSelection } from "../lib/topic-quotes";

const requests = new Map<string, { time: number; data: Promise<TopicQuotes> }>();
function readTopic(topic: Topic, venue:string) {
  const key=venue+topic;
  const cached = requests.get(key);
  if (cached && Date.now() - cached.time < 30000) return cached.data;
  const data = fetch("/api/news-markets?topic=" + encodeURIComponent(topic)+"&venue="+venue, { cache: "no-store" })
    .then(async response => {
      if (!response.ok) throw Error("Could not load markets");
      return await response.json() as TopicQuotes;
    });
  requests.set(key, { time: Date.now(), data });
  return data;
}

function useQuotes({ article, topic, offset, venue="kalshi" }: TopicSelection, visible: boolean) {
  const [snapshot, setSnapshot] = useState<{ topic: Topic; venue:string; data?: TopicQuotes }>();
  useEffect(() => {
    if (!visible) return;
    let disposed = false;
    async function update() {
      if (document.hidden) return;
      const data = await readTopic(topic,venue).catch(() => undefined);
      if (!disposed) setSnapshot({ topic, venue, data });
    }
    void update();
    const timer = window.setInterval(update, 60000);
    document.addEventListener("visibilitychange", update);
    return () => {
      disposed = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [topic, visible, venue]);
  const current = snapshot?.topic === topic && snapshot.venue === venue ? snapshot : undefined;
  const [expiration, setExpiration] = useState(0);
  const rows = useMemo(() => browseTopic(article, current?.data?.markets ?? [], offset, Date.now()),
    [article, current, offset, expiration, visible]);
  useEffect(() => {
    if (!visible || !rows.length) return;
    const remaining = Math.min(...rows.map(row => Date.parse(row.closeAt))) - Date.now();
    if (remaining > 60000) return;
    const timer = window.setTimeout(() => setExpiration(value => value + 1), Math.max(0, remaining + 1));
    return () => clearTimeout(timer);
  }, [rows, visible]);
  return { rows, loading: !current, data: current?.data };
}

function cents(ask: number) {
  return Number((ask * 100).toFixed(2)) + "¢";
}

function headingFor(row: TopicQuote) {
  const heading = row.series==="PM" ? row.title : /\bvs\b/i.test(row.eventTitle) ? row.eventTitle + " · " + row.title
    : /^(KXBTCD|KXETHD)$/.test(row.series) ? row.eventTitle + " · " + row.title.split(" · ").at(-1)
    : row.title;
  return heading.replaceAll("**", "");
}

function Quote({ row }: { row: TopicQuote }) {
  return <>
    <strong>{headingFor(row)}</strong>
    <span className="quote-prices"><span>YES {cents(row.yes)}</span><span>NO {cents(row.no)}</span></span>
  </>;
}

export function TopicStrip({ selection, open }: { selection: TopicSelection; open: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current || !window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { rootMargin: "650px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const { rows, loading } = useQuotes(selection, visible);
  return <div ref={ref} className="topic-strip">
    {rows.length > 0 ? <button onClick={open} title="Related markets" aria-haspopup="dialog">
      <span className="quote-caption"><ChartNoAxesCombined size={15} /> {selection.venue==="polymarket"?"Polymarket":"Kalshi"} · More in {selection.topic} <ChevronRight size={16} /></span>
      <Quote row={rows[0]} />
    </button> : <button className="quote-placeholder" onClick={open} aria-haspopup="dialog">
      {loading ? "Loading markets…" : "Find related markets"} <ChevronRight size={16} />
    </button>}
  </div>;
}

export function TopicBoard({ selection, open }: { selection: TopicSelection; open: (row: TopicQuote, side: "YES" | "NO") => void }) {
  const { rows, loading, data } = useQuotes(selection, true);
  return <section className="topic-board" aria-label="Other markets in this topic">
    <h3>More in {selection.topic} · {selection.venue==="polymarket"?"Polymarket":"Kalshi"}</h3>
    <p className="muted">Select a market for chart & order ticket{data && " · " + new Date(data.checked).toLocaleTimeString()}
      {data?.partial && " · Some series unavailable"}</p>
    {loading ? <p role="status">Loading topic markets…</p> : !rows.length ?
      <p className="muted">{data ? "No two-sided quotes available." : "Topic prices are temporarily unavailable."}</p> :
      rows.map(row => <button key={row.ticker} className="board-quote" onClick={e => open({...row, title: headingFor(row)},
        (e.target as Element).closest(".quote-prices span:last-child") ? "NO" : "YES")}>
        <Quote row={row} />
        <small>{row.ticker} · Closes {new Date(row.closeAt).toLocaleString()}</small>
      </button>)}
  </section>;
}
