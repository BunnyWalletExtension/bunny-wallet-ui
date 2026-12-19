"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { pnlHistory, pnlRanges, type DailyPnl, type PnlRange } from "../lib/pnl-history";
import type { Ledger } from "../lib/strategies";

const signed = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits:6, signDisplay: "exceptZero" });
const axisMoney = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2, minimumFractionDigits: 0,
});
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const formatMoney = (cents: number) => signed.format(cents / 100);
const signal = (value: number) => value < 0 ? "loss" : value > 0 ? "gain" : "flat";
const LEFT = 61, RIGHT = 15, TOP = 14, BOTTOM = 27;
type ChartMode = "cumulative" | "pnl";

function drawPlot(canvas: HTMLCanvasElement, days: DailyPnl[], mode: ChartMode, selected: number) {
  const { width, height } = canvas.getBoundingClientRect();
  if (width <= LEFT + RIGHT || height <= TOP + BOTTOM) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const pixelsWide = Math.round(width * ratio), pixelsHigh = Math.round(height * ratio);
  if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
    canvas.width = pixelsWide;
    canvas.height = pixelsHigh;
  }
  const pen = canvas.getContext("2d");
  if (!pen) return;
  pen.setTransform(ratio, 0, 0, ratio, 0, 0);
  pen.clearRect(0, 0, width, height);

  const values = days.map((day) => day[mode]);
  const minimum = Math.min(0, ...values), maximum = Math.max(0, ...values);
  const rough = Math.max(1, (maximum - minimum) / 4);
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const quantum = ([1, 2, 5, 10].find((step) => step * magnitude >= rough) ?? 10) * magnitude;
  const low = Math.floor(minimum / quantum) * quantum - (maximum === 0 ? quantum : 0);
  const high = Math.ceil(maximum / quantum) * quantum + (minimum === 0 ? quantum : 0);
  const plotWidth = width - LEFT - RIGHT;
  const plotHeight = height - TOP - BOTTOM;
  const x = (index: number) => LEFT + (index + .5) / days.length * plotWidth;
  const y = (amount: number) => TOP + (high - amount) / (high - low) * plotHeight;
  const zero = y(0);

  pen.font = '11px "Geist Variable", sans-serif';
  pen.textAlign = "right";
  pen.textBaseline = "middle";
  for (let value = low; value <= high; value += quantum) {
    const guide = y(value);
    pen.strokeStyle = value === 0 ? "#525978" : "#293044";
    pen.setLineDash(value === 0 ? [] : [3, 5]);
    pen.beginPath(); pen.moveTo(LEFT, guide); pen.lineTo(width - RIGHT, guide); pen.stroke();
    pen.fillStyle = "#a6acbe";
    pen.fillText(axisMoney.format(value / 100), LEFT - 9, guide);
  }
  pen.setLineDash([]);

  if (mode === "pnl") {
    const barWidth = Math.min(21, plotWidth / days.length * .62);
    values.forEach((value, index) => {
      pen.fillStyle = value < 0 ? "#ff7585" : value > 0 ? "#5ae0a0" : "#4d536c";
      pen.globalAlpha = index === selected ? 1 : .75;
      pen.fillRect(x(index) - barWidth / 2, Math.min(y(value), zero), barWidth, Math.max(1, Math.abs(y(value) - zero)));
    });
    pen.globalAlpha = 1;
  } else {
    const trace = () => values.forEach((value, index) => {
      if (index === 0) pen.moveTo(x(index), y(value));
      else pen.lineTo(x(index), y(value));
    });
    const fill = pen.createLinearGradient(0, TOP, 0, TOP + plotHeight);
    fill.addColorStop(0, "#5ae0a043");
    fill.addColorStop(1, "#5ae0a004");
    pen.beginPath(); trace(); pen.lineTo(x(values.length - 1), zero); pen.lineTo(x(0), zero); pen.closePath();
    pen.fillStyle = fill; pen.fill();
    pen.beginPath(); trace(); pen.strokeStyle = "#63e7b0"; pen.lineWidth = 2;
    pen.lineJoin = "round"; pen.stroke();
  }

  const tickCount = width >= 625 ? 6 : width >= 410 ? 4 : 2;
  pen.textAlign = "center";
  pen.fillStyle = "#a6acbe";
  for (let tick = 0; tick < tickCount; tick++) {
    const index = Math.round(tick * (days.length - 1) / (tickCount - 1));
    const label = shortDate.format(new Date(days[index].day));
    const labelX = Math.max(22, Math.min(width - 22, x(index)));
    pen.fillText(label, labelX, height - 7);
  }

  pen.lineWidth = 1;
  pen.strokeStyle = "#7b9b98";
  pen.setLineDash([3, 4]);
  pen.beginPath(); pen.moveTo(x(selected), TOP); pen.lineTo(x(selected), height - BOTTOM); pen.stroke();
  pen.setLineDash([]);
  pen.beginPath(); pen.arc(x(selected), y(values[selected]), 4.5, 0, Math.PI * 2);
  pen.fillStyle = "#c2fa74"; pen.fill();
}

