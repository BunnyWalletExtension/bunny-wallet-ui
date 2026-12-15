"use client";

import { useEffect, useRef, useState } from "react";
import type { BasketDraft } from "../lib/basket-proposal.ts";

type Result = {
  method: string; cutoff: string; lookbackHours: number; horizonHours: number;
  candidateCount: number; eligibleCount: number; proposal: BasketDraft;
};

export function BasketProposal() {
  const [size, setSize] = useState("3");
  const [days, setDays] = useState("30");
  const [method, setMethod] = useState("historical-shrinkage");
  const [series, setSeries] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result>();
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function generate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setError("");
    setResult(undefined);
    try {
      const params = new URLSearchParams({ size, days, method });
      if (series.trim()) params.set("series", series.trim());
      const response = await fetch(`/api/basket-proposal?${params}`, { signal: controller.signal });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not generate a draft.");
      setResult(data);
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Draft unavailable.");
    } finally {
      if (!controller.signal.aborted) setPending(false);
      request.current = null;
    }
  }

  function download(draft: Result) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "bunnywallet-kalshi-basket-draft.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return <details className="underlying">
    <summary>Propose a basket</summary>
    <form className="form-panel basket-draft-form" aria-busy={pending} onSubmit={(event) => {
      event.preventDefault();
      void generate();
    }}>
      <div className="basket-draft-settings">
        <label className="field">Positions
          <select disabled={pending} value={size} onChange={(event) => { setSize(event.target.value); setResult(undefined); setError(""); }}>
            {[3, 4, 5].map((count) => <option key={count}>{count}</option>)}
          </select>
        </label>
        <label className="field">Markets close within
          <select disabled={pending} value={days} onChange={(event) => { setDays(event.target.value); setResult(undefined); setError(""); }}>
            {[7, 30, 45].map((count) => <option key={count} value={count}>{count} days</option>)}
          </select>
        </label>
      </div>
      <label className="field">Signals
        <select disabled={pending} value={method} onChange={event => { setMethod(event.target.value); setResult(undefined); setError(""); }}>
          <option value="historical-shrinkage">Historical correlation</option>
          <option value="kalshi_split">Price, volume and correlation · research preview</option>
        </select>
      </label>
      <label className="field">Kalshi series ticker (optional)
        <input disabled={pending} value={series} maxLength={32} placeholder="All available series"
          onChange={(event) => { setSeries(event.target.value); setResult(undefined); setError(""); }} />
      </label>
      <button type="submit" className="button dark" disabled={pending}>{pending ? "Checking price history…" : "Generate draft"}</button>
      {pending && <p role="status" className="muted">Checking shared hourly prices and comparing candidate baskets.</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </form>

    {result && <section className="basket-draft-result" aria-label="Basket draft">
      <h3 tabIndex={-1} role="status">Draft for review</h3>
      <p className="muted"> {result.method === "kalshi_split" ? "Kalshi LightGBM" : "Historical correlation"} · {result.lookbackHours}h lookback · {result.horizonHours}h screening horizon</p>
      <p className="muted">Price history through {new Date(result.cutoff).toLocaleString()} · {result.eligibleCount} of {result.candidateCount} markets eligible</p>
      <div className="allocation-list">
        {result.proposal.legs.map((leg) => <div className="allocation-line" key={leg.ticker}>
          <div><strong>{leg.title}</strong><span className="label">{leg.ticker}</span></div>
          <div className="allocation-numbers">
            <span className={`side ${leg.side.toLowerCase()}`}>{leg.side}</span><strong>{leg.weightBps / 100}%</strong>
          </div>
        </div>)}
      </div>
      <p className="muted">Hourly reference-price volatility {(result.proposal.hourlyVolatility * 100).toFixed(2)} percentage points.</p>
      <details className="underlying">
        <summary>Review pair correlations</summary>
        <div className="allocation-list">{result.proposal.pairs.map((pair) => <div className="allocation-line" key={`${pair.left}:${pair.right}`}>
          <strong>{pair.left} / {pair.right}</strong>
          <span className="allocation-numbers">{pair.correlation.toFixed(2)} · {pair.overlap} shared hours</span>
        </div>)}</div>
      </details>
      <button type="button" className="button outline" onClick={() => download(result)}>Download draft</button>
    </section>}
  </details>;
}
