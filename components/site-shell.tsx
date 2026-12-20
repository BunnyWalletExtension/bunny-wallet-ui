"use client";

import { createContext, useContext, useState, useEffect, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Compass, ChartNoAxesCombined, Layers3, Rabbit, Wallet, Vault, Search, X } from "lucide-react";
import { useLending } from "./live-lending";

const FeedContext = createContext({ search: "", setSearch: (_value: string) => {} });
export const useFeed = () => useContext(FeedContext);

function FeedSearch() {
  const { search, setSearch } = useFeed();
  const input = useRef<HTMLInputElement>(null);
  const [visible, setVisible] = useState(false);
  const placeholder = "Search news, posts and people";
  const expanded = visible || !!search;
  function open() {
    if (input.current?.offsetWidth) input.current.focus();
    else setVisible(true);
  }
  useEffect(() => {
    if (visible) input.current?.focus();
  }, [visible]);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (event.key !== "/" || event.altKey || event.ctrlKey || event.metaKey || document.querySelector("dialog[open]") ||
        (event.target instanceof HTMLElement && event.target.closest("input, textarea, select, [contenteditable]"))) return;
      event.preventDefault();
      open();
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  return <>
    <button className="search-trigger" aria-label={expanded ? "Close search" : "Search feed"}
      aria-expanded={expanded} aria-controls="feed-search" onClick={() => {
        if (expanded) {
          setSearch("");
          setVisible(false);
        } else open();
      }}>{expanded ? <X size={18} /> : <Search size={18} />}</button>
    <label id="feed-search" className="event-search feed-search" data-visible={expanded}>
    <Search size={17} aria-hidden="true" />
    <input ref={input} type="search" aria-label={placeholder} placeholder={placeholder}
      value={search} onChange={e => { setSearch(e.target.value); window.scrollTo({ top: 0, behavior: "instant" }); }} />
    <kbd aria-hidden="true">/</kbd>
  </label></>;
}

export function SiteShell({ children }: { children: ReactNode }) {
  const [search, setSearch] = useState("");
  const { address, openWallet } = useLending();
  const path = usePathname();
  const page = path === "/trader-studio" ? "studio" : path === "/vault" ? "vault" : path === "/app" ? "portfolio" : "discover";
  const searchable = path === "/";
  useEffect(() => {
    if (!searchable) setSearch("");
  }, [searchable]);
  return <FeedContext.Provider value={{ search, setSearch }}><div className="site-shell" data-page={page}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className={searchable ? "site-header searchable" : "site-header"} id="top">
      <Link className="wordmark" href="/" aria-label="BunnyWallet home">
        <span className="brand-mark"><Rabbit size={25} strokeWidth={1.8} aria-hidden="true" /></span>BunnyWallet
      </Link>
      {searchable && <FeedSearch />}
      <nav className="main-nav" aria-label="Main navigation">
        <Link href="/" aria-current={page === "discover" ? "page" : undefined}><Compass size={16} aria-hidden="true" /> Discover</Link>
        <Link href="/app" aria-current={page === "portfolio" ? "page" : undefined}><Layers3 size={16} aria-hidden="true" /> Portfolio</Link>
        {process.env.NEXT_PUBLIC_STUDIO === "1" && <Link href="/trader-studio" aria-current={page === "studio" ? "page" : undefined}><ChartNoAxesCombined size={17} aria-hidden="true" /> Trader Studio</Link>}
        <Link href="/vault" aria-current={page === "vault" ? "page" : undefined}><Vault size={17} aria-hidden="true" /> Vault</Link>
      </nav>
      <button type="button" className="button header-action" onClick={openWallet} aria-haspopup="dialog">
        {address ? address.slice(0,4)+"…"+address.slice(-4) : "Connect wallet"} <Wallet size={16} aria-hidden="true" />
      </button>
    </header>
    {children}
    <footer className="site-footer">
      <Link className="wordmark" href="/"><span className="brand-mark"><Rabbit size={23} strokeWidth={1.8} aria-hidden="true" /></span>BunnyWallet</Link>
      <a href="#top">Back to top <ArrowUpRight size={15} aria-hidden="true" /></a>
    </footer>
  </div></FeedContext.Provider>;
}