export function PnlHistory({ ledger,openPnl,chain }: { ledger: Ledger;openPnl:number|null;chain:{pnl:number;settledAt?:number}[] }) {
  const [now, setNow] = useState<number>();
  const [range, setRange] = useState<PnlRange>(30);
  const [mode, setMode] = useState<ChartMode>("cumulative");
  const [selectedDay, setSelectedDay] = useState<string>();
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const history = now !== undefined ? pnlHistory(ledger, range, now,chain) : null;
  const days = history?.days;
  const last = days?.at(-1);
  // Open trades are a current snapshot, never historical realized income.
  const marked=mode==="cumulative" && openPnl!==null && openPnl!==0;
  if(last && marked)last.cumulative+=openPnl;
  const selectedIndex = days?.findIndex(({ day }) => day === selectedDay) ?? -1;
  const selected = selectedIndex < 0 ? (days?.length ?? 1) - 1 : selectedIndex;
  const point = days?.[selected];

  useEffect(() => {
    const plot = canvas.current;
    if (!plot || !days) return;
    const draw = () => drawPlot(plot, days, mode, selected);
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(plot);
    return () => observer.disconnect();
  }, [days, mode, selected]);

  return <section className="pnl-card" aria-labelledby="pnl-title">
    <header className="pnl-header">
      <div>
        <h2 id="pnl-title">{marked?"P&L incl. open":"Realized P&L"} · {range}D</h2>
        <strong data-signal={signal(last?.cumulative ?? 0)}>{last ? formatMoney(last.cumulative) : "—"}</strong>
      </div>
      <div className="pnl-filters">
        <div className="pnl-toggle" role="group" aria-label="P&L date range">
          {pnlRanges.map((days) => <button type="button" key={days} aria-pressed={range === days}
            onClick={() => { setRange(days); setSelectedDay(undefined); }}>{days}D</button>)}
        </div>
        <div className="pnl-toggle" role="group" aria-label="P&L chart view">
          <button type="button" aria-pressed={mode === "cumulative"} onClick={() => setMode("cumulative")}>Cumulative</button>
          <button type="button" aria-pressed={mode === "pnl"} onClick={() => setMode("pnl")}>Daily</button>
        </div>
      </div>
    </header>
    {days ? <canvas className="pnl-canvas" ref={canvas} aria-hidden="true"
      onPointerLeave={event => { if (event.pointerType === "mouse") setSelectedDay(undefined); }}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const { left, width } = event.currentTarget.getBoundingClientRect();
        const index = Math.floor((event.clientX - left - LEFT) / (width - LEFT - RIGHT) * days.length);
        if (days[index] && days[index].day !== point?.day) setSelectedDay(days[index].day);
      }}
      onPointerDown={(event) => {
        const { left, width } = event.currentTarget.getBoundingClientRect();
        const index = Math.floor((event.clientX - left - LEFT) / (width - LEFT - RIGHT) * days.length);
        if (days[index]) setSelectedDay(days[index].day);
      }} /> : <div className="pnl-canvas pnl-loading" aria-hidden="true" />}
    <div className="pnl-readout">
      <dl className="pnl-day">
        <dt>{point ? fullDate.format(new Date(point.day)) : "Selected day"}<span> · GMT+7</span></dt>
        <dd data-signal={signal(point?.[mode] ?? 0)}>{point ? formatMoney(point[mode]) : "—"}</dd>
      </dl>
      <div className="pnl-day-controls">
        <button className="icon-button" type="button" aria-label="Previous P&L day" disabled={!days || selected === 0}
          onClick={() => setSelectedDay(days?.[selected - 1]?.day)}><ChevronLeft size={18} aria-hidden="true" /></button>
        <button className="icon-button" type="button" aria-label="Next P&L day" disabled={!days || selected === days.length - 1}
          onClick={() => setSelectedDay(days?.[selected + 1]?.day)}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
    </div>
    {marked && <p className="muted">Latest point includes open positions.</p>}
    {history && <details className="pnl-breakdown">
      <summary>Daily breakdown</summary>
      <div className="pnl-table-scroll" role="region" aria-label="Daily P&L data" tabIndex={0}>
        <table className="risk-table">
          <thead><tr><th scope="col">Date</th><th scope="col">Daily P&amp;L</th><th scope="col">Cumulative</th><th scope="col">Settlements</th></tr></thead>
          <tbody>{[...history.days].reverse().map((day) => <tr key={day.day}>
            <th scope="row">{fullDate.format(new Date(day.day))}</th>
            <td data-signal={signal(day.pnl)}>{formatMoney(day.pnl)}</td><td>{formatMoney(day.cumulative)}</td>
            <td>{day.settlements}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>}
    {history && history.undated > 0 && <p className="muted">
      {history.undated} older {history.undated === 1 ? "settlement has" : "settlements have"} no recorded date and {history.undated === 1 ? "is" : "are"} excluded from the chart.
    </p>}
  </section>;
}
