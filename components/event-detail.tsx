"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Bell, BookmarkCheck, ExternalLink, Link2 } from "lucide-react";
import type { EditorialEvent } from "../lib/events";
import { useEventJournal } from "./use-event-journal";

export function EventDetail({ event }: { event: EditorialEvent }) {
  const { journal, update } = useEventJournal();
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
      <a href="#event-sources">Sources</a><a href="#event-markets">Markets</a><a href="#event-journal">My journal</a>
    </nav>

    <p className="event-feedback" role="status">{feedback}</p>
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
  </main>;
}
