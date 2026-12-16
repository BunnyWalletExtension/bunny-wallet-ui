"use client";

import { useEffect, useState } from "react";
import { MarketDialog } from "./dialogs";
import { DemoPortfolio } from "./kalshi-demo";
import { PnlHistory } from "./pnl-history";
import { readPaperLedger, subscribePaperLedger } from "../lib/paper-ledger";
import { portfolioSummary, type Bid } from "../lib/portfolio";
import { demoPortfolio } from "../lib/portfolio-demo";
import { STARTING_BALANCE, type Ledger } from "../lib/strategies";
import { ClosedPositions, OpenPositions, Pnl, TradeDetail, percent } from "./portfolio-positions";

export function Portfolio() {
  const [selected, select] = useState<string>();
  const [demo, setDemo] = useState<ReturnType<typeof demoPortfolio>>();
  const [browse, setBrowse] = useState(false);
  const [kalshi, setKalshi] = useState(false);
  const [paper, setPaper] = useState(false);
  const [saved, setLedger] = useState<Ledger>();
  const [error, setError] = useState(false);
  const [quotes, setBids] = useState<Map<string, Bid>>();

  useEffect(() => {
    setDemo(demoPortfolio(Date.now()));
    const selectTab = () => {
      setKalshi(window.location.hash === "#kalshi-demo");
      setPaper(window.location.hash === "#portfolio");
    };
    selectTab();
    window.addEventListener("hashchange",selectTab);
    function sync() {
      try {
        setLedger(readPaperLedger());
        setError(false);
      } catch {
        setError(true);
      }
    }
    sync();
    const unsubscribe = subscribePaperLedger(sync);
    return () => { unsubscribe(); window.removeEventListener("hashchange",selectTab); };
  }, []);

  useEffect(() => {
    setBids(undefined);
    if (!paper || error) return;
    const tickers = new Set(saved?.marketPositions?.filter(p => !p.result).map(p => p.ticker));
    if (!tickers.size) return;
    const controller = new AbortController();
    let timer: number;
    async function refresh() {
      const next = new Map<string, Bid>();
      await Promise.all(Array.from(tickers, async ticker => {
        try {
          const response = await fetch("/api/market-detail?ticker=" + encodeURIComponent(ticker), {
            signal: controller.signal, cache: "no-store",
          });
          if (response.ok) next.set(ticker, await response.json());
        } catch {
          // Leave unquoted positions unpriced until the next refresh.
        }
      }));
      if (controller.signal.aborted) return;
      setBids(next);
      timer = window.setTimeout(refresh, 30_000);
    }
    void refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [saved, paper, error]);

  const ledger = paper ? (error ? undefined : saved) : demo?.ledger;
  const bids = paper ? quotes : demo?.bids;
  const summary = ledger ? portfolioSummary(ledger, bids ?? new Map()) : null;
  const funded = STARTING_BALANCE + (ledger?.vault?.transfers ?? []).reduce(
    (sum, transfer) => transfer.action === "topup" ? sum + transfer.amount : sum, 0);
  const settled = ledger?.marketPositions?.filter(order => order.result) ?? [];
  const wins = settled.filter(order => order.result === order.side).length;
  const active = selected && (summary?.rows.find(row => row.id === selected) ?? summary?.closed.find(row => row.id === selected));
  function tab(hash: string) {
    window.history.replaceState(null, "", window.location.pathname + window.location.search + hash);
    setKalshi(hash === "#kalshi-demo");
    setPaper(hash === "#portfolio");
  }
  return <main id="main" className="portfolio-view">
    <div className="portfolio-heading">
      <h1>Portfolio</h1>
      <div className="pnl-toggle" role="group" aria-label="Portfolio data">
        <button type="button" aria-pressed={!paper && !kalshi} onClick={() => tab("")}>Sample</button>
        <button type="button" aria-pressed={paper && !kalshi} onClick={() => tab("#portfolio")}>My paper trades</button>
        <button type="button" aria-pressed={kalshi} onClick={() => tab("#kalshi-demo")}>Kalshi Demo</button>
      </div>
    </div>
    {kalshi ? <>
      <button className="button dark demo-browse" onClick={()=>setBrowse(true)}>Browse Kalshi Demo markets</button>
      <DemoPortfolio />
      {browse && <MarketDialog close={()=>setBrowse(false)} />}
    </> : !summary || !ledger ? error ? <p role="alert">Could not read your paper portfolio.</p> : <p role="status">Loading portfolio…</p> :
      <div className="portfolio-grid">
        <section id="performance" className="portfolio-total trade-panel" aria-labelledby="total-label">
          <h2 id="total-label">Total P&amp;L · {paper ? "Paper" : "Demo data"}</h2>
          <div className="portfolio-return">
            <Pnl cents={summary.total} />
            {summary.total !== null && <span data-sign={Math.sign(summary.total)} title="Return on funded capital">{percent.format(summary.total / funded)}</span>}
          </div>
          <div className="portfolio-split">
            <span>Realized <Pnl cents={summary.realized} /></span>
            <span>Unrealized <Pnl cents={summary.total === null ? null : summary.total - summary.realized} /></span>
            <span>Market win rate <strong>{settled.length ? (wins / settled.length * 100).toFixed(1) + "%" : "—"}</strong>
              {settled.length > 0 && <span className="win-meter" aria-hidden="true" style={{ background: `conic-gradient(var(--positive) ${wins / settled.length * 100}%, var(--rule) 0)` }} />}
            </span>
          </div>
          {summary.total === null && <p role="status">{bids ? "Some prices unavailable" : "Updating prices…"}</p>}
          <PnlHistory ledger={ledger} />
        </section>
        <OpenPositions rows={summary.rows} select={select} loading={!bids} />
        <ClosedPositions key={paper ? "paper" : "demo"} rows={summary.closed} select={select} />
        {active && <TradeDetail position={active} demo={!paper} close={() => select(undefined)} />}
      </div>}
  </main>;
}
