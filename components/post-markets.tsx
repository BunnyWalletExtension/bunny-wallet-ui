"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import type { RelatedMarket, RelatedMarketResults } from "../lib/related-markets";
import { readPaperLedger, savePaperLedger, subscribePaperLedger } from "../lib/paper-ledger";
import { usd } from "../lib/strategies";
import { Modal } from "./dialogs";

type Side = "YES" | "NO";

function PaperOrder({ market, side }: { market: RelatedMarket; side: Side }) {
  const [quantity, setQuantity] = useState("1");
  const [cash, setCash] = useState<number>();
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  const writing = useRef(false);
  const count = Number(quantity);
  const validQuantity = Number.isSafeInteger(count) && count > 0 && count <= 10000;
  const price = side === "YES" ? market.yes : market.no;
  const cost = validQuantity && price !== null ? Math.ceil(Math.round(price * 1_000_000) * count / 10_000) : null;

  useEffect(() => {
    function sync() {
      try { setCash(readPaperLedger().cash); }
      catch { setStatus("Could not open the saved paper portfolio."); }
    }
    sync();
    return subscribePaperLedger(sync);
  }, []);

  return <form className="post-order form-panel" onSubmit={async (submission) => {
    submission.preventDefault();
    if (writing.current || cost === null || cost <= 0) return;
    if (Date.parse(market.closeAt) <= Date.now()) { setStatus("This market has closed. Refresh the matches."); return; }
    writing.current = true;
    setPending(true);
    try {
      const id = crypto.randomUUID();
      await savePaperLedger((ledger) => {
        if (ledger.cash < cost) throw new Error("Insufficient paper balance.");
        return { ...ledger, cash: ledger.cash - cost, marketPositions: [...(ledger.marketPositions ?? []), {
          id, ticker: market.ticker, side, quantity: count, costCents: cost, title: market.title, closeAt: market.closeAt,
        }] };
      });
      setStatus("Paper fill added to Portfolio.");
    } catch (problem) {
      setStatus(problem instanceof Error ? problem.message : "Could not save the paper fill.");
    } finally {
      writing.current = false;
      setPending(false);
    }
  }}>
    <h3>Paper order · {side}</h3>
    <label className="field">Number of contracts
      <input value={quantity} onChange={(change) => setQuantity(change.target.value)} type="number" min="1" max="10000" step="1" required />
    </label>
    <p className="muted">{cost === null ? "—" : usd(cost)} estimated cost · {cash === undefined ? "—" : usd(cash)} paper balance. Uses the displayed ask and excludes fees.</p>
    <button type="submit" className="button dark" disabled={pending || cost === null || cash === undefined || cost > cash}>Confirm paper buy</button>
    {status && <p role="status">{status} <Link href="/app#portfolio" className="event-text-link">Open Portfolio <ArrowUpRight size={15} aria-hidden="true" /></Link></p>}
  </form>;
}

export function PostMarkets({ event, text, close }: { event: string; text: string; close: () => void }) {
  const [result, setResult] = useState<RelatedMarketResults>();
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const [selected, setSelected] = useState<{ market: RelatedMarket; side: Side }>();
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/related-markets", {
      method: "POST", signal: request.signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ event, text }),
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load related markets.");
      if (!request.signal.aborted) setResult(data);
    }).catch((problem) => {
      if (!request.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load related markets.");
    });
    return () => request.abort();
  }, [event, text, revision]);

  return <Modal title="Related markets" close={close}>
    <p className="modal-intro">{text}</p>
    <div className="post-match-tools">
      <Link href="/app#risk-builder" className="event-text-link" onClick={close}>Build a risk-based paper portfolio <ArrowUpRight size={15} aria-hidden="true" /></Link>
      <button type="button" className="button plain" disabled={!error && !result} onClick={() => {
        setError(""); setResult(undefined); setSelected(undefined); setRevision(revision + 1);
      }}>Refresh matches</button>
    </div>
    {!result && !error && <p className="muted" role="status">Looking for open Kalshi markets…</p>}
    {error && <p className="error" role="alert">{error}</p>}
    {result && <>
      <p className="muted">{result.method === "llm" ? "AI-ranked Kalshi matches" : "Kalshi matches by shared terms"} · Paper orders</p>
      {result.markets.length === 0 && <p className="muted">No matching open markets were found in the catalog checked.</p>}
      <div className="allocation-list">
        {result.markets.map((market) => <article key={market.ticker} className="related-market">
          <h3>{market.title}</h3>
          <p className="muted">{market.ticker} · Closes {new Date(market.closeAt).toLocaleString()}</p>
          <p className="muted">{market.reason}</p>
          <div className="related-market-actions">
            {(["YES", "NO"] as const).map((side) => {
              const ask = side === "YES" ? market.yes : market.no;
              return <button type="button" className="button outline" key={side} disabled={ask === null}
                aria-pressed={selected?.market.ticker === market.ticker && selected.side === side}
                onClick={() => setSelected({ market, side })}>{side} · {ask === null ? "No ask" : `${Number((ask * 100).toFixed(2))}¢`}</button>;
            })}
          </div>
          {selected?.market.ticker === market.ticker && <PaperOrder key={selected.side} market={market} side={selected.side} />}
        </article>)}
      </div>
    </>}
  </Modal>;
}
