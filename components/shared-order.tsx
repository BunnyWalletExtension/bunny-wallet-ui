"use client";
import { positionsChanged } from "../lib/position-events";
import { MarketChart } from "./ticket-chart";
import { useState, useRef } from "react";
import { useLending } from "./live-lending";
import { Modal } from "./dialogs";
import { TicketSides } from "./ticket-controls";
import { postBill } from "../lib/post-order";

export function SharedOrder({
  address,
  postId,
  market,
  initial,
  author,
  own,
  close,
}: {
  address: string;
  postId: string;
  market: { question: string; id: string; yes: number };
  initial: "YES" | "NO";
  author: string;
  own: boolean;
  close: () => void;
}) {
  const { signSmart } = useLending();
  const [side, choose] = useState(initial),
    [qty, size] = useState(1),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [tx, sent] = useState(""),
    [done, confirmed] = useState(false);
  const lock = useRef(false);
  const price = side === "YES" ? market.yes : 100 - market.yes;
  const bill = Number.isInteger(qty) && qty >= 1 && qty <= 1000 ? postBill(qty, price, own) : null;
  const units = (micro: number) =>
    (micro / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 }) + " tUSD";
  async function buy() {
    if (!bill || lock.current || tx) return;
    lock.current = true;
    wait(true);
    fail("");
    const key = "bunny.studio.pending." + address;
    try {
      if (localStorage.getItem(key)) throw Error("Check your pending transaction in Copy Trade first.");
      const signature = await signSmart(
        {
          action: "studioOrder",
          kind: "open",
          postId,
          market: market.id,
          address,
          expectedOwner: address,
          qty,
          price,
          side,
          totalMicros: bill.total,
          rewardMicros: bill.reward,
          intent: crypto.randomUUID(),
        },
        "/api/social",
      );
      sent(signature);
      localStorage.setItem(key, signature);
      for (let i = 0; i < 12; i++) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        const response = await fetch("/api/social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "studioConfirm", address, signature }),
        });
        const result = await response.json();
        if (result.failed || result.confirmed) {
          if (localStorage.getItem(key) === signature) localStorage.removeItem(key);
          if (result.failed) throw Error("Transaction failed. No fee credited.");
          positionsChanged();
          confirmed(true);
          return;
        }
        if (!response.ok) break;
      }
      fail("Confirmation pending. Check Copy Trade.");
    } catch (e) {
      fail(e instanceof Error ? e.message : "Check the transaction in Copy Trade.");
    } finally {
      lock.current = false;
      wait(false);
    }
  }
  return (
    <Modal
      title="Trade shared position"
      close={() => {
        if (!busy || tx) close();
      }}
    >
      <div className="order-ticket community-order">
        <h3>{market.question}</h3>
        <div className="ticket-grid">
          <section>
            <MarketChart market={market} side={side} />
          </section>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void buy();
            }}
          >
            <fieldset disabled={busy || !!tx}>
              <TicketSides side={side} change={choose} yes={market.yes + "¢"} no={100 - market.yes + "¢"} />
              <label htmlFor="shared-qty">Contracts</label>
              <div className="ticket-amount">
                <input
                  type="number"
                  id="shared-qty"
                  value={qty || ""}
                  min={1}
                  max={1000}
                  required
                  onChange={(e) => size(Number(e.target.value))}
                />
              </div>
              {bill && (
                <dl>
                  <div>
                    <dt>Position cost</dt>
                    <dd>{units(bill.cost)}</dd>
                  </div>
                  <div>
                    <dt>Trading fee · 1%</dt>
                    <dd>{units(bill.fee)}</dd>
                  </div>
                  <div>
                    <dt>{own ? "Self trade" : author + " · 20% of fee"}</dt>
                    <dd>{units(bill.reward)}</dd>
                  </div>
                  <div>
                    <dt>Total</dt>
                    <dd>{units(bill.total)}</dd>
                  </div>
                </dl>
              )}
              {!tx && (
                <button className="button dark" type="submit" data-side={side} disabled={!bill}>
                  {busy ? "Review in wallet…" : "Open " + side}
                </button>
              )}
            </fieldset>
            {tx && (
              <a
                href={"https://explorer.solana.com/tx/" + tx + "?cluster=devnet"}
                target="_blank"
                rel="noreferrer"
              >
                {done ? "Confirmed" : "View transaction"} ↗
              </a>
            )}
            {error && <p role="alert">{error}</p>}
          </form>
        </div>
      </div>
    </Modal>
  );
}
