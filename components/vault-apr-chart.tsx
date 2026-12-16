"use client";

import { useState, type PointerEvent } from "react";
import { DAY_MS, type AprPoint } from "../lib/vault-apr";
import { percent } from "./live-lending";

const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function AprPlot({ points, start, end }: { points: AprPoint[]; start: number; end: number }) {
  const [selection, setSelection] = useState<number>();
  const selected = points.find(point => point.day === selection) ?? points[points.length - 1];
  const rates = points.map(point => point.apr);
  const low = Math.min(...rates);
  const high = Math.max(...rates);
  const padding = Math.max((high - low) * 0.12, 0.0002);
  const bottom = low - padding;
  const top = high + padding;
  const x = (day: number) => 100 * (day - start) / (end - start);
  const y = (apr: number) => 100 * (top - apr) / (top - bottom);
  const segments: AprPoint[][] = [];
  for (const point of points) {
    const last = segments.at(-1);
    if (!last || point.day - last[last.length - 1].day > DAY_MS) segments.push([point]);
    else last.push(point);
  }
  function inspect(event: PointerEvent<HTMLDivElement>) {
    const box = event.currentTarget.getBoundingClientRect();
    const day = start + (event.clientX - box.left) / box.width * (end - start);
    const nearest = points.reduce((a, b) => Math.abs(a.day - day) <= Math.abs(b.day - day) ? a : b);
    setSelection(nearest.day);
  }
  const label = date.format(selected.day) + " · " + percent.format(selected.apr);

  return <div className="apr-plot">
    <div className="apr-line" role="slider" tabIndex={0} aria-label="Daily estimated lending APR"
      aria-valuemin={0} aria-valuemax={points.length - 1} aria-valuenow={points.indexOf(selected)}
      aria-valuetext={label}
      onKeyDown={event => {
        const index = points.indexOf(selected);
        const targets: Record<string, number> = {
          ArrowLeft: index - 1, ArrowDown: index - 1, ArrowRight: index + 1, ArrowUp: index + 1,
          Home: 0, End: points.length - 1,
        };
        if (event.key in targets) {
          event.preventDefault();
          setSelection(points[Math.max(0, Math.min(points.length - 1, targets[event.key]))].day);
        }
      }}
      onFocus={() => setSelection(selected.day)} onBlur={() => setSelection(undefined)}
      onPointerMove={inspect} onPointerDown={inspect}
      onPointerLeave={event => { if (event.pointerType === "mouse") setSelection(undefined); }}>
      {[high, (low + high) / 2, low].map((value, index) => (low !== high || index === 1) &&
        <span key={index} className="apr-guide" style={{ top: y(value) + "%" }}><span>{percent.format(value)}</span></span>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <defs><linearGradient id="apr-fill" x1="0" y1="0" x2="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".25" /><stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient></defs>
        {segments.map(segment => {
          const first = segment[0];
          const path = segment.map(point => x(point.day) + "," + y(point.apr)).join(" ");
          return <g key={first.day}>
            <polygon points={x(first.day) + ",100 " + path + " " + x(segment[segment.length - 1].day) + ",100"} fill="url(#apr-fill)" />
            <polyline points={path} stroke="currentColor" strokeWidth="2.2" fill="none"
              strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          </g>;
        })}
      </svg>
      {segments.filter(segment => segment.length === 1).map(([point]) => <i key={point.day} className="apr-dot"
        style={{ left: x(point.day) + "%", top: y(point.apr) + "%" }} />)}
      <i className="apr-dot active" style={{ left: x(selected.day) + "%", top: y(selected.apr) + "%" }} />
      {selection !== undefined && <>
        <span className="apr-cursor" style={{ left: x(selected.day) + "%" }} />
        <span className="apr-tooltip" style={{ left: `clamp(62px, ${x(selected.day)}%, 100% - 62px)`,
          top: y(selected.apr) > 50 ? "0" : "70%" }}>{label}</span>
      </>}
    </div>
    <div className="apr-dates">{[0, 1, 2, 3].map(i => <span key={i}>{date.format(start + Math.round((end - start) / DAY_MS * i / 3) * DAY_MS)}</span>)}</div>
  </div>;
}

export function VaultAprChart({ history }: { history?: AprPoint[] }) {
  const [range, setRange] = useState(30);
  const today = history?.at(-1)?.day ?? 0;
  const start = today - (range - 1) * DAY_MS;
  const points = (history ?? []).filter(p => p.day >= start);
  const average = points.reduce((sum, point) => sum + point.apr, 0) / points.length;
  return <div className="apr-chart">
    <div className="apr-head">
      <div><span>Lending APR <small>Est.</small></span>
        <strong>{points.length ? percent.format(average) : "—"}</strong>
      </div>
      <div className="apr-ranges" role="group" aria-label="APR history range">
        {[7, 30, 90].map(days => <button type="button" key={days} aria-pressed={range === days}
          onClick={() => setRange(days)}>{days}D</button>)}
      </div>
    </div>
    {points.length > 1 ? <AprPlot key={range} points={points} start={start} end={today} /> :
      <p role="status" className="apr-empty">{"Waiting for pool fee history"}</p>}
    <p className="apr-note">Annualized average of daily loan fees relative to pool assets. Includes today so far.</p>
  </div>;
}
