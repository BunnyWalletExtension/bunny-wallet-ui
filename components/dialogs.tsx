"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { ArrowRight, Check, X } from "lucide-react";
import {
  budgetCents, MINIMUM, simulateAllocation, usd,
  type Strategy,
} from "../lib/strategies";
import { products, type Product } from "../lib/products";
import { NoteTerms, ProductPicker, RiskScenarios } from "./risk-products";
import { DependenceReview } from "./dependence-review";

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
