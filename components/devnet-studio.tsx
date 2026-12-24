"use client";
import { positionsChanged, watchPositions } from "../lib/position-events";
import { copyTabs } from "../lib/copy-tabs";
import { studioLimit } from "../lib/community-price";
import { MarketChart } from "./ticket-chart";
import { useState, useEffect, useCallback, useRef } from "react";
import { ArrowUpRight, RefreshCw } from "lucide-react";
import { useLending } from "./live-lending";
import type { CommunityData } from "./community-feed";
import { StudioFollowing } from "./studio-following";
import { LeadChart } from "./lead-chart";
import { closePlan, profitShare } from "../lib/studio-share";
import type { studioData } from "../lib/studio-chain";

type Data = Awaited<ReturnType<typeof studioData>>;
type Position = Data["positions"][number];
function copySize(data: Data, position: Position, wallet:string) {
  const plan = data.plans.find((p) => p.lead === position.owner);
  return plan ? studioLimit(plan,position,data.positions,wallet).qty : 1;
}
const amount = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 });
const short = (id: string) => id.slice(0, 5) + "…" + id.slice(-5);
function Tx({ sig, label }: { sig: string; label: string }) {
  return (
    <a
      className="dn-tx"
      href={"https://explorer.solana.com/tx/" + sig + "?cluster=devnet"}
      target="_blank"
      rel="noreferrer"
    >
      {label} {short(sig)} <ArrowUpRight size={14} />
    </a>
  );
}
async function request(address: string, action: string, signature?: string) {
  const res = await fetch("/api/social", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address, action, signature }),
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
export function DevnetStudio({
  profileButton,
  community,
  stopCopy,
  leaveLead,
  findTraders,
  changingCopy,
  copyError,
  address,
  isLead,
  register,
}: {
  address: string;
  isLead: boolean;
  register: () => void;
  profileButton: React.ReactNode;
  community: CommunityData;
  stopCopy: (creator: string) => Promise<void>;
  leaveLead: () => Promise<void>;
  findTraders: () => void;
  changingCopy: boolean;
  copyError: string;
}) {
  const { signSmart } = useLending();
  const [data, set] = useState<Data>();
  const [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [actionError, warn] = useState(""),
    [receipt, receiptFor] = useState("");
  const [selected, view] = useState(""),
    [id, pick] = useState(""),
    [side, choose] = useState("YES"),
    [qty, size] = useState(1);
  const [review, setReview] = useState<ReturnType<typeof closePlan<Position>>>();
  const [progress, setProgress] = useState("");
  const inFlight = useRef(false);
  const cancelled = useRef(false);
  useEffect(
    () => () => {
      cancelled.current = true;
    },
    [address],
  );
  const [signal, copy] = useState<Position>();
  const [order, orderFor] = useState(false);
  const [draft, edit] = useState<{ position: string; intent: string }>();
  const [published, publish] = useState("");
  const sequence = useRef(0);
  const [funding, fundTx] = useState("");
  const storage = "bunny.studio.pending." + address;
  const load = useCallback(async () => {
    const n = ++sequence.current;
    try {
      const pending = localStorage.getItem(storage);
      if (pending) {
        receiptFor(pending);
        try {
          const result = await request(address, "studioConfirm", pending);
          if (result.confirmed || result.failed) localStorage.removeItem(storage);
          if (result.confirmed) positionsChanged();
          if (result.failed) {
            receiptFor("");
            warn("Devnet rejected the transaction. No order was recorded.");
          }
        } catch (e) {
          warn(e instanceof Error ? e.message : "Check transaction status.");
        }
      }
      const next = await request(address, "studioRead");
      if (n === sequence.current) {
        set(next);
        fail("");
      }
    } catch (e) {
      if (n === sequence.current) fail(e instanceof Error ? e.message : "Refresh failed");
    }
  }, [address, storage]);
  useEffect(() => {
    if (busy || review) return;
    void load();
    const unsubscribe = watchPositions(() => void load());
    const t = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);
    return () => {
      unsubscribe();
      clearInterval(t);
      sequence.current++;
    };
  }, [load, busy, review]);
  const reviewed = useRef(false);
  useEffect(() => {
    if (!data || reviewed.current) return;
    const target = new URLSearchParams(window.location.search).get("position");
    if (target) {
      reviewed.current = true;
      const match = data.positions.find(p => p.position === target && p.owner === address);
      if (!match) return;
      view(match.closed ? "History" : match.copied ? "Copied positions" : isLead ? "Positions" : "Direct orders");
      requestAnimationFrame(() => document.getElementById("position-" + target)?.focus());
      return;
    }
    if (isLead) return;
    reviewed.current = true;
    const requested = new URLSearchParams(window.location.search).get("copy");
    if (!requested) return;
    const p = data.positions.find(
      (row) =>
        row.position === requested &&
        row.registered &&
        row.accepting &&
        row.owner !== address &&
        !row.closed &&
        !row.copied,
    );
    if (
      !p ||
      data.positions.some((row) => row.owner === address && row.copied === requested && !row.closed)
    ) {
      warn("This position is no longer available to copy.");
      return;
    }
    copy(p);
    pick(p.market);
    choose(p.side);
    size(copySize(data, p,address));
    orderFor(true);
  }, [data, isLead, address]);
  async function fund() {
    wait(true);
    warn("");
    try {
      const signature = await signSmart(
        { action: "claim", asset: "tUSD", expectedOwner: address },
        "/api/bunny-vault",
      );
      fundTx(signature);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Wallet request failed");
    } finally {
      wait(false);
    }
  }
  async function execute(values: object) {
    if (localStorage.getItem(storage)) throw Error("A previous transaction is still pending.");
    const signature = await signSmart(
      { action: "studioOrder", address, expectedOwner: address, ...values },
      "/api/social",
    );
    receiptFor(signature);
    localStorage.setItem(storage, signature);
    orderFor(false);
    copy(undefined);
    if ("kind" in values && values.kind === "open") view(isLead ? "Positions" : "Copied positions");
    for (let i = 0; i < 12; i++) {
      await new Promise((done) => setTimeout(done, 1500));
      const result = await request(address, "studioConfirm", signature);
      if (result.failed || result.confirmed) {
        localStorage.removeItem(storage);
        if (result.failed) {
          receiptFor("");
          throw Error("Transaction failed.");
        }
        positionsChanged();
        return;
      }
    }
    throw Error("Confirmation pending. Check the transaction before continuing.");
  }
  async function sign(values: object) {
    if (busy || inFlight.current) return;
    inFlight.current = true;
    wait(true);
    warn("");
    setProgress("");
    try {
      await execute(values);
    } catch (e) {
      warn(e instanceof Error ? e.message : "Wallet request failed");
    } finally {
      inFlight.current = false;
      wait(false);
    }
  }
  async function closeAll() {
    if (!review?.length || inFlight.current || busy) return;
    inFlight.current = true;
    cancelled.current = false;
    wait(true);
    warn("");
    setReview(undefined);
    let done = 0;
    try {
      for (const { trade, share } of review) {
        if (cancelled.current) break;
        setProgress("Closing " + (done + 1) + " of " + review.length + " · " + done + " confirmed");
        await execute({ kind: "close", position: trade.position, price: trade.mark, share });
        done++;
      }
    } catch (e) {
      warn(e instanceof Error ? e.message : "Close interrupted.");
    } finally {
      setProgress("Confirmed " + done + " of " + review.length + " closures.");
      inFlight.current = false;
      wait(false);
    }
  }
  const rows = data?.positions ?? [];
  const { mine, active, copies, tabs } = copyTabs(rows, address, isLead);
  const subscriptions = community.subscriptions.filter((sub) => sub.mode !== "stopped");
  const following = new Set([
    ...community.studioPlans.map((plan) => plan.creator),
    ...subscriptions.map((sub) => sub.creator),
  ]);
  const openCopies = active.filter((p) => p.copied);
  const tab = tabs[selected] ? selected : Object.keys(tabs)[0];
  const shown = tabs[tab];
  const m = data?.markets.find((m) => m.id === id) ?? data?.markets[0];
  const price = m ? (side === "YES" ? m.yes : 100 - m.yes) : 0;
  const plan=signal && data?.plans.find(p=>p.lead===signal.owner);
  const limited=plan && signal && studioLimit(plan,{...signal,mark:price},rows,address);
  const maxQty=limited?.qty??1000;
  const trader = data?.traders.find((t) => t.address === signal?.owner);
  const leadTrades = signal ? rows.filter((p) => p.owner === signal.owner && !p.copied) : [];
  const total = mine.reduce((n, p) => n + (p.pnl ?? 0) / 100 - (p.share + p.fee) / 1e6, 0);
  const income = copies.reduce((n, p) => n + p.share / 1e6, 0);
  const pending = receipt && !rows.some((p) => p.signature === receipt || p.exitTx === receipt);
  return (
    <div className="bs studio dn">
      <header className="row">
        <div>
          <span className="studio-label">
            Solana Devnet · <span style={{ textTransform: "none" }}>{short(address)}</span>
          </span>
          <h1>Copy Trade</h1>
        </div>
        {profileButton}
        <div className="line dn-tools">
          <button aria-label="Refresh Devnet" onClick={() => void load()} disabled={busy || !!review}>
            <RefreshCw size={16} />
          </button>
          {isLead && (
            <button
              disabled={busy || !!review || changingCopy || !data}
              onClick={() => {
                if (
                  window.confirm(
                    "Turn off copy trading and leave the lead role? Copy plans will stop. Existing positions stay open. You can then copy other traders.",
                  )
                )
                  void leaveLead();
              }}
            >
              Turn off copy trading
            </button>
          )}
          {isLead ? (
            <button
              className="primary"
              onClick={() => {
                copy(undefined);
                orderFor(!order);
              }}
              disabled={busy || !!review}
            >
              {order ? "Cancel" : "Open position"}
            </button>
          ) : (
            <>
              <button className="primary" onClick={findTraders} disabled={busy || !!review}>Copy trade</button>
              <button onClick={register} disabled={busy || !!review || changingCopy || !data || !!pending || openCopies.length > 0 || following.size > 0}>
                Register as lead
              </button>
            </>
          )}
        </div>
      </header>
      <small>1× · Test tUSD · Local market quotes · Wallet approval per transaction</small>
      {!isLead && (
        <StudioFollowing
          community={community}
          following={following}
          openCopies={openCopies}
          disabled={changingCopy || busy || !!review}
          stop={async (creator) => {
            await stopCopy(creator);
            void load();
          }}
          reviewPositions={() => {
            view("Copied positions");
            requestAnimationFrame(() => document.getElementById("position-" + openCopies[0].position)?.focus());
          }}
        />
      )}
      {copyError && <p role="alert">{copyError}</p>}
      {(error || actionError) && <p role="alert">{error || actionError}</p>}
      {progress && (
        <div className="row" role="status">
          {progress}
          {busy && inFlight.current && (
            <button
              onClick={() => {
                cancelled.current = true;
                setProgress("Stopping after the current request…");
              }}
            >
              Stop after current
            </button>
          )}
        </div>
      )}
      {funding && <Tx sig={funding} label="Faucet TX" />}
      {receipt && (
        <div className="row">
          <Tx sig={receipt} label={pending ? "Check confirmation" : "Confirmed"} />
        </div>
      )}
      {!data ? (
        !error && <p>Reading Devnet positions…</p>
      ) : (
        <>
          <div className="studio-metrics">
            <div>
              <span>Net P&amp;L · tUSD</span>
              <b className={total < 0 ? "NO" : "YES"}>
                {mine.some((p) => p.pnl === null) ? "—" : amount(total)}
              </b>
            </div>
            <div>
              <span>Open positions</span>
              <b>{active.length}</b>
            </div>
            <div>
              <span>{isLead ? "Active copiers" : "Currently copying"}</span>
              <b>
                {isLead
                  ? (data.traders.find((t) => t.address === address)?.copiers ?? 0)
                  : following.size}
              </b>
            </div>
            <div>
              <span>{isLead ? "Copy earnings" : "Wallet"} · tUSD</span>
              <b>{amount(isLead ? income : data.balance)}</b>
            </div>
          </div>
          {data.rewards.length > 0 && (
            <details className="dn-position">
              <summary>
                Post fees ·{" "}
                {Number((data.rewards.reduce((sum, r) => sum + Number(r.reward_micros), 0) / 1e6).toFixed(6))}{" "}
                tUSD
              </summary>
              {data.rewards.map((r) => (
                <div className="row" key={r.signature}>
                  <span>{r.question}</span>
                  <Tx sig={r.signature} label={"+" + Number(r.reward_micros) / 1e6 + " tUSD"} />
                </div>
              ))}
            </details>
          )}
          <fieldset disabled={busy || !!pending}>
            {order && m && (
              <form
                className="dn-order"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sign({ kind: "open", market: m.id, qty, side, price, copied: signal?.position });
                }}
              >
                <div className="row">
                  <strong>
                    {signal
                      ? "Copy @" + signal.handle + " · 10% of net profit on withdrawal"
                      : "Open position"}
                  </strong>
                  <button
                    type="button"
                    onClick={() => {
                      orderFor(false);
                      copy(undefined);
                    }}
                  >
                    Cancel
                  </button>
                </div>
                {signal && (
                  <details open>
                    <summary>
                      Devnet history · {trader?.copiers ?? 0} copiers · {leadTrades.length} trades ·{" "}
                      {amount(leadTrades.reduce((sum, p) => sum + (p.pnl ?? 0), 0) / 100)} tUSD P&amp;L
                    </summary>
                    {trader?.history && (
                      <LeadChart
                        address={address}
                        id={trader.address}
                        version={null}
                        observations={trader.history}
                      />
                    )}
                    {leadTrades.map((p) => (
                      <div key={p.position} className="row item">
                        <small>
                          {data.markets.find((m) => m.id === p.market)?.question} · {p.qty} {p.side} ·{" "}
                          {p.entry}¢ → {p.mark}¢
                        </small>
                        <Tx sig={p.signature} label={p.closed ? "Closed" : "Open"} />
                      </div>
                    ))}
                  </details>
                )}
                <select
                  aria-label="Devnet market"
                  value={m.id}
                  disabled={!!signal}
                  onChange={(e) => pick(e.target.value)}
                >
                  {data.markets.map((item) => (
                    <option value={item.id} key={item.id}>
                      {item.question}
                    </option>
                  ))}
                </select>
                <MarketChart key={m.id} market={m} side={side as "YES" | "NO"} />
                <div className="row">
                  <select
                    aria-label="Side"
                    value={side}
                    disabled={!!signal}
                    onChange={(e) => choose(e.target.value)}
                  >
                    <option>YES</option>
                    <option>NO</option>
                  </select>
                  <label>
                    Contracts{" "}
                    <input
                      type="number"
                      required
                      min={1}
                      max={maxQty}
                      value={qty || ""}
                      onChange={(e) => size(Number(e.target.value))}
                    />
                  </label>
                  <strong>
                    {price}¢ · {amount((price * qty) / 100)} tUSD
                  </strong>
                </div>
                <div className="row">
                  {limited && (
                    <small>
                      {maxQty
                        ? "Copy limit · " + maxQty + " contracts"
                        : limited.reason}
                    </small>
                  )}
                  <small>Wallet {amount(data.balance)} tUSD</small>
                  {(price * qty) / 100 > data.balance && (
                    <button type="button" onClick={() => void fund()}>
                      Get test tUSD
                    </button>
                  )}
                  <button
                    type="submit"
                    className="primary"
                    disabled={qty < 1 || qty > maxQty || (price * qty) / 100 > data.balance}
                  >
                    {(price * qty) / 100 > data.balance ? "Insufficient tUSD" : "Review in wallet"}
                  </button>
                </div>
              </form>
            )}
            {data.history.length > 0 && (
              <LeadChart address={address} id={address} version={null} observations={data.history} />
            )}
            <div className="row">
              <div className="studio-tabs">
                {Object.entries(tabs).map(([name, list]) => (
                  <button
                    key={name}
                    aria-pressed={tab === name}
                    disabled={!!review}
                    onClick={() => view(name)}
                  >
                    {name} {list.length}
                  </button>
                ))}
              </div>
              {tab !== "History" && shown.length > 0 && shown.every((p) => p.owner === address) && !busy && !review && (
                <button
                  className="close-all"
                  disabled={busy || !!pending}
                  onClick={() => {
                    try {
                      warn("");
                      setProgress("");
                      orderFor(false);
                      copy(undefined);
                      setReview(closePlan([...tabs.History, ...shown], address));
                    } catch (e) {
                      warn(e instanceof Error ? e.message : "Refresh positions.");
                    }
                  }}
                >
                  Close all positions ({shown.length})
                </button>
              )}
            </div>
            {review && (
              <section className="dn-position close-review" aria-label="Close all positions">
                <h3>Close all in {tab}?</h3>
                <small>
                  Only your wallet · {review.length} wallet {review.length===1?"approval":"approvals"}. If interrupted, confirmed
                  closures stay final.
                </small>
                {review.map(({ trade, net }) => (
                  <div key={trade.position} className="row">
                    <div>
                      <strong>{data.markets.find((m) => m.id === trade.market)?.question}</strong>
                      <small>
                        {trade.qty} {trade.side} · {trade.mark}¢
                      </small>
                    </div>
                    <b>{amount(net / 1e6)} tUSD</b>
                  </div>
                ))}
                <div className="row">
                  <span>Lead share</span>
                  <strong>{amount(review.reduce((sum, p) => sum + p.share, 0) / 1e6)} tUSD</strong>
                </div>
                <div className="row">
                  <span>Estimated withdrawal</span>
                  <strong>{amount(review.reduce((sum, p) => sum + p.net, 0) / 1e6)} tUSD</strong>
                </div>
                <div className="row">
                  <button onClick={() => setReview(undefined)}>Cancel</button>
                  <button className="close-all" onClick={() => void closeAll()}>
                    Confirm close all
                  </button>
                </div>
              </section>
            )}
            {busy && !progress && <p role="status">Waiting for wallet or Devnet confirmation…</p>}
            {!shown.length && <p>{tab === "History" ? "No closed positions yet." : "No open " + tab.toLowerCase() + "."}</p>}
            {!review &&
              shown.map((p) => {
                const share = profitShare(rows, p);
                const net = p.pnl === null ? null : p.pnl / 100 - (p.fee + p.share) / 1e6;
                return (
                  <article key={p.position} id={"position-" + p.position} tabIndex={-1} className="dn-position">
                    <div className="row">
                      <strong>{data.markets.find((m) => m.id === p.market)?.question}</strong>
                      <b className={(net ?? 0) < 0 ? "NO" : "YES"}>
                        {net === null ? "—" : (net > 0 ? "+" : "") + amount(net) + " tUSD"}
                      </b>
                    </div>
                    <small>
                      {p.owner !== address ? "@" + p.handle + " · " : ""}
                      {p.leader && p.owner === address ? "Copy of " + short(p.leader) + " · " : ""}
                      {new Date(p.opened).toLocaleString()} · {p.closed ? "Closed" : "Open"}
                    </small>
                    {p.owner === address && !p.closed && (
                      <div>
                        {published === p.position ? (
                          <small>Shared on Discover</small>
                        ) : draft?.position === p.position ? (
                          <form
                            className="dn-order"
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const body = new FormData(e.currentTarget).get("body");
                              wait(true);
                              warn("");
                              try {
                                const res = await fetch("/api/social", {
                                  method: "POST",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ action: "studioShare", address, ...draft, body }),
                                });
                                if (!res.ok) throw Error("Could not share. Check your open position.");
                                publish(p.position);
                                edit(undefined);
                              } catch (e) {
                                warn(e instanceof Error ? e.message : "Unable to share");
                              } finally {
                                wait(false);
                              }
                            }}
                          >
                            <textarea name="body" aria-label="Your reasoning" required maxLength={500} />
                            <div className="row">
                              <button type="button" onClick={() => edit(undefined)}>
                                Cancel
                              </button>
                              <button type="submit" className="primary">
                                Publish position
                              </button>
                            </div>
                          </form>
                        ) : (
                          <button
                            type="button"
                            onClick={() => edit({ position: p.position, intent: crypto.randomUUID() })}
                          >
                            Share position
                          </button>
                        )}
                      </div>
                    )}
                    {p.fee > 0 && <small>Post order · Fee {p.fee / 1e6} tUSD</small>}
                    <div className="row">
                      <span>
                        <b className={p.side}>
                          {p.qty} {p.side}
                        </b>{" "}
                        · Entry {p.entry}¢ → {p.closed ? "Exit" : "Mark"}{" "}
                        {p.mark === null ? "—" : p.mark + "¢"}
                      </span>
                      {p.owner === address && !p.closed && (
                        <button
                          onClick={() => {
                            if (
                              confirm(
                                "Close " +
                                  p.qty +
                                  " " +
                                  p.side +
                                  " at " +
                                  p.mark +
                                  "¢ and withdraw " +
                                  amount((p.qty * p.mark!) / 100 - share / 1e6) +
                                  " tUSD to your wallet?" +
                                  (share ? " Lead share " + amount(share / 1e6) + " tUSD." : ""),
                              )
                            )
                              void sign({ kind: "close", position: p.position, price: p.mark, share });
                          }}
                        >
                          Close &amp; withdraw
                        </button>
                      )}
                    </div>
                    <div className="row">
                      <Tx sig={p.signature} label="Entry TX" />
                      {p.exitTx && <Tx sig={p.exitTx} label="Exit TX" />}
                      {isLead && p.owner === address && (
                        <small>
                          {copies.filter((c) => c.copied === p.position && !c.closed).length} active copies
                        </small>
                      )}
                    </div>
                  </article>
                );
              })}
          </fieldset>
        </>
      )}
    </div>
  );
}
