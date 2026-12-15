"use client";

import { useState, type FormEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Bell, Bookmark, Compass, ExternalLink, Heart, Landmark, Layers3, MessageCircle, LayoutGrid, Trophy, Bitcoin, Banknote, ChartSpline, Cpu, Music, CloudSun, Plus, SlidersHorizontal, Globe, Gamepad2, Clapperboard, Orbit, ChevronDown, ArrowDownWideNarrow, X, SearchX } from "lucide-react";
import { useFeed } from "./site-shell";
import { Modal } from "./dialogs";
import { Spotlight } from "./spotlight";
import { defaults, filterStories, orders, type Filters, type Story } from "../lib/discover";
import { PostMarkets } from "./post-markets";
import { eventCategories, events, matchesCategory } from "../lib/events";
import { useEventJournal } from "./use-event-journal";

const views = [
  { name: "For you", icon: Compass },
  { name: "Following", icon: Bell },
  { name: "Saved", icon: Bookmark },
] as const;

const icons = { Politics: Landmark, Sports: Trophy, Crypto: Bitcoin, Economy: Banknote, Finance: ChartSpline,
  Technology: Cpu, Culture: Music, Weather: CloudSun, Geopolitics: Globe, Esports: Gamepad2, Entertainment: Clapperboard, Science: Orbit };
const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

function Post({ post, event, volume }: Story) {
  const local = Boolean(post.createdAt);
  const source = local ? post.url : event.sources[0]?.url;
  const Icon = icons[event.category];
  const { journal, update } = useEventJournal();
  const [open, setOpen] = useState(false);
  const [showMarkets, setShowMarkets] = useState(false);
  const [feedback, setFeedback] = useState("");
  const liked = Boolean(journal.likedPosts[post.id]);
  const saved = Boolean(journal.savedPosts[post.id]);
  const followed = journal.followed.includes(event.slug);
  const replies = journal.replies[post.id] ?? [];

  function toggle(key: "likedPosts" | "savedPosts") {
    const success = update((previous) => ({
      ...previous,
      [key]: { ...previous[key], [post.id]: !previous[key][post.id] },
    }));
    if (!success) setFeedback("Could not save this change.");
  }

  function reply(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    const form = submission.currentTarget;
    const text = String(new FormData(form).get("reply") ?? "").trim();
    if (!text) return;
    const success = update((previous) => ({
      ...previous,
      replies: { ...previous.replies, [post.id]: [...(previous.replies[post.id] ?? []), text] },
    }));
    setFeedback(success ? "Reply added to your local feed." : "Could not save your reply.");
    if (success) form.reset();
  }

  return <article className="social-post" aria-labelledby={`${post.id}-title`}>
    <header className="story-cover">
      <Link href={`/events/${event.slug}`} aria-label={event.title}>
        <Image src={event.cover} alt="" fill unoptimized />
      </Link>
      <span><Icon size={14} aria-hidden="true" />{[event.category, ...(event.secondary ?? [])].join(" · ")}</span>
      <button aria-pressed={saved} aria-label={`${saved ? "Unsave" : "Save"} ${event.title}`} onClick={() => toggle("savedPosts")}>
        <Bookmark size={18} fill={saved ? "currentColor" : "none"} />
      </button>
    </header>
    <div className="story-body">
      <div className="story-meta">
        {local ? <span>You · <time dateTime={new Date(post.createdAt!).toISOString()}>{new Date(post.createdAt!).toLocaleDateString()}</time></span>
          : <span>{event.topic} · {compact.format(volume)} vol. · Demo</span>}
        <button className="post-follow" type="button" aria-pressed={followed} aria-label={`${followed ? "Unfollow" : "Follow"} ${event.title}`}
        onClick={() => {
          const success = update((previous) => ({
            ...previous,
            followed: previous.followed.includes(event.slug)
              ? previous.followed.filter((slug) => slug !== event.slug) : [...previous.followed, event.slug],
          }));
          if (!success) setFeedback("Could not update your followed events.");
        }}><Bell size={15} aria-hidden="true" /> {followed ? "Following" : "Follow"}</button>
      </div>
      <h2 id={`${post.id}-title`}><Link href={`/events/${event.slug}`}>{event.markets[0].question} <ArrowUpRight size={18} aria-hidden="true" /></Link></h2>
      <button className="post-text post-text-button" type="button" onClick={() => setShowMarkets(true)}>{post.text}</button>
      {source && <a className="post-source" href={source} target="_blank" rel="noreferrer">
        <ExternalLink size={15} aria-hidden="true" /> {new URL(source).hostname}
      </a>}
    </div>
    <footer className="post-actions">
      <button type="button" onClick={() => setShowMarkets(true)}><Layers3 size={17} aria-hidden="true" />Related markets</button>
      <button type="button" aria-pressed={liked} onClick={() => toggle("likedPosts")}><Heart size={17} aria-hidden="true" />{liked ? "Liked" : "Like"}</button>
      <button type="button" aria-expanded={open} aria-controls={open ? `${post.id}-replies` : undefined}
        onClick={() => setOpen(!open)}><MessageCircle size={17} aria-hidden="true" />{replies.length ? `${replies.length} ${replies.length === 1 ? "reply" : "replies"}` : "Reply"}</button>
    </footer>
    {open && <div className="post-replies" id={`${post.id}-replies`}>
      {replies.length > 0 && <ul>{replies.map((item, index) => <li key={index}><strong>You</strong><p>{item}</p></li>)}</ul>}
      <form onSubmit={reply}>
        <label className="field">Write a reply<textarea name="reply" rows={2} maxLength={400} required /></label>
        <button className="button outline" type="submit">Reply</button>
      </form>
    </div>}
    {feedback && <p className="muted post-feedback" role="status">{feedback}</p>}
    {showMarkets && <PostMarkets event={event.slug} text={post.text} close={() => setShowMarkets(false)} />}
  </article>;
}

