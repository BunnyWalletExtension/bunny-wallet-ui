"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Check, RefreshCw, X } from "lucide-react";
import {
  budgetCents, MINIMUM, simulateAllocation, usd,
  type Strategy,
} from "../lib/strategies";
import { products, type Product } from "../lib/products";
import { NoteTerms, ProductPicker, RiskScenarios } from "./risk-products";
import { DependenceReview } from "./dependence-review";
import Link from "next/link";
import { OrderTicket } from "./order-ticket";
import { filterMarkets, marketSorts, marketTopics, type Market, type MarketSort } from "../lib/market-browser";

export function Modal({ title, close, children }: {
  title: string; close: () => void; children: React.ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  // Close before React removes the dialog so the browser restores focus to the trigger.
  useLayoutEffect(() => {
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

export function StrategyDialog({ strategy, round, available, settled, close, confirm }: {
  strategy: Strategy; round: number; available: (product: Product) => number; settled: boolean;
  close: () => void; confirm: (strategy: Strategy, product: Product, amount: number, id: string) => Promise<void>;
}) {
  const [amount, setAmount] = useState("100");
  const [product, setProduct] = useState<Product>("basket");
  const balance = available(product);
  const [review, setReview] = useState<{ amount: number; id: string }>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const preview = review && product === "basket" ? simulateAllocation(strategy, review.amount) : null;
  const example = Math.min(100_000, budgetCents(amount)) || 10_000;
  return (
    <Modal title={strategy.name} close={close}>
      <p className="modal-intro">{strategy.thesis}</p>
      <div className="modal-meta"><span>{strategy.category}</span><span>{strategy.horizon}</span><span>Paper cohort {round}</span></div>
      <details className="underlying">
        <summary>Underlying positions · {strategy.legs.length}</summary>
        <div className="allocation-list">
          {strategy.legs.map((leg) => (
            <div className="allocation-line" key={leg.question}>
              <div><span className="label">{leg.group}</span><strong>{leg.question}</strong></div>
              <div className="allocation-numbers"><span className={`side ${leg.side.toLowerCase()}`}>{leg.side}</span>
                <strong>{leg.weight}%</strong></div>
            </div>
          ))}
        </div>
      </details>
      {!review && <DependenceReview legs={strategy.legs} />}
      {!review && <ProductPicker product={product} change={(next) => { setProduct(next); setError(""); }} />}
      <RiskScenarios strategy={strategy} product={product} amount={review?.amount ?? example} />
      {settled ? <p className="muted">This cohort has settled. Its payout is recorded in Portfolio.</p> :
        review ? (
          <div className="form-panel">
            <h3>Review allocation</h3>
            <dl className="receipt">
              <dt>Product</dt><dd>{products[product].title}</dd>
              <dt>Paper funds allocated</dt><dd>{usd(review.amount)}</dd>
              {preview && <><dt>Deployed at model prices</dt><dd>{usd(preview.cost)}</dd>
                <dt>Cash held in the strategy</dt><dd>{usd(preview.cash)}</dd></>}
            </dl>
            {product === "earn-note" && <NoteTerms amount={review.amount} strategy={strategy} />}
            <p className="muted">Contract prices and all cash movements are simulated.</p>
            {error && <p role="alert" className="error">{error}</p>}
            <div className="form-actions">
              <button type="button" className="button plain" disabled={busy} onClick={() => setReview(undefined)}>Back</button>
              <button type="button" className="button dark" disabled={busy} onClick={async () => {
                if (submitting.current) return;
                submitting.current = true;
                setBusy(true);
                setError("");
                try { await confirm(strategy, product, review.amount, review.id); }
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
            {product === "earn-note" && <>
              <NoteTerms amount={example} strategy={strategy} />
              <p className="muted">The model assumes this interest accrues before the prediction positions are opened and the principal is returned in full.</p>
            </>}
            {balance < MINIMUM && <p className="muted">Available capacity is below the {usd(MINIMUM)} minimum.</p>}
            {error && <p role="alert" className="error">{error}</p>}
            <button className="button dark" disabled={balance < MINIMUM || !amount.trim()}>
              Review allocation <ArrowRight size={16} />
            </button>
          </form>
        )}
    </Modal>
  );
}

const marketVolume = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const pageSize = 24;
const price = (value: number | null) => value === null ? "—" : `${+(value * 100).toFixed(4)}¢`;

export function MarketDialog({ close, initialQuery = "", eventSlug }: { close: () => void; initialQuery?: string; eventSlug?: string }) {
  const [trade, setTrade] = useState<Market>();
  const [markets, setMarkets] = useState<Market[]>();
  const [selected, setSelected] = useState<Market[]>([]);
  const [showReview, setShowReview] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState(initialQuery);
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState<MarketSort>("24h volume");
  const [limit, setLimit] = useState(pageSize);
  const [partial, setPartial] = useState(false);
  const [request, setRequest] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(eventSlug ? `/api/markets?event=${encodeURIComponent(eventSlug)}` : "/api/markets", { signal: controller.signal });
        if (!response.ok) throw new Error("Could not load current Kalshi markets.");
        const data: { markets: Market[]; partial: boolean } = await response.json();
        if (controller.signal.aborted) return;
        setMarkets(data.markets);
        setPartial(data.partial);
        setCategory(current => data.markets.some(m => marketTopics(m).includes(current)) ? current : "");
        setSelected(current => data.markets.filter(m => current.some(item => item.ticker === m.ticker)));
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Market feed unavailable.");
      }
    }
    void load();
    return () => controller.abort();
  }, [request, eventSlug]);

  if (trade) return <Modal key="order" title="Kalshi Demo · Order ticket" close={close}>
    <OrderTicket close={close} market={{...trade, reason:"Demo markets"}} side={trade.yes && trade.yes < 1 ? "YES" : "NO"} back={()=>setTrade(undefined)} />
  </Modal>;
  const topics = [...new Set(markets?.flatMap(marketTopics))].sort();
  const filtered = markets && filterMarkets(markets, search, category, sort);
  return (
    <Modal title="Kalshi Demo markets" close={close}>
      <p className="modal-intro">Open markets sampled from Kalshi Demo. Prices are current asks and volume is in contracts.</p>

      <div className="market-controls">
        <label className="field">Search markets
          <input type="search" placeholder="Question or ticker" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(pageSize); }} />
        </label>
        <button type="button" className="icon-button" aria-label="Refresh markets" disabled={!markets && !error} onClick={() => {
          setMarkets(undefined); setLimit(pageSize); setShowReview(false); setError(""); setRequest((count) => count + 1);
        }}><RefreshCw size={17} /></button>
      </div>
      <div className="market-filters">
        <label className="field">Topic
          <select value={category} disabled={!markets} onChange={e => { setCategory(e.target.value); setLimit(pageSize); }}>
            <option value="">All topics</option>
            {topics.map(topic => <option key={topic}>{topic}</option>)}
          </select>
        </label>
        <label className="field">Sort by
          <select value={sort} onChange={e => { setSort(e.target.value as MarketSort); setLimit(pageSize); }}>
            {marketSorts.map(order => <option key={order}>{order}</option>)}
          </select>
        </label>
      </div>
      {markets && partial && <p className="muted">Some Kalshi series could not be loaded. Refresh to retry.</p>}
      {filtered && markets && <div className="market-review-controls">
        <span className="muted" role="status">{filtered.length} of {markets.length} loaded markets</span>
        {(category || search) && <button className="button plain" onClick={() => {
          setCategory(""); setSearch(""); setLimit(pageSize);
        }}>Clear filters</button>}
        <Link className="event-text-link" href="/app/tools#baskets" onClick={close}>Basket drafts <ArrowRight size={15} /></Link>
      </div>}
      <div className="market-review-controls">
        <span className="muted">Choose 2–5 markets for dependence review.</span>
        <button className="button outline" type="button" disabled={selected.length < 2}
          onClick={() => setShowReview((value) => !value)}
          aria-expanded={showReview}>{showReview ? "Hide review" : `Review selected (${selected.length})`}</button>
      </div>
      {showReview && selected.length >= 2 && <DependenceReview draft legs={selected.map((market, index) => ({
        question: market.title,
        group: market.event || market.ticker,
        weight: Math.floor(100 / selected.length) + (index < (100 % selected.length) ? 1 : 0),
      }))} />}
      {!markets && !error && <p role="status" className="muted">Loading markets…</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {filtered?.length === 0 && <p className="muted">No markets match this filter.</p>}
      <div className="allocation-list market-list">
        {filtered?.slice(0, limit).map((market) => <div className="allocation-line" key={market.ticker}>
          <div><strong>{market.title}</strong><span className="label">
            {marketTopics(market).join(" · ")} · Closes {new Date(market.closeAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            {market.volume24h !== null && ` · ${marketVolume.format(market.volume24h)} vol. 24h`}
          </span><span className="label">{market.ticker}</span></div>
          <div className="market-review">
            <div className="market-prices"><span>YES {price(market.yes)}</span><span>NO {price(market.no)}</span></div>
            <button type="button" className="button outline" onClick={()=>setTrade(market)}
              disabled={!market.yes && !market.no}>Trade</button>
            <button type="button" className="review-toggle"
              aria-label={`Review ${market.title}`} aria-pressed={selected.some(({ ticker }) => ticker === market.ticker)}
              disabled={selected.length >= 5 && !selected.some(({ ticker }) => ticker === market.ticker)}
              onClick={() => setSelected((current) => current.some(({ ticker }) => ticker === market.ticker)
                ? current.filter(({ ticker }) => ticker !== market.ticker) : [...current, market])}>
              {selected.some(({ ticker }) => ticker === market.ticker) ? "Selected" : "Select"}
            </button>
          </div>
        </div>)}
      </div>
      {filtered && filtered.length > limit && <button className="button outline"
        onClick={() => setLimit(limit + pageSize)}>Show more markets</button>}
    </Modal>
  );
}
