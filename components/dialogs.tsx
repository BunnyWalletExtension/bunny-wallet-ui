"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, RefreshCw, X } from "lucide-react";
import {
  budgetCents, MINIMUM, scenarioValue, simulateAllocation, usd,
  type Strategy,
} from "../lib/strategies";

export function Modal({ title, close, children }: {
  title: string; close: () => void; children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return (
    <dialog ref={dialog} className="modal" aria-labelledby="modal-title"
      onCancel={(event) => { event.preventDefault(); close(); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}>
      <div className="modal-header">
        <h2 id="modal-title">{title}</h2>
        <button className="icon-button" type="button" aria-label="Close dialog" onClick={close}><X size={20} /></button>
      </div>
      {children}
    </dialog>
  );
}

export function StrategyDialog({ strategy, balance, settled, close, confirm }: {
  strategy: Strategy; balance: number; settled: boolean;
  close: () => void; confirm: (strategy: Strategy, amount: number, id: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("100");
  const [review, setReview] = useState<{ amount: number; id: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const preview = review ? simulateAllocation(strategy, review.amount) : null;
  return (
    <Modal title={strategy.name} close={close}>
      <p className="modal-intro">{strategy.thesis}</p>
      <div className="modal-meta"><span>{strategy.category}</span><span>{strategy.horizon}</span><span>Simulated cohort</span></div>
      <div className="allocation-list">
        {strategy.legs.map((leg, index) => (
          <div className="allocation-line" key={leg.question}>
            <div><span className="label">{leg.group}</span><strong>{leg.question}</strong></div>
            <div className="allocation-numbers"><span className={`side ${leg.side.toLowerCase()}`}>{leg.side}</span>
              <strong>{preview ? preview.fills[index].contracts : `${leg.weight}%`}</strong></div>
          </div>
        ))}
      </div>
      {settled ? <p className="muted">This cohort has settled. Its payout is recorded in Portfolio.</p> :
        review && preview ? (
          <div className="form-panel">
            <h3>Review allocation</h3>
            <dl className="receipt">
              <dt>Paper funds allocated</dt><dd>{usd(review.amount)}</dd>
              <dt>Deployed at model prices</dt><dd>{usd(preview.cost)}</dd>
              <dt>Cash held in the strategy</dt><dd>{usd(preview.cash)}</dd>
              <dt>Value if every position loses</dt><dd>{usd(scenarioValue(strategy, review.amount, 0))}</dd>
            </dl>
            <p className="muted">Contract prices and all cash movements are simulated.</p>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="form-actions">
              <button type="button" className="button plain" disabled={busy} onClick={() => setReview(undefined)}>Back</button>
              <button type="button" className="button dark" disabled={busy} onClick={async () => {
                if (submitting.current) return;
                submitting.current = true;
                setBusy(true);
                setError("");
                try { await confirm(strategy, review.amount, review.id); }
                catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save the allocation."); }
                finally { setBusy(false); submitting.current = false; }
              }}>{busy ? "Saving…" : "Confirm paper allocation"} <Check size={16} /></button>
            </div>
          </div>
        ) : (
          <form className="form-panel" onSubmit={(event) => {
            event.preventDefault();
            const cents = budgetCents(amount);
            if (cents < MINIMUM || cents > balance) {
              setError(`Enter an amount from ${usd(MINIMUM)} to ${usd(balance)}.`);
              return;
            }
            setError("");
            setReview({ amount: cents, id: crypto.randomUUID() });
          }}>
            <div className="form-panel-heading"><h3>Allocate paper funds</h3><span>{usd(balance)} available</span></div>
            <label className="field">Amount in USD
              <input inputMode="decimal" value={amount} onChange={(event) => {
                setAmount(event.target.value);
                setError("");
              }} required />
            </label>
            {error && <p role="alert" className="error">{error}</p>}
            <button className="button dark" disabled={balance < MINIMUM || !amount.trim()}>
              Review allocation <ArrowRight size={16} />
            </button>
          </form>
        )}
    </Modal>
  );
}

type Market = { ticker: string; title: string; yes: number | null; no: number | null; closeAt: string | null };
const price = (value: number | null) => value === null ? "—" : `${+(value * 100).toFixed(4)}¢`;

export function MarketDialog({ close }: { close: () => void }) {
  const [markets, setMarkets] = useState<Market[]>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/markets", { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load current Kalshi markets.");
        const data: { markets: Market[] } = await response.json();
        if (!controller.signal.aborted) setMarkets(data.markets);
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Market feed unavailable.");
      }
    }
    void load();
    return () => controller.abort();
  }, [request]);

  const query = search.trim().toLowerCase();
  const filtered = markets?.filter(({ title, ticker }) => `${title} ${ticker}`.toLowerCase().includes(query));
  return (
    <Modal title="Kalshi markets" close={close}>
      <p className="modal-intro">Current ask prices from Kalshi’s public feed. The sample strategies use model positions.</p>
      <div className="market-controls">
        <label className="field">Filter loaded markets
          <input type="search" placeholder="Question or ticker" value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <button type="button" className="icon-button" aria-label="Refresh markets" disabled={!markets && !error} onClick={() => {
          setMarkets(undefined); setError(""); setRequest((count) => count + 1);
        }}><RefreshCw size={17} /></button>
      </div>
      {!markets && !error && <p role="status" className="muted">Loading markets…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {filtered?.length === 0 && <p className="muted">No markets match this filter.</p>}
      <div className="allocation-list">
        {filtered?.map((market) => <div className="allocation-line" key={market.ticker}>
          <div><strong>{market.title}</strong><span className="label">
            {market.closeAt ? `Closes ${new Date(market.closeAt).toLocaleDateString()}` : market.ticker}
          </span></div>
          <div className="market-prices"><span>YES {price(market.yes)}</span><span>NO {price(market.no)}</span></div>
        </div>)}
      </div>
    </Modal>
  );
}
