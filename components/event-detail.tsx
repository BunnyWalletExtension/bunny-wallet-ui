"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, ArrowUpRight, Bell, BookmarkCheck, ExternalLink, Layers3, Link2 } from "lucide-react";
import type { EditorialEvent } from "../lib/events";
import { MarketDialog } from "./dialogs";
import { useEventJournal } from "./use-event-journal";

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

function BasketPreview({ event }: { event: EditorialEvent }) {
  const { journal, update } = useEventJournal();
  const [status, setStatus] = useState("");
  const [input, setAmount] = useState<string>();
  const [editedResults, setResults] = useState<Record<number, boolean>>();
  const saved = journal.baskets[event.slug];
  const amount = input ?? (saved ? String(saved.budgetCents / 100) : "100");
  const results = editedResults ?? saved?.outcomes ?? {};
  const budgetCents = Math.round(Math.max(0, Math.min(100_000, Number(amount) || 0)) * 100);
  const positions = event.markets.map((market, index) => {
    const price = market.basketSide === "YES" ? market.yes : market.no;
    const shares = Math.floor(budgetCents * market.weight / (100 * price));
    return { ...market, shares, cost: shares * price, wins: Boolean(results[index]) === (market.basketSide === "YES") };
  });
  const cash = budgetCents - positions.reduce((sum, item) => sum + item.cost, 0);
  const resultCents = positions.reduce((sum, item) => sum + (item.wins ? item.shares * 100 : 0), cash);
  return <section id="event-basket" className="event-panel basket-sandbox" aria-labelledby="event-basket-title">
    <div className="event-panel-heading"><h2 id="event-basket-title"><Layers3 size={20} aria-hidden="true" /> Example basket</h2><span className="mode-label">Paper</span></div>
    <label className="field">Budget (simulated USDC)
      <input type="number" min="0" max="100000" step=".01" value={amount} onChange={(change) => setAmount(change.target.value)} />
    </label>
    <fieldset className="basket-outcomes">
      <legend>Set a YES or NO outcome for each contract</legend>
      {positions.map((position, index) => <label key={position.question} className="basket-outcome">
        <span><strong>{position.basketSide} · {position.weight}%</strong><small>{position.question} · {position.shares} contracts</small></span>
        <span className="basket-result"><input type="checkbox" checked={Boolean(results[index])} aria-label={`Set YES for ${position.question}`}
          onChange={(change) => {
            const checked = change.target.checked;
            setResults({ ...results, [index]: checked });
          }} />{results[index] ? "YES" : "NO"}</span>
      </label>)}
    </fieldset>
    <dl className="event-payout" aria-live="polite">
      <div><dt>Cash kept</dt><dd>{money.format(cash / 100)}</dd></div>
      <div><dt>Scenario value</dt><dd>{money.format(resultCents / 100)}</dd></div>
    </dl>
    <p className="muted">Illustrative asks and outcomes. Value includes unspent cash and excludes fees. Some outcome combinations may be mutually exclusive.</p>
    <div className="event-basket-actions">
      <button type="button" className="button dark" disabled={budgetCents === 0} onClick={() => {
        const success = update((previous) => ({
          ...previous,
          baskets: { ...previous.baskets, [event.slug]: { event: event.slug, savedAt: Date.now(), budgetCents, resultCents, outcomes: results } },
        }));
        setStatus(success ? "Scenario saved to your paper workspace." : "Could not save this scenario.");
      }}>{saved ? "Update saved scenario" : "Save scenario"}</button>
      <Link href="/app/tools#saved-scenarios" className="event-text-link">View saved scenarios <ArrowUpRight size={16} aria-hidden="true" /></Link>
      {status && <p className="muted" role="status">{status}</p>}
    </div>
  </section>;
}

