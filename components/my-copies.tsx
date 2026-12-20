import { useState } from "react";
import { Copy, Layers3, ChartNoAxesCombined, Users, Check, ArrowRight } from "lucide-react";
import { Avatar } from "./community-profile";
import type { CommunityData as Data } from "./community-feed";
import { copyContracts } from "../lib/community-price";

const usd = (amount: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount / 100);
const signed = (amount: number) => (amount > 0 ? "+" : "") + usd(amount);
const tone = (amount: number) => (amount > 0 ? "gain" : amount < 0 ? "loss" : "");
const date = (ms: string) =>
  new Date(+ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
type Sub = Data["subscriptions"][number];
type Lot = Data["lots"][number];
type Props = {
  data: Data;
  initialLead: string;
  run: (action: string, args: Record<string, unknown>) => void;
  withdraw: (id: string) => void;
  share: (lot: Lot) => void;
  find: () => void;
};
export function MyCopies({ data, initialLead, run, withdraw, share, find }: Props) {
  const { subscriptions, lots, members, strategies, posts, markets, attempts, withdrawals } = data;
  const [selected, select] = useState(initialLead);
  const [tab, change] = useState("Open");
  const [past, expand] = useState(data.isLead);
  const sub = (id: string) => subscriptions.find((s) => s.id === id)!;
  const strategy = (s: Sub) => strategies.find((t) => t.id === s.strategy_id)!;
  const lead = (s: Sub) => members.find((m) => m.id === strategy(s).creator)!;
  const post = (id: string) => posts.find((p) => p.id === id)!;
  const market = (id: string) => markets.find((m) => m.id === post(id).market_id)!;
  const price = (id: string) => (post(id).side === "YES" ? market(id).yes : 100 - market(id).yes);
  const current = subscriptions.filter((s) => s.mode !== "stopped");
  const stopped = subscriptions.filter((s) => s.mode === "stopped");
  const copied = lots.filter((l) => l.subscription);
  const pnl = (l: Lot) => ((l.exit_price ?? price(l.post)) - l.entry) * l.qty - l.fee;
  const openPnl = (list: Lot[]) => list.reduce((n, l) => n + (l.exit_price === null ? pnl(l) : 0), 0);
  const active = subscriptions.find((s) => s.id === selected);
  const shown = copied.filter((l) => !active || l.subscription === active.id);
  const open = shown.filter((l) => l.exit_price === null),
    closed = shown.filter((l) => l.exit_price !== null);
  const activity = attempts.filter((a) => !active || a.subscription_id === active.id);
  const pending = activity.filter((a) => a.status === "pending");
  const totalOpen = copied.filter((l) => l.exit_price === null);
  const totalPnl = openPnl(totalOpen);
  const realized = subscriptions.reduce((sum, s) => sum + Number(s.realized), 0);
  const summary = [
    { label: "Copying now", v: new Set(current.map((s) => lead(s).id)).size, Icon: Users },
    { label: "Open copies", v: totalOpen.length, Icon: Layers3 },
    {
      label: "Open P&L",
      v: signed(totalPnl),
      color: tone(totalPnl),
      Icon: ChartNoAxesCombined,
    },
    { label: "Realized P&L", v: signed(realized), color: tone(realized), Icon: Check },
  ];
  const mode = (s: Sub) =>
    s.mode === "stopped" ? "Stopped" : s.trial ? "Trial" : s.mode === "auto" ? "Auto" : "Manual";
  function filter(id: string) {
    select(id);
    change("Open");
  }
  function traderButton(s: Sub) {
    const rows = copied.filter((l) => l.subscription === s.id);
    const profit = +s.realized + openPnl(rows);
    return (
      <button
        className="mc-person"
        key={s.id}
        aria-pressed={active?.id === s.id}
        onClick={() => filter(s.id)}
      >
        <Avatar person={lead(s)} />
        <span>
          <strong title={"@" + lead(s).handle}>@{lead(s).handle}</strong>
          <small>
            {mode(s)} · {rows.filter((l) => l.exit_price === null).length} open · {usd(+s.budget_cents)}
          </small>
        </span>
        <b data-tone={tone(profit)}>{signed(profit)}</b>
      </button>
    );
  }
  function position(l: Lot) {
    const s = sub(l.subscription),
      p = post(l.post),
      mark = l.exit_price ?? price(l.post),
      profit = pnl(l);
    const isOpen = l.exit_price === null;
    return (
      <div key={l.id} className="mc-lot">
        <div className="row">
          <button className="bare" onClick={() => filter(s.id)}>
            <Avatar person={lead(s)} />@{lead(s).handle}
          </button>
          <small>
            {date(isOpen ? l.opened : l.closed!)} · {mode(s)}
          </small>
        </div>
        <strong>{market(l.post).question}</strong>
        <div className="row mc-price">
          <span>
            <b className={p.side}>
              {l.qty} {p.side}
            </b>{" "}
            · Entry {l.entry}¢ <ArrowRight size={13} /> {isOpen ? "Now" : "Exit"} {mark}¢
          </span>
          <b data-tone={tone(profit)}>
            {signed(profit)}{" "}
            <span>
              ({profit > 0 ? "+" : ""}
              {((profit * 100) / (l.entry * l.qty + l.fee)).toFixed(2)}%)
            </span>
          </b>
        </div>
        <div className="row">
          <small>
            Cost {usd(l.qty * l.entry + l.fee)} · Lead {p.qty} at {p.entry}¢
            {p.exit_price !== null ? " · Lead exited" : ""}
          </small>
          {isOpen && (
            <div className="line">
              <button onClick={() => share(l)}>Share position</button>
              <button
                onClick={() => {
                  if (
                    window.confirm("Close only your " + l.qty + " " + p.side + " contracts at " + mark + "¢?")
                  )
                    run("sell", { id: l.id, price: mark });
                }}
              >
                Close at {mark}¢
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }
  function signal(a: Data["attempts"][number]) {
    const s = sub(a.subscription_id),
      p = post(a.post_id),
      mark = price(p.id);
    const available = Math.min(+s.liquid, +s.budget_cents - +s.invested);
    const qty = s.configured
      ? copyContracts(p.qty * a.entry, mark, s.ratio_pct, +s.per_order_cents, available)
      : Math.min(p.qty, Math.floor(Math.min(+s.per_order_cents, available) / mark));
    const warning =
      mark > a.entry + s.max_gap_bp / 100 ? "Above price limit" : qty < 1 ? "Below one contract" : "";
    return (
      <div className="item" key={a.fill_id}>
        <small>
          @{lead(s).handle} · {p.side} · Lead {a.entry}¢ · {a.reason || a.status}
        </small>
        <strong>{market(p.id).question}</strong>
        {a.status === "pending" ? (
          <div className="row">
            <span>
              {warning || qty + " contracts · " + usd(qty * mark)} · Now {mark}¢
            </span>
            <div className="line">
              <button onClick={() => run("decline", { id: a.fill_id, sid: s.id })}>Decline</button>
              <button
                className="primary"
                disabled={!!warning}
                onClick={() => run("accept", { id: a.fill_id, sid: s.id, price: mark })}
              >
                Accept
              </button>
            </div>
          </div>
        ) : a.price_bp ? (
          <small>Copied at {a.price_bp / 100}¢</small>
        ) : null}
      </div>
    );
  }
  return (
    <div className="my-copies">
      <div className="mc-summary">
        {summary.map(({ label, v, color, Icon }) => (
          <div key={label}>
            <span>
              <Icon size={15} />
              {label}
            </span>
            <b data-tone={color}>{v}</b>
          </div>
        ))}
      </div>
      <div className="mc-layout">
        <div className="mc-pane mc-list">
          <div className="row">
            <h2>{data.isLead ? "Past allocations" : "Traders I copy"}</h2>
            {!data.isLead && (
              <button className="bare" onClick={find}>
                Find traders ↗
              </button>
            )}
          </div>
          <button className="mc-all" aria-pressed={!active} onClick={() => filter("")}>
            <Copy size={16} />
            All copies <span>{copied.length}</span>
          </button>
          {current.map(traderButton)}
          {!data.isLead && !current.length && (
            <small>No active traders. Choose a trader to start copying new orders.</small>
          )}
          {!!stopped.length && (
            <>
              <button className="bare" aria-expanded={past} onClick={() => expand(!past)}>
                Stopped ({stopped.length}) {past ? "−" : "+"}
              </button>
              {(past || active?.mode === "stopped") && stopped.map(traderButton)}
            </>
          )}
          <small>P&amp;L before profit sharing</small>
        </div>
        <div className="mc-pane">
          {active ? (
            <div className="mc-detail">
              <div className="row">
                <h2>@{lead(active).handle}</h2>
                <small>
                  {mode(active)} · Since {date(active.start_ms)}
                </small>
              </div>
              <div className="mc-funds">
                {[
                  ["Allocated", usd(+active.budget_cents)],
                  ["Invested", usd(+active.invested)],
                  ["Open P&L", signed(openPnl(open))],
                  ["Realized", signed(+active.realized)],
                ].map(([k, v]) => (
                  <span key={k}>
                    <small>{k}</small>
                    <b>{v}</b>
                  </span>
                ))}
              </div>
              <small>
                {active.configured
                  ? active.ratio_pct === null
                    ? "Fixed amount"
                    : active.ratio_pct + "% of lead"
                  : "Match quantity"}{" "}
                · {usd(+active.per_order_cents)} per order max · +{active.max_gap_bp / 100}¢ gap{" "}
                {active.stop_cents && " · Stop " + usd(active.stop_cents)}
                {active.triggered_ms && " · Loss limit reached"}
              </small>
              <div className="line">
                <button className="primary" disabled={+active.gross <= 0} onClick={() => withdraw(active.id)}>
                  Withdraw {usd(+active.gross)}
                </button>
                {active.mode !== "stopped" && (
                  <button
                    onClick={() => {
                      if (
                        window.confirm(
                          "Stop new copies? Open positions stay under your control. Withdraw available funds separately.",
                        )
                      )
                        run("stop", { id: active.id });
                    }}
                  >
                    Stop copy
                  </button>
                )}
                <button className="bare" onClick={() => filter("")}>
                  All traders
                </button>
              </div>
            </div>
          ) : (
            <div className="row">
              <h2>Copied positions</h2>
              <small>{usd(totalOpen.reduce((sum, l) => sum + l.entry * l.qty, 0))} invested</small>
            </div>
          )}
          <div className="mc-tabs">
            {["Open", "Closed", "Activity"].map((t) => (
              <button key={t} aria-pressed={tab === t} onClick={() => change(t)}>
                {t} {t === "Open" ? open.length : t === "Closed" ? closed.length : activity.length}
              </button>
            ))}
          </div>
          {pending.length > 0 && tab !== "Activity" && (
            <button className="mc-pending" onClick={() => change("Activity")}>
              {pending.length} awaiting approval →
            </button>
          )}
          {tab === "Activity" ? (
            <>
              {pending.map(signal)}
              {activity.filter((a) => a.status !== "pending").map(signal)}
              {!activity.length && <p>No signals yet.</p>}
              {withdrawals
                .filter((w) => !active || w.subscription_id === active.id)
                .map((w) => (
                  <div key={w.id} className="item">
                    Withdrawal · @{lead(sub(w.subscription_id)).handle}
                    <small>
                      {date(w.paid_ms)} · Received {usd(+w.gross - +w.lead_fee)} · Lead share{" "}
                      {usd(+w.lead_fee)}
                    </small>
                  </div>
                ))}
            </>
          ) : (tab === "Open" ? open : closed).length ? (
            (tab === "Open" ? open : closed).map(position)
          ) : (
            <div className="mc-empty">
              <Layers3 size={27} />
              <strong>No {tab.toLowerCase()} copies</strong>
              <small>
                {tab === "Open" ? "New copied orders will appear here." : "Closed copies will appear here."}
              </small>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
