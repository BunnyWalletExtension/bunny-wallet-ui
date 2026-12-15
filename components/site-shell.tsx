"use client";

import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Compass, Layers3, Rabbit, Wallet, ChartNoAxesCombined, Search } from "lucide-react";
import { defaults, type Filters } from "../lib/discover";
import { MarketDialog } from "./dialogs";
import { useLending } from "./live-lending";

const FeedContext = createContext({ filters: defaults, change: (_patch: Partial<Filters>) => {} });
export const useFeed = () => useContext(FeedContext);

function FeedSearch() {
  const { filters, change } = useFeed();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open]") ||
        (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]"))) return;
      event.preventDefault();
      input.current?.focus();
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  return <label className="event-search feed-search">
    <Search size={17} aria-hidden="true" />
    <input ref={input} type="search" aria-label="Search events and posts" placeholder="Search events and posts"
      value={filters.search} onChange={e => change({ search: e.target.value })} />
    <kbd aria-hidden="true">/</kbd>
  </label>;
}

export function SiteShell({ children }: { children: ReactNode }) {
  const [filters, setFilters] = useState(defaults);
  const change = (patch: Partial<Filters>) => setFilters(prev => ({ ...prev, ...patch }));
  const [markets, setMarkets] = useState(false);
  const { address, openWallet } = useLending();
  const path = usePathname();
  const page = path === "/app" ? "portfolio" : "discover";
  return <FeedContext.Provider value={{ filters, change }}><div className="site-shell" data-page={page}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className={path === "/" ? "site-header searchable" : "site-header"} id="top">
      <Link className="wordmark" href="/" aria-label="BunnyWallet home">
        <span className="brand-mark"><Rabbit size={25} strokeWidth={1.8} aria-hidden="true" /></span>BunnyWallet
      </Link>
      {path === "/" && <FeedSearch />}
      <nav className="main-nav" aria-label="Main navigation">
        <Link href="/" aria-current={page === "discover" ? "page" : undefined}><Compass size={16} aria-hidden="true" /> Discover</Link>
        <Link href="/app" aria-current={page === "portfolio" ? "page" : undefined}><Layers3 size={16} aria-hidden="true" /> Portfolio</Link>
        <button type="button" onClick={() => setMarkets(true)}><ChartNoAxesCombined size={17} aria-hidden="true" /> Markets</button>
      </nav>
      {address ? <Link href="/app#lending" className="button header-action">
        {address.slice(0, 4)}…{address.slice(-4)} <Wallet size={16} aria-hidden="true" />
      </Link> : <button type="button" className="button header-action" onClick={openWallet}>
        Connect wallet <Wallet size={16} aria-hidden="true" />
      </button>}
    </header>
    {children}
    <footer className="site-footer">
      <Link className="wordmark" href="/"><span className="brand-mark"><Rabbit size={23} strokeWidth={1.8} aria-hidden="true" /></span>BunnyWallet</Link>
      <a href="#top">Back to top <ArrowUpRight size={15} aria-hidden="true" /></a>
    </footer>
    {markets && <MarketDialog close={() => setMarkets(false)} />}
  </div></FeedContext.Provider>;
}
