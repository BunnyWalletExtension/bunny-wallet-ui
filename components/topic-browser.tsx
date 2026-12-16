"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Landmark, Layers3, LayoutGrid, Trophy, Bitcoin, Banknote, ChartSpline, Cpu, Music, CloudSun,
  Globe, Gamepad2, Clapperboard, Orbit, ChevronDown, Newspaper, Check } from "lucide-react";
import type { Topic } from "../lib/news";
import { eventCategories } from "../lib/events";

const icons = { Politics: Landmark, Sports: Trophy, Crypto: Bitcoin, Economy: Banknote, Finance: ChartSpline,
  Technology: Cpu, Culture: Music, Weather: CloudSun, Geopolitics: Globe, Esports: Gamepad2, Entertainment: Clapperboard, Science: Orbit };

export function TopicBrowser({ topics, toggle, reset, openSources }: {
  topics: Topic[]; toggle: (topic: Topic) => void; reset: () => void; openSources: () => void;
}) {
  const [allTopics, setAllTopics] = useState(false);

  return (
    <nav className="topic-browser" aria-label="Explore topics">
      <h2>Topics{topics.length > 0 && <span className="selection-count">{topics.length}</span>}</h2>
      <div id="topics" className="category-strip" data-open={allTopics} role="group" aria-label="Filter news by topic">
        <button aria-pressed={!topics.length} onClick={reset}><LayoutGrid size={16} aria-hidden="true" />All topics</button>
        {eventCategories.map(item => {
          const selected = topics.includes(item);
          const Icon = selected ? Check : icons[item];
          return <button key={item} aria-pressed={selected} onClick={() => toggle(item)}>
            <Icon size={17} aria-hidden="true" />{item}
          </button>;
        })}
        <Link href="/app/tools#baskets"><Layers3 size={16} aria-hidden="true" />Basket Studio <ArrowUpRight size={14} aria-hidden="true" /></Link>
      </div>
      <button className="more-topics" aria-label={allTopics ? "Collapse topics" : "Expand topics"}
        aria-expanded={allTopics} aria-controls="topics" onClick={() => setAllTopics(!allTopics)}>
        <ChevronDown size={18} />
      </button>
      <button className="mobile-trends" onClick={openSources} aria-label="News sources" aria-haspopup="dialog">
        <Newspaper size={19} />
      </button>
    </nav>
  );
}
