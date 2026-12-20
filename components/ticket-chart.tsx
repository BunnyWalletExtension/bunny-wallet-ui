"use client";
import { useEffect, useId, useState } from "react";
import { recordedHistory, type TicketMarket } from "../lib/ticket-history";
import type { Books } from "../lib/poly-fill";
type Side = "YES" | "NO";
type Prices = { yes: number | null; no: number | null };
type ChartData = Prices & {
  start: number;
  end: number;
  bars: (Prices & { time: number })[] | null;
  ordinal?: boolean;
};
export type Detail = ChartData & {
  books?: Books;
  feeRate?: number | null;
  yesBid?: number | null;
  observed?: number;
  conditionId?: string;
  closeAt: string;
};
export async function detail(ticker: string, range?: number, signal?: AbortSignal): Promise<Detail> {
  const response = await fetch(
    "/api/market-detail?ticker=" +
      encodeURIComponent(ticker) +
      (range === 0 ? "&range=all" : range ? "&range=" + range : ""),
    { cache: "no-store", signal },
  );
  const data = await response.json();
  if (!response.ok || data.result) throw Error(data.error ?? "Market resolved.");
  return data;
}

export const cents = (n?: number | null) => (n == null ? "—" : Number((n * 100).toFixed(2)) + "¢");
function ChartPeriod({
  range,
  change,
  disabled = false,
  all = false,
}: {
  range: number;
  change: (days: number) => void;
  disabled?: boolean;
  all?: boolean;
}) {
  return (
    <div className="chart-toolbar">
      <strong>Price history</strong>
      <div className="ticket-options" role="group" aria-label="Chart period">
        {(all ? [0, 1, 7, 30] : [1, 7, 30]).map((d) => (
          <button
            type="button"
            key={d}
            disabled={disabled}
            aria-pressed={range === d}
            onClick={() => change(d)}
          >
            {d ? d + "D" : "All"}
          </button>
        ))}
      </div>
    </div>
  );
}
const date = (time: number) =>
  new Date(time * 1000).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
function Chart({ data, side, poly }: { data: ChartData; side: Side; poly: boolean }) {
  const gradient = useId();
  const label = poly ? "price" : "ask";
  const key = side === "YES" ? "yes" : "no";
  const [hover, setHover] = useState<number>();
  const points = [...(data.bars ?? []), { ...data, time: data.end }].flatMap((b) => {
    const v = b[key];
    return v === null
      ? []
      : [{ time: b.time, v, x: (400 * (b.time - data.start)) / (data.end - data.start) }];
  });
  if (points.length < 2)
    return (
      <p className="muted">{data.bars ? "No price history in this period." : "Price history unavailable."}</p>
    );
  const values = points.map((p) => p.v);
  const low = Math.min(...values),
    high = Math.max(...values);
  const y = (v: number) => (high === low ? 70 : 126 - (112 * (v - low)) / (high - low));
  const focus =
    hover === undefined
      ? points[points.length - 1]
      : points.reduce((a, b) => (Math.abs(a.x - hover) < Math.abs(b.x - hover) ? a : b));
  const line = points.map((p) => p.x + "," + y(p.v)).join(" ");
  const stamp = (time: number) =>
    !data.ordinal ? date(time) : time === data.end ? "Latest" : time === 0 ? "Open" : "Quote #" + (time + 1);
  return (
    <div className="ask-chart" data-side={side}>
      <div>
        <b>
          {side} {label} · {cents(focus.v)}
        </b>
        <small>{stamp(focus.time)}</small>
      </div>
      <svg
        role="img"
        aria-label={side + " " + label + " history, low " + cents(low) + ", high " + cents(high)}
        viewBox="0 0 400 140"
        onPointerLeave={() => setHover(undefined)}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          setHover((400 * (e.clientX - box.left)) / box.width);
        }}
      >
        <defs>
          <linearGradient id={gradient} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".28" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M0 14H400 M0 70H400 M0 126H400" stroke="#ffffff20" strokeDasharray="4 4" />
        <polygon
          fill={"url(#" + gradient + ")"}
          points={points[0].x + ",140 " + line + " " + points.at(-1)!.x + ",140"}
        />
        <polyline fill="none" stroke="currentColor" strokeWidth="2" points={line} />
        <path d={`M${focus.x} 0V140`} stroke="currentColor" strokeOpacity=".45" />
        <circle cx={focus.x} cy={y(focus.v)} r="4" fill="currentColor" />
      </svg>
      <div>
        <small>Low {cents(low)}</small>
        <small>High {cents(high)}</small>
      </div>
      <div>
        <small>{stamp(data.start)}</small>
        <small>{stamp(data.end)}</small>
      </div>
    </div>
  );
}

export function PriceHistory({
  data,
  failed,
  side,
  poly,
  range,
  disabled,
  change,
}: {
  data?: ChartData | null;
  failed: boolean;
  side: Side;
  poly: boolean;
  range: number;
  disabled?: boolean;
  change: (days: number) => void;
}) {
  return (
    <>
      <ChartPeriod all={poly} range={range} disabled={disabled} change={change} />
      {data ? (
        <Chart key={range + side} poly={poly} data={data} side={side} />
      ) : (
        <p role="status">{failed ? "Prices unavailable. Select a period to retry." : "Checking prices…"}</p>
      )}
    </>
  );
}

export function MarketChart({ market, side }: { market: TicketMarket; side: Side }) {
  const [period, change] = useState<number>();
  const [remote, setRemote] = useState<ChartData | null>();
  const [revision, retry] = useState(0);
  const poly = market.id.startsWith("PM-");
  const range = period ?? (poly ? 7 : 0);
  useEffect(() => {
    if (!poly) return;
    const controller = new AbortController();
    setRemote(undefined);
    detail(market.id, range, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRemote(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRemote(null);
      });
    return () => controller.abort();
  }, [market.id, poly, range, revision]);
  const data = poly ? remote : recordedHistory(market, range, Date.now());
  return (
    <div className="ticket-history">
      <PriceHistory
        data={data}
        failed={data === null}
        side={side}
        poly
        range={range}
        change={(d) => {
          if (range === d) retry((v) => v + 1);
          else change(d);
        }}
      />
    </div>
  );
}
