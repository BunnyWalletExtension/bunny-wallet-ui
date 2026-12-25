import { useEffect, useId, useState } from "react";
import { leadHistory, type Observation } from "../lib/lead-history";

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", signDisplay: "exceptZero" });
const stamp = (at: number) =>
  new Date(at).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

export function LeadChart({
  address,
  id,
  version,
  observations,
}: {
  address: string;
  id: string;
  version: string | null;
  observations?: Observation[];
}) {
  const gradient = useId();
  const [rows, setRows] = useState<Observation[]>();
  const [failed, setFailed] = useState(false);
  const [retry, again] = useState(0);
  const hasCost = observations?.some(row => Number(row.cost) > 0);
  const [chosen, select] = useState<"total" | "realized" | "cost">();
  const metric = chosen ?? (hasCost && observations?.every(row => row.total === "0") ? "cost" : "total");
  const isCost = metric === "cost";
  const format = (cents: number) => isCost ? (cents / 100).toFixed(2) + " tUSD" : usd.format(cents / 100);
  const [days, range] = useState(0);
  const [cursor, point] = useState<number>();
  useEffect(() => {
    if (observations) return;
    const controller = new AbortController();
    setFailed(false);
    fetch("/api/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "performance", address, id }),
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const result = await res.json();
        if (!controller.signal.aborted) {
          setRows(result);
          point(undefined);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => controller.abort();
  }, [id, address, version, retry, observations]);
  const { points, drawdown } = leadHistory(observations ?? rows ?? [], metric, days, Date.now());
  const last = points.length - 1;
  const index = Math.min(cursor ?? last, last);
  const selected = points[index];
  const low = points.reduce((a, p) => Math.min(a, p.value), 0);
  const high = points.reduce((a, p) => Math.max(a, p.value), 0);
  const x = (i: number) => (last > 0 ? (i * 100) / last : 50);
  const y = (value: number) => (high === low ? 50 : 8 + (84 * (high - value)) / (high - low));
  const path = points.map(({ value }, i) => (i ? "L" : "M") + x(i) + " " + y(value)).join(" ");
  const tone = isCost ? "#bca6ff" :
    (points[last]?.value ?? 0) < 0 ? "#ff94a9" : (points[last]?.value ?? 0) > 0 ? "#62e6b1" : "#baa7ff";
  return (
    <div className="lead-chart">
      <div className="lc-controls">
        <div>
          {(["total", "realized", "cost"] as const).filter(m => m !== "cost" || hasCost).map((m) => (
            <button
              type="button"
              key={m}
              aria-pressed={metric === m}
              onClick={() => {
                select(m);
                point(undefined);
              }}
            >
              {m === "total" ? "Total P&L" : m === "cost" ? "Open cost" : "Realized"}
            </button>
          ))}
        </div>
        <div>
          {[7, 30, 90, 0].map((d) => (
            <button
              type="button"
              key={d}
              aria-pressed={days === d}
              onClick={() => {
                range(d);
                point(undefined);
              }}
            >
              {d ? d + "D" : "All"}
            </button>
          ))}
        </div>
      </div>
      {failed ? (
        <button onClick={() => again(retry + 1)}>Retry chart</button>
      ) : !rows && !observations ? (
        <small>Loading performance…</small>
      ) : !selected ? (
        <small>No recorded P&amp;L updates in this period.</small>
      ) : (
        <>
          <div className="lc-readout">
            <b style={{ color: isCost ? tone : selected.value < 0 ? "#ff94a9" : selected.value > 0 ? "#62e6b1" : "inherit" }}>
              {format(selected.value)}
            </b>
            <small>{stamp(selected.at)}</small>
          </div>
          <div
            className="lc-plot"
            onPointerLeave={() => point(undefined)}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              point(Math.max(0, Math.min(last, Math.round(((e.clientX - rect.left) * last) / rect.width))));
            }}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                  <stop stopColor={tone} stopOpacity=".25" />
                  <stop offset="1" stopColor={tone} stopOpacity="0" />
                </linearGradient>
              </defs>
              {[8, 50, 92].map((n) => (
                <path key={n} d={"M0 " + n + " H100"} stroke="#343741" vectorEffect="non-scaling-stroke" />
              ))}
              <path
                d={"M0 " + y(0) + " H100"}
                stroke="#828697"
                strokeDasharray="3 4"
                vectorEffect="non-scaling-stroke"
              />
              {last > 0 && <path d={path + " L100 100 H0 Z"} fill={"url(#" + gradient + ")"} />}
              <path
                d={path}
                stroke={tone}
                strokeWidth="2.3"
                fill="none"
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
              <path
                d={"M" + x(index) + " 0 V100"}
                stroke={tone}
                strokeOpacity=".55"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            {points.length <= 24 &&
              points.map((p, i) => (
                <i
                  key={p.at}
                  style={{ left: x(i) + "%", top: y(p.value) + "%", background: tone, width: 7, height: 7 }}
                />
              ))}
            <i style={{ left: x(index) + "%", top: y(selected.value) + "%", background: tone }} />
            {last > 0 && (
              <input
                type="range"
                min={0}
                max={last}
                value={index}
                aria-label={isCost ? "Open cost by recorded update" : "P&L by recorded update"}
                aria-valuetext={stamp(selected.at) + " " + format(selected.value)}
                onChange={(e) => point(+e.target.value)}
                onBlur={() => point(undefined)}
              />
            )}
          </div>
          <div className="lc-readout">
            <small>
              Update {index + 1} of {points.length}{selected.fill && " · " + selected.fill}
            </small>
            {isCost ? <small>Peak open cost {format(high)}</small> : <small title="Largest drop from a previous peak across recorded updates">
              Max drawdown {usd.format(-drawdown / 100)}
            </small>}
          </div>
        </>
      )}
    </div>
  );
}
