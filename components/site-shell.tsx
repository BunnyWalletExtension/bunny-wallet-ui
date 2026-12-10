"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowUpRight, Rabbit, Wallet } from "lucide-react";
import { MarketDialog } from "./dialogs";
import { useLending } from "./live-lending";

export function SiteShell({ children }: { children: ReactNode }) {
  const [markets, setMarkets] = useState(false);
  const { address, openWallet } = useLending();
  const page = usePathname() === "/lending" ? "lending" : "overview";
  return <div className="site-shell" data-page={page}>
    <a className="skip-link" href="#main">Skip to content</a>
    <header className="site-header" id="top">
      <Link className="wordmark" href="/" aria-label="BunnyWallet home">
        <span className="brand-mark"><Rabbit size={25} strokeWidth={1.8} aria-hidden="true" /></span>BunnyWallet
      </Link>
      <nav className="main-nav" aria-label="Main navigation">
        <Link href="/app" aria-current={page === "overview" ? "page" : undefined}>Overview</Link>
        <Link href="/app#vault">Vault</Link>
        <button type="button" onClick={() => setMarkets(true)}>Markets</button>
        <Link href="/lending" aria-current={page === "lending" ? "page" : undefined}>Lending</Link>
        <Link href="/app#portfolio">Portfolio</Link>
      </nav>
      {address ? <Link href={page === "lending" ? "#lend-workspace" : "#lending"} className="button header-action">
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
  </div>;
}
