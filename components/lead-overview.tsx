"use client";
import { useEffect, useState } from "react";
import { StudioCopySettings } from "./studio-copy-settings";
import { openCopyCost, studioLimit, type StudioLimits } from "../lib/community-price";
import Link from "next/link";
import { Copy, X } from "lucide-react";
import { Avatar, type Member } from "./community-profile";
import { LeadChart } from "./lead-chart";
import type { studioData } from "../lib/studio-chain";
import { performanceTrades, netMicros as net } from "../lib/studio-performance";
import type { Observation } from "../lib/lead-history";

type Studio = Awaited<ReturnType<typeof studioData>>;
type Trade = Studio["positions"][number];
function sum(trades: Trade[]) {
  let value = 0;
  for (const p of trades) {
    const n = net(p);
    if (n === null) return null;
    value += n;
  }
  return value;
}
const money = (value: number | null) =>
  value === null
    ? "—"
    : (value / 1e6).toLocaleString("en-US", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 6,
        signDisplay: "exceptZero",
      });
export function LeadOverview({
  address,
  lead,
  person,
  canCopy,
  isLead,
  plan,
  busy,
  error,
  activate,
  stop,
  close,
}: {
  address: string;
  lead: string;
  person: Member;
  canCopy: boolean;
  isLead: boolean;
  plan?: StudioLimits & { pending: string[] };
  error: string;
  busy: boolean;
  activate: (limits: StudioLimits) => void;
  stop: () => void;
  close: () => void;
}) {
  const [edit, configure] = useState(false);
  const [studio, setStudio] = useState<Studio>();
  const [failed, fail] = useState(false);
  const [revision, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fail(false);
    fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ address, action: "studioRead" }),
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const result: Studio = await response.json();
        if (!controller.signal.aborted) setStudio(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => controller.abort();
  }, [address, revision]);
  const trader = studio?.traders.find((t) => t.address === lead);
  const trades = studio && trader ? performanceTrades(studio.positions, lead, trader.since) : [];
  const active = trades.filter((p) => !p.closed);
  const closed = trades.filter((p) => p.closed);
  const settled = closed.filter((p) => net(p) !== null);
  const total = sum(trades);
  const realized = sum(closed);
  const history: Observation[] = trader?.history ?? [];
  const cost = (rows: Trade[]) => rows.reduce((n, p) => n + Math.round(p.entry * p.qty * 10000), 0);
  const exposure = cost(active);
  const traded = cost(trades);
  const roi = traded && total !== null ? ((100 * total) / traded).toFixed(2) + "%" : "—";
  const stats = [
    ["Return on cost", roi],
    ["Open cost", (exposure / 1e6).toFixed(2) + " tUSD"],
    ["Avg. entry size", trades.length ? (traded / 1e6 / trades.length).toFixed(2) + " tUSD" : "—"],
    ["Profit share", "10%"],
  ];
  return (
    <div className="lead-preview onchain-lead">
      <div className="row">
        <div className="line">
          <Avatar person={person} />
          <div>
            <strong>@{person.handle}</strong>
            <small>Lead trader · tUSD{trader && " · Since " + new Date(trader.since).toLocaleDateString()}</small>
          </div>
        </div>
        <button aria-label="Close" onClick={close}>
          <X size={17} />
        </button>
      </div>
      {!edit && person.bio && <small>{person.bio}</small>}
      {edit && canCopy ? (
        <StudioCopySettings
          plan={plan}
          busy={busy}
          error={error}
          activate={activate}
          back={() => configure(false)}
          balance={studio?.balance}
          used={studio && openCopyCost(studio.positions, address, lead).cost}
        />
      ) : (
        <>
          {failed ? (
            <button onClick={() => retry((n) => n + 1)}>Retry loading performance</button>
          ) : !studio ? (
            <small role="status">Loading lead trades…</small>
          ) : !trades.length ? (
            <small>No confirmed lead trades yet.</small>
          ) : (
            <>
              <div className="copy-stats">
                <div>
                  <small>Total P&amp;L</small>
                  <strong className={total === null ? "" : total < 0 ? "NO" : "YES"}>{money(total)}</strong>
                </div>
                <div>
                  <small>Win rate</small>
                  <strong>
                    {settled.length
                      ? Math.round((100 * settled.filter((p) => net(p)! > 0).length) / settled.length) + "%"
                      : "—"}
                  </strong>
                </div>
                <div>
                  <small>Copiers</small>
                  <strong>{trader?.copiers ?? 0}</strong>
                </div>
              </div>
              <div className="row">
                <small>Realized {money(realized)}</small>
                <small>Open P&amp;L {money(sum(active))}</small>
              </div>
              <div className="lead-detail-grid">
                {stats.map(([label, value]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>{value}</strong>
                  </div>
                ))}
              </div>
              {history.length > 0 && (
                <LeadChart address={address} id={lead} version={null} observations={history} />
              )}
              <div className="row">
                <h3>Trade history</h3>
                <small>
                  {active.length} open · {closed.length} closed
                </small>
              </div>
              <div className="lead-trades">
                {[...active, ...closed].map((p) => {
                  const block = plan && studioLimit(plan, p, studio.positions, address).reason;
                  const copied = studio.positions.some(
                    (c) => c.owner === address && c.copied === p.position && !c.closed,
                  );
                  return (
                    <section key={p.position}>
                      <small>
                        {plan?.pending.includes(p.position) && <b className="YES">New · </b>}
                        {new Date(p.opened).toLocaleString()} · {p.closed ? "Closed" : "Open"}
                      </small>
                      <strong>{studio.markets.find((m) => m.id === p.market)?.question}</strong>
                      <div className="row">
                        <span>
                          <b className={p.side}>
                            {p.qty} {p.side}
                          </b>{" "}
                          · {p.entry}¢ → {p.mark === null ? "—" : p.mark + "¢"}
                        </span>
                        <b className={(net(p) ?? 0) < 0 ? "NO" : "YES"}>{money(net(p))} tUSD</b>
                      </div>
                      {canCopy &&
                        !p.closed &&
                        (block && !copied ? (
                          <small>{block}</small>
                        ) : (
                          <Link
                            className="copy-link"
                            href={
                              copied
                                ? "/copy-trade"
                                : "/copy-trade?copy=" + encodeURIComponent(p.position)
                            }
                          >
                            <Copy size={15} />
                            {copied ? "Manage copy" : "Copy position"}
                          </Link>
                        ))}
                    </section>
                  );
                })}
              </div>
            </>
          )}
          {error && <small role="alert">{error}</small>}
          {plan ? (
            <div className="plan-controls">
              <small>
                Copy active · {plan.ratio_pct === null ? "Fixed" : plan.ratio_pct + "%"} ·{" "}
                {(plan.cap_cents / 100).toFixed(2)} tUSD per trade
              </small>
              <div className="row">
                {canCopy && (
                  <button className="primary" disabled={busy} onClick={() => configure(true)}>
                    Edit settings
                  </button>
                )}
                <button
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Stop new copy signals? Open positions will stay open.")) stop();
                  }}
                >
                  Stop copy
                </button>
              </div>
            </div>
          ) : (
            <div className="plan-controls">
              <button className="primary" disabled={!canCopy || busy} onClick={() => configure(true)}>
                <Copy size={16} />
                Activate copy trade
              </button>
              {!canCopy && (
                <small>{isLead ? "Lead traders cannot copy other traders." : "New copies paused."}</small>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