function Composer({ close }: { close: () => void }) {
  const { update } = useEventJournal();
  const { filters, change } = useFeed();
  const [text, setText] = useState("");
  const [feedback, setFeedback] = useState("");
  const [sourceOpen, setSourceOpen] = useState(false);
  const currentEvent = filters.category && events.find(e => matchesCategory(e, filters.category) &&
    (!filters.topic || e.topic === filters.topic));
  function publish(submission: FormEvent<HTMLFormElement>) {
    submission.preventDefault();
    const form = submission.currentTarget;
    const data = new FormData(form);
    const body = text.trim();
    const event = String(data.get("event") ?? "");
    if (!body || !events.some(({ slug }) => slug === event)) return;
    const source = String(data.get("source") ?? "").trim();
    let url: string | undefined;
    if (source) {
      try {
        const parsed = new URL(source);
        if (!["http:", "https:"].includes(parsed.protocol) || parsed.username || parsed.password) throw Error();
        url = parsed.href;
      } catch {
        setFeedback("Enter an HTTP or HTTPS source link.");
        return;
      }
    }
    const post = { id: crypto.randomUUID(), event, text: body, url, createdAt: Date.now() };
    const success = update((previous) => ({ ...previous, posts: [...previous.posts, post] }));
    setFeedback(success ? "Post added to your local feed." : "Could not save your post.");
    if (success) {
      form.reset();
      setText("");
      change({ ...defaults, order: "Newest posts" });
      close();
    }
  }

  return <Modal title="New post" close={close}>
      <p className="modal-intro">Your posts and replies are saved in this browser.</p>
      <form className="post-composer" onSubmit={publish}>
        <label className="field"><span className="visually-hidden">Write a post</span>
          <textarea placeholder="What are you following?" value={text} onChange={(change) => setText(change.target.value)}
            maxLength={600} rows={3} required />
        </label>
        <div className="composer-controls">
          <label className="field"><span className="visually-hidden">Event for your post</span><select name="event" required defaultValue={currentEvent ? currentEvent.slug : ""}>
            <option value="" disabled>Link an event</option>
            {eventCategories.filter(c => events.some(e => e.category === c)).map(category => <optgroup label={category} key={category}>
              {events.filter(e => e.category === category).map(({ slug, title }) => <option value={slug} key={slug}>{title}</option>)}
            </optgroup>)}
          </select></label>
          <button className="button outline" type="button" aria-expanded={sourceOpen} onClick={() => setSourceOpen(!sourceOpen)}>Add source</button>
          <button className="button dark" type="submit" disabled={!text.trim()}>Post</button>
        </div>
        {sourceOpen && <label className="field">Source URL<input name="source" type="url" maxLength={2048} placeholder="https://" /></label>}
        {feedback && <p className="muted" role="status">{feedback}</p>}
      </form>

  </Modal>;
}

const toggles = [
  ["hideSports", "Hide sports"], ["hideCrypto", "Hide crypto"], ["sourcesOnly", "With a source link"],
] as const;