export function EventDetail({ event }: { event: EditorialEvent }) {
  const { journal, update } = useEventJournal();
  const [markets, setMarkets] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [probability, setProbability] = useState<string>();
  const followed = journal.followed.includes(event.slug);
  const sources = journal.sources[event.slug] ?? [];
  const notes = journal.notes[event.slug] ?? [];
  const forecast = journal.forecasts[event.slug];

  function addSource(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    const form = submission.currentTarget;
    const values = new FormData(form);
    const title = String(values.get("title") ?? "").trim();
    try {
      const url = new URL(String(values.get("url") ?? ""));
      if (!title || !["http:", "https:"].includes(url.protocol) || url.username || url.password) throw Error();
      if (sources.some((source) => source.url === url.href) || event.sources.some((source) => source.url === url.href)) {
        setFeedback("This source is already on the event page.");
        return;
      }
      const success = update((previous) => ({
        ...previous, sources: { ...previous.sources, [event.slug]: [...(previous.sources[event.slug] ?? []), { title, url: url.href, savedAt: Date.now() }] },
      }));
      setFeedback(success ? "Source saved to this browser." : "Could not save the source.");
      if (success) form.reset();
    } catch {
      setFeedback("Enter a title and a valid HTTP or HTTPS link.");
    }
  }

  function addNote(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    const form = submission.currentTarget;
    const note = String(new FormData(form).get("note") ?? "").trim();
    if (!note) return;
    const success = update((previous) => ({
      ...previous, notes: { ...previous.notes, [event.slug]: [...(previous.notes[event.slug] ?? []), note] },
    }));
    setFeedback(success ? "Note saved to this browser." : "Could not save the note.");
    if (success) form.reset();
  }

  return <main id="main" className="content-section event-detail">
    <Link className="event-text-link event-back" href="/"><ArrowLeft size={17} aria-hidden="true" /> Discover</Link>
    <section className="event-detail-hero" aria-labelledby="event-title">
      <Image src={event.cover} alt="" fill unoptimized loading="eager" />
      <div>
        <p className="topic-label">{[event.category, ...(event.secondary ?? []), event.topic].join(" · ")} <span aria-hidden="true">·</span> Demo event</p>
        <h1 id="event-title">{event.title}</h1>
        <p>{event.summary}</p>
      </div>
      <button className="button outline" type="button" aria-pressed={followed} onClick={() => {
        const success = update((previous) => ({ ...previous, followed: followed
          ? previous.followed.filter((slug) => slug !== event.slug) : [...previous.followed, event.slug] }));
        setFeedback(success ? (followed ? "Event unfollowed." : "Event added to Following.") : "Could not save your event list.");
      }}>{followed ? <BookmarkCheck size={18} aria-hidden="true" /> : <Bell size={18} aria-hidden="true" />} {followed ? "Following" : "Follow event"}</button>
    </section>

    <nav className="workspace-jump event-jump" aria-label="Event sections">
      <a href="#event-sources">Sources</a><a href="#event-markets">Markets</a><a href="#event-basket">Basket</a><a href="#event-journal">My journal</a>
    </nav>

    <p className="event-feedback" role="status">{feedback}</p>
    <div className="event-detail-grid">
      <div className="event-detail-main">
        <section id="event-sources" className="event-panel" aria-labelledby="event-sources-title">
          <div className="event-panel-heading"><h2 id="event-sources-title">Source desk</h2><Link2 size={20} aria-hidden="true" /></div>
          <p className="event-watch">{event.watch}</p>
          <div className="source-list">
            {event.sources.map((source) => <a href={source.url} key={source.url} target="_blank" rel="noreferrer">
              <span><small>{source.publisher} · Reference</small><strong>{source.title}</strong><span>{source.context}</span></span><ExternalLink size={16} aria-hidden="true" />
            </a>)}
            {sources.map((source) => <a href={source.url} key={source.url} target="_blank" rel="noreferrer">
              <span><small>{new URL(source.url).hostname} · Saved link{source.savedAt ? ` · ${new Date(source.savedAt).toLocaleDateString()}` : ""}</small><strong>{source.title}</strong></span><ExternalLink size={16} aria-hidden="true" />
            </a>)}
          </div>
          <details className="event-form">
            <summary>Add a source link</summary>
            <form onSubmit={addSource}>
              <label className="field">Title<input name="title" maxLength={120} required /></label>
              <label className="field">Article, X or Facebook URL<input name="url" type="url" maxLength={2048} placeholder="https://" required /></label>
              <button className="button dark" type="submit">Save source</button>
            </form>
          </details>
        </section>
        <section id="event-markets" className="event-panel" aria-labelledby="event-markets-title">
          <div className="event-panel-heading"><h2 id="event-markets-title">Market questions</h2><span className="mode-label">Illustrative</span></div>
          {event.markets.map((market) => <details className="event-market" key={market.question}>
            <summary><strong>{market.question}</strong><span className="event-ask">YES {market.yes}¢ <span>NO {market.no}¢</span></span></summary>
            <p>{market.rule}</p>
          </details>)}
          <button type="button" className="button outline" onClick={() => setMarkets(true)}>Check Kalshi markets <ArrowUpRight size={16} aria-hidden="true" /></button>
        </section>
        <section id="event-journal" className="event-panel" aria-labelledby="event-journal-title">
          <div className="event-panel-heading"><h2 id="event-journal-title">My journal</h2><span className="mode-label">Local</span></div>
          <form className="forecast-form" onSubmit={(submission) => {
            submission.preventDefault();
            const value = probability === undefined ? forecast : Number(probability);
            if (value === undefined || !Number.isInteger(value) || value < 0 || value > 100) return;
            const success = update((previous) => ({ ...previous, forecasts: { ...previous.forecasts, [event.slug]: value } }));
            setFeedback(success ? "Forecast saved to this browser." : "Could not save the forecast.");
          }}>
            <p>{event.markets[0].question}</p>
            <label className="field">Your YES probability (%)<input type="number" min="0" max="100" step="1" required
              value={probability ?? forecast ?? ""} onChange={(change) => setProbability(change.target.value)} /></label>
            <button className="button outline" type="submit">Save forecast</button>
          </form>
          {notes.length > 0 && <ul className="event-notes">{notes.map((note, index) => <li key={index}>{note}</li>)}</ul>}
          <form className="note-form" onSubmit={addNote}>
            <label className="field">Add a note<textarea name="note" maxLength={500} rows={3} required /></label>
            <button className="button outline" type="submit">Save note</button>
          </form>
        </section>
      </div>
      <aside><BasketPreview event={event} /></aside>
    </div>
    {markets && <MarketDialog initialQuery={event.search} eventSlug={event.slug} close={() => setMarkets(false)} />}
  </main>;
}
