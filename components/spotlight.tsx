"use client";

import Image from "next/image";
import Link from "next/link";
import { useId, useState } from "react";
import { ArrowUpRight, ChevronLeft, ChevronRight, TrendingUp, Zap } from "lucide-react";
import { stories, type Story } from "../lib/discover";

const slides = [
  ["us-budget", "Will the US government shut down?"],
  ["lunar-flight", "When will crews return to the Moon?"],
  ["atlantic-storms", "How busy will hurricane season be?"],
  ["music-charts", "Who will top the Hot 100?"],
];

const movers = stories.slice().sort((a, b) => Math.abs(b.change) - Math.abs(a.change)).slice(0, 4);

function Sparkline({ prices }: Story) {
  const id = useId();
  const low = Math.min(...prices);
  const range = Math.max(1, Math.max(...prices) - low);
  const points = prices.map((price, i) => `${i * 98 / (prices.length - 1)},${31 - (price - low) * 26 / range}`).join(" ");
  return <svg className="spark" viewBox="0 0 100 38" aria-hidden="true">
    <defs><linearGradient id={id} x2="0" y2="1">
      <stop stopColor="currentColor" stopOpacity=".26" />
      <stop offset="1" stopColor="currentColor" stopOpacity="0" />
    </linearGradient></defs>
    <polygon points={`0,38 ${points} 98,38`} fill={`url(#${id})`} />
    <polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" pathLength="1" />
  </svg>;
}

export function Spotlight() {
  const heading = useId();
  const [index, setIndex] = useState(0);
  const [slug, headline] = slides[index];
  const { event } = stories.find(s => s.event.slug === slug)!;
  return <div className="highlights">
    <section className="spotlight" aria-label="Featured events" aria-roledescription="carousel">
      <Image key={slug} src={event.cover} alt="" fill unoptimized loading="eager" fetchPriority="high" />
      <div className="slide-copy" key={headline} aria-live="polite">
        <div className="slide-meta"><span><Zap size={14} fill="currentColor" aria-hidden="true" /> Featured</span>{event.category}</div>
        <h2>{headline}</h2>
        <Link className="button" href={`/events/${slug}`}>Explore event <ArrowUpRight size={16} aria-hidden="true" /></Link>
      </div>
      <div className="slider-controls">
        <button aria-label="Previous event" onClick={() => setIndex((index + slides.length - 1) % slides.length)}><ChevronLeft size={18} /></button>
        <button aria-label="Next event" onClick={() => setIndex((index + 1) % slides.length)}><ChevronRight size={18} /></button>
      </div>
    </section>
    <section className="movers" aria-labelledby={heading}>
      <header><TrendingUp size={21} aria-hidden="true" /><h2 id={heading}>Top movers</h2><span>24h · Demo</span>
      </header>
      {movers.map(story => {
        const { event, change } = story;
        return <Link key={event.slug} href={`/events/${event.slug}`} className="mover" data-up={change > 0}>
          <Image src={event.cover} width={44} height={44} alt="" unoptimized />
          <span><strong>{event.title}</strong><small>{event.category}</small></span>
          <Sparkline {...story} />
          <span className="quote"><strong><span className="visually-hidden">YES ask </span>{event.markets[0].yes}¢</strong>
            <small>{change > 0 ? "+" : "−"}{Math.abs(change)}¢</small>
          </span>
        </Link>;
      })}
    </section>
    <p className="demo-note">Profiles are fictional. Posts, replies and practice picks are saved in this browser.</p>
  </div>;
}
