"use client";
import {MarketChart} from "./ticket-chart";
import { useState, useRef } from "react";
import { Modal } from "./dialogs";
import { TicketSides, TicketAllocation } from "./ticket-controls";
import { contractsFor, directCost } from "../lib/community-price";
type Side = "YES" | "NO";
const usd = (c: number) => "$" + (c / 100).toFixed(2);
export function CommunityOrder({
  isLead,
  market,
  initial,
  author,
  own,
  body,
  cash,
  positions,
  busy,
  error,
  close,
  submit,
  refresh,
}: {
  isLead: boolean;
  market: { question: string; yes: number; snapshot_ms: string | null; id: string; closes_ms: string };
  initial: Side;
  author: string;
  own: boolean;
  body: string;
  cash: number;
  positions: { side: string; qty: number; entry: number; fee: number }[];
  busy: boolean;
  error: string;
  close: () => void;
  submit: (order: { side: Side; qty: number; price: number; broadcast: boolean; token: string }) => void;
  refresh: () => void;
}) {
  const [side, choose] = useState(initial),
    [dollars, unit] = useState(true),
    [amount, set] = useState("10");
  const [broadcast, setBroadcast] = useState(false);
  const token = useRef(crypto.randomUUID());
  const price = side === "YES" ? market.yes : 100 - market.yes;
  const max = contractsFor(cash, price);
  const valid = dollars ? /^\d{1,6}(\.\d{0,2})?$/.test(amount) : /^\d{1,6}$/.test(amount);
  const budget = valid ? Math.round(Number(amount) * 100) : 0;
  const qty = valid ? (dollars ? contractsFor(Math.min(budget, cash), price) : Number(amount)) : 0;
  const bill = directCost(qty, price, own);
  const invalid =
    Date.now() >= +market.closes_ms
      ? "Market closed"
      : !valid
        ? "Enter a valid amount"
        : (dollars && budget > cash) || qty > max
          ? "Insufficient simulation balance"
          : !qty
            ? "Enter enough for one contract"
            : null;
  const percent = max ? Math.min(100, Math.round((100 * qty) / max)) : 0;
  return (
    <Modal
      title="Community order"
      close={() => {
        if (!busy) close();
      }}
    >
      <div className="order-ticket community-order">
        <h3>{market.question}</h3>
        <small>
          Simulation ·{" "}
          {market.snapshot_ms
            ? market.id + " · Simulated from " + new Date(+market.snapshot_ms).toLocaleString()
            : "Local simulation"}{" "}
          · No leverage
        </small>
        <div className="ticket-grid">
          <section>
            <MarketChart market={market} side={side}/>
            <div className="co-author">
              <strong>
                {author} · {initial}
              </strong>
              <p>{body}</p>
            </div>
            <h4>Your open positions</h4>
            {(["YES", "NO"] as const).map((s) => {
              const rows = positions.filter((p) => p.side === s),
                n = rows.reduce((v, p) => v + p.qty, 0);
              const cost = rows.reduce((v, p) => v + p.qty * p.entry + p.fee, 0);
              return (
                n > 0 && (
                  <div className="ticket-row" key={s}>
                    <strong>
                      {n} {s} · {usd(cost)} cost
                    </strong>
                    <span>P&amp;L {usd(n * (s === "YES" ? market.yes : 100 - market.yes) - cost)}</span>
                  </div>
                )
              );
            })}
            {!positions.length && <small>No open positions in this market.</small>}
            <p className="co-note">
              A 1% fee is included in your total.{" "}
              {own
                ? "You receive no reward on your own trades."
                : author + " receives 20% of that fee. Amounts round to cents."}
            </p>
          </section>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy && !invalid) submit({ side, qty, price, broadcast, token: token.current });
            }}
          >
            <fieldset disabled={busy}>
              <TicketSides side={side} change={choose} yes={market.yes + "¢"} no={100 - market.yes + "¢"} />
              <div className="ticket-row">
                Available simulation balance<strong>{usd(cash)}</strong>
              </div>
              <div>
                <label htmlFor="community-size">{dollars ? "Budget including fee" : "Order size"}</label>
                <div className="ticket-amount">
                  <input
                    id="community-size"
                    inputMode={dollars ? "decimal" : "numeric"}
                    value={amount}
                    onChange={(e) => set(e.target.value)}
                    aria-invalid={!!invalid}
                  />
                  <select
                    aria-label="Order unit"
                    value={dollars ? "USD" : "Contracts"}
                    onChange={() => {
                      set(dollars ? String(qty) : (bill.total / 100).toFixed(2));
                      unit(!dollars);
                    }}
                  >
                    <option>USD</option>
                    <option>Contracts</option>
                  </select>
                </div>
              </div>
              <TicketAllocation
                max={max}
                percent={percent}
                allocate={(pct) => {
                  const n = Math.floor((max * pct) / 100);
                  set(dollars ? (directCost(n, price, own).total / 100).toFixed(2) : String(n));
                }}
              />
              <div className="ticket-row" aria-live="polite">
                {invalid ? (
                  <span role="alert">{invalid}</span>
                ) : (
                  <>
                    <strong>
                      {qty} contracts × {price}¢
                    </strong>{" "}
                    Max {max}
                  </>
                )}
              </div>
              <dl>
                {[
                  ["Position cost", bill.cost],
                  ["Trading fee", bill.fee],
                  ...(!own ? [["Author share (included)", bill.reward]] : []),
                  ["Max loss", bill.total],
                  ["Payout if correct", qty * 100],
                  ["Net profit if correct", qty * 100 - bill.total],
                ].map(([key, v]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{invalid ? "—" : usd(Number(v))}</dd>
                  </div>
                ))}
              </dl>
              {error && (
                <p role="alert">
                  {error}{" "}
                  <button type="button" onClick={refresh}>
                    Refresh
                  </button>
                </p>
              )}
              {isLead && (
                <label className="lead-opt">
                  <input
                    type="checkbox"
                    checked={broadcast}
                    onChange={(e) => setBroadcast(e.target.checked)}
                  />
                  Publish this trade and send it to copiers
                </label>
              )}
              <button className="button dark" type="submit" data-side={side} disabled={!!invalid}>
                {busy ? "Opening…" : "Open " + side + (invalid ? "" : " · " + usd(bill.total))}
              </button>
            </fieldset>
          </form>
        </div>
      </div>
    </Modal>
  );
}