export function Discover() {
  const { journal } = useEventJournal();
  const { filters, change } = useFeed();
  const [writing, setWriting] = useState(false);
  const [allTopics, setAllTopics] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const { category, view, topic, search, order } = filters;
  const matching = filterStories(filters, journal);
  const topics = events.filter(e => category && matchesCategory(e, category)).map(e => e.topic);
  const active = toggles.filter(([key]) => filters[key]).length;
  const filtered = Boolean(category || active || search.trim() || view !== "For you");

  function choose(category: string) {
    setAllTopics(false);
    change({ category, topic: "", ...(category === "Sports" && { hideSports: false }),
      ...(category === "Crypto" && { hideCrypto: false }) });
  }

  return <main id="main" className="content-section discovery">
    <div className="topic-browser">
    <div id="topics" className="category-strip" data-open={allTopics} role="group" aria-label="Filter posts by topic">
      <button aria-pressed={!category} onClick={() => choose("")}><LayoutGrid size={16} aria-hidden="true" />All topics</button>
      {eventCategories.map(item => {
        const Icon = icons[item];
        return <button key={item} aria-pressed={category === item} onClick={e => {
          choose(item);
          const button = e.currentTarget;
          requestAnimationFrame(() => button.scrollIntoView({ block: "nearest", inline: "nearest" }));
        }}><Icon size={17} aria-hidden="true" />{item}</button>;
      })}
      <Link href="/app#baskets"><Layers3 size={16} aria-hidden="true" />Basket Studio <ArrowUpRight size={14} aria-hidden="true" /></Link>
    </div>
    <button className="more-topics" aria-label={allTopics ? "Collapse topics" : "Expand topics"}
      aria-expanded={allTopics} aria-controls="topics" onClick={() => setAllTopics(!allTopics)}>
      <ChevronDown size={18} />
    </button>
    </div>

    {!filtered && <Spotlight />}
    <section aria-labelledby="feed-title">
      <div className="feed-bar">
        <h1 id="feed-title">{category || "Event feed"}</h1>
        <div className="feed-tabs" role="group" aria-label="Feed views">
          {views.map(({ name, icon: Icon }) => <button key={name} aria-pressed={view === name} onClick={() => change({ view: name })}>
            <Icon size={16} aria-hidden="true" />{name}
          </button>)}
        </div>
        <div className="feed-controls">
          <label className="sort-order"><ArrowDownWideNarrow size={17} aria-hidden="true" />
            <select aria-label="Sort posts" value={order} onChange={e => change({ order: e.target.value as Filters["order"] })}>
              {orders.map(value => <option key={value}>{value}</option>)}
            </select><ChevronDown size={14} aria-hidden="true" />
          </label>
          <button aria-expanded={expanded} aria-controls="feed-options" onClick={() => setExpanded(!expanded)}>
            <SlidersHorizontal size={16} aria-hidden="true" />Filters{active > 0 && " (" + active + ")"}
          </button>
        </div>
        <button className="button dark create-post" onClick={() => setWriting(true)}><Plus size={18} aria-hidden="true" />New post</button>
      </div>
      <div id="feed-options" hidden={!expanded} className="feed-options">
        {toggles.map(([key, label]) => <label key={key}>
          <input type="checkbox" checked={filters[key]} onChange={e => {
            const clearCategory = key === "hideSports" && category === "Sports" || key === "hideCrypto" && category === "Crypto";
            change({ [key]: e.target.checked, ...(clearCategory && { category: "", topic: "" }) });
          }} />{label}
        </label>)}
      </div>
      {filtered && <div className="filter-summary">
        {topics.length > 1 && <div role="group" aria-label="Subtopic">
          {["", ...topics].map(t => <button key={t} aria-pressed={topic === t} onClick={() => change({ topic: t })}>{t || "All"}</button>)}
        </div>}
        <span role="status">{matching.length} {matching.length === 1 ? "post" : "posts"}</span>
        <button onClick={() => change(defaults)}><X size={15} aria-hidden="true" />Clear all</button>
      </div>}

      <div className="feed-posts">
        {matching.map(item => <Post key={item.post.id} {...item} />)}
        {!matching.length && <div className="event-empty">
          <SearchX size={26} aria-hidden="true" />
          <p>{search.trim() || category || active ? "No posts match your filters."
            : view === "Following" ? "Follow an event to see its posts here." : "Save a post to come back to it later."}</p>
          <button className="button outline" onClick={() => change(defaults)}>Show all posts</button>
        </div>}
      </div>
    </section>
    {writing && <Composer close={() => setWriting(false)} />}
  </main>;
}
