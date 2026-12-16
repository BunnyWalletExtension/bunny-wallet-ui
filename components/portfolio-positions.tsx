"use client";

import { useState } from "react";
import {
  Bitcoin, ChartCandlestick, ChartPie, ChevronLeft, ChevronRight, CircleDollarSign,
  Diamond, Fuel, Gem, Landmark, Layers3, Microchip, type LucideIcon,
} from "lucide-react";
import type { ClosedPosition, PortfolioPosition } from "../lib/portfolio";
import { usd } from "../lib/strategies";
import { Modal } from "./dialogs";

export const percent = new Intl.NumberFormat("en-US", {
  style: "percent", signDisplay: "exceptZero", minimumFractionDigits: 1, maximumFractionDigits: 1,
});
const date = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
const cents = (n: number) => Number(n.toFixed(2)) + "¢";
const PAGE_SIZE = 6;

export function Pnl({ cents }: { cents: number | null }) {
  if (cents === null) return <span className="muted">—</span>;
  return <strong data-sign={Math.sign(cents)}>{cents > 0 && "+"}{usd(cents)}</strong>;
}

const assets: Record<string, LucideIcon> = {
  BTC: Bitcoin, FED: Landmark, ETH: Diamond, CPI: ChartPie, SPX: ChartCandlestick,
  NDX: ChartCandlestick, GOLD: Gem, OIL: Fuel, NVDA: Microchip,
};

function MarketIcon({ position }: { position: PortfolioPosition }) {
  const symbol = position.order?.ticker.split("-")[0].toUpperCase() ?? "";
  const Icon = position.order ? (assets[symbol] ?? CircleDollarSign) : Layers3;
  return <span className="trade-symbol" data-symbol={symbol} aria-hidden="true"><Icon size={21} /></span>;
}

function TradeReturn({ position: { pnl, capital } }: { position: PortfolioPosition }) {
  return <span className="trade-return">
    <Pnl cents={pnl} />
    {pnl !== null && capital > 0 && <small data-sign={Math.sign(pnl)}>{percent.format(pnl / capital)}</small>}
  </span>;
}

function TradeSide({ position: { order } }: { position: PortfolioPosition }) {
  return <span className="trade-side" data-side={order?.side}>{order?.side ?? "Model"}</span>;
}

export function TradeDetail({ position, demo, close }: { position: PortfolioPosition; demo: boolean; close: () => void }) {
  const { order, capital, pnl, closed, strategy } = position;
  return <Modal title={position.title} close={close}>
    <div className="trade-detail">
      <div className="trade-context"><MarketIcon position={position} />
        <span>{demo ? "Demo" : "Paper"} · {closed ? "Closed" : "Open"}<small>{position.detail}</small></span>
        <TradeSide position={position} />
      </div>
      <div className="trade-highlight">
        <span>{closed ? "Realized" : "Unrealized"} P&amp;L</span>
        {pnl === null ? "No quote" : <TradeReturn position={position} />}
      </div>
      <dl>
        {order && <>
          <div><dt>Contracts</dt><dd>{order.quantity} × {order.side}</dd></div>
          <div><dt>Avg. entry</dt><dd>{cents(order.costCents / order.quantity)}</dd></div>
          <div><dt>{closed ? "Settlement price" : "Current bid"}</dt>
            <dd>{closed ? order.result === order.side ? "$1.00" : "$0.00" : position.bid == null ? "No quote" : cents(position.bid * 100)}</dd></div>
          {order.costCents > capital && <>
            <div><dt>Position cost</dt><dd>{usd(order.costCents)}</dd></div>
            <div><dt>Loan · {order.leverage}×</dt><dd>{usd(order.costCents - capital)}</dd></div>
          </>}
        </>}
        <div><dt>{order ? "Initial margin" : "Capital"}</dt><dd>{usd(capital)}</dd></div>
        <div><dt>{closed ? "Net payout" : "Estimated value"}</dt><dd>{pnl === null ? "—" : usd(capital + pnl)}</dd></div>
        {closed ? <>
          <div><dt>Outcome</dt><dd>{position.outcome}</dd></div>
          <div><dt>Settled</dt><dd>{position.settledAt == null ? "Date unavailable" : date.format(position.settledAt)}</dd></div>
        </> : order && <>
          <div><dt>Market close</dt><dd>{date.format(new Date(order.closeAt))}</dd></div>
          <div><dt>Profit if {order.side} wins</dt><dd><Pnl cents={order.quantity * 100 - order.costCents} /></dd></div>
          <div><dt>Loss if {order.side} loses</dt><dd><Pnl cents={-capital} /></dd></div>
        </>}
      </dl>
      {strategy && <div className="trade-legs">
        <p>{strategy.summary}</p>
        {strategy.legs.map(leg => <p key={leg.question}>{leg.side} · {leg.question} ({leg.weight}%)</p>)}
      </div>}
    </div>
  </Modal>;
}

type ListProps = { select: (id: string) => void };

export function OpenPositions({ rows, select, loading }: ListProps & { rows: PortfolioPosition[]; loading: boolean }) {
  return <section className="trade-panel open-trades" id="portfolio" aria-labelledby="open-label">
    <header>
      <h2 id="open-label">Open positions <span>{rows.length}</span></h2>
      <span className="trade-caption">P&amp;L</span>
    </header>
    {!rows.length && <p className="portfolio-placeholder">No open positions</p>}
    <ul>{rows.map(row => <li key={row.id}>
      <button type="button" className="trade-row" aria-haspopup="dialog" onClick={() => select(row.id)}>
        <MarketIcon position={row} />
        <span className="trade-name">{row.title}
          <small><TradeSide position={row} /> {row.order
            ? <>{row.order.quantity} × {cents(row.order.costCents / row.order.quantity)}
              {row.bid != null && <> → {cents(row.bid * 100)}</>}</>
            : row.detail}</small>
        </span>
        {row.pnl === null ? <small>{loading ? "…" : "No quote"}</small> : <TradeReturn position={row} />}
        <ChevronRight aria-hidden="true" size={16} />
      </button>
    </li>)}</ul>
  </section>;
}

export function ClosedPositions({ rows, select }: ListProps & { rows: ClosedPosition[] }) {
  const [filter, setFilter] = useState("All");
  const [page, setPage] = useState(0);
  const filtered = rows.filter(row => filter === "All" || (filter === "Profit" ? row.pnl > 0 : row.pnl < 0));
  const pages = Math.ceil(filtered.length / PAGE_SIZE);
  const current = Math.max(0, Math.min(page, pages - 1));
  return <section className="trade-panel closed-trades" aria-labelledby="closed-label">
    <header>
      <h2 id="closed-label">Closed positions <span>{filtered.length}</span></h2>
      <div className="pnl-toggle" role="group" aria-label="Filter closed positions">
        {["All", "Profit", "Loss"].map(value => <button type="button" key={value} aria-pressed={filter === value}
          onClick={() => { setFilter(value); setPage(0); }}>{value}</button>)}
      </div>
    </header>
    {!filtered.length ? <p className="portfolio-placeholder">{rows.length ? "No matching positions" : "No closed positions"}</p> : <>
      <div className="trade-columns trade-caption" aria-hidden="true">
        <span>Market</span><span>Side</span><span>Entry</span><span>Outcome</span><span>Settled</span><span>Realized P&amp;L</span>
      </div>
      <ul>{filtered.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE).map(row => {
        const settled = row.settledAt == null ? "Undated" : date.format(row.settledAt);
        return <li key={row.id}>
          <button type="button" className="trade-row trade-columns" aria-haspopup="dialog" onClick={() => select(row.id)}>
            <span className="trade-market">
              <MarketIcon position={row} />
              <span className="trade-name">{row.title}
                <small><TradeSide position={row} /> {settled}</small>
              </span>
            </span>
            <span><span className="trade-sr">Side </span><TradeSide position={row} /></span>
            <span><span className="trade-sr">Entry </span>{row.order ? cents(row.order.costCents / row.order.quantity) : usd(row.capital)}</span>
            <span><span className="trade-sr">Outcome </span>{row.outcome}</span>
            <span>{settled}</span>
            <TradeReturn position={row} />
            <ChevronRight aria-hidden="true" size={16} />
          </button>
        </li>;
      })}</ul>
      {pages > 1 && <footer>
        <span aria-live="polite">Page {current + 1} of {pages}</span>
        <button className="icon-button" type="button" aria-label="Previous positions" disabled={!current} onClick={() => setPage(current - 1)}><ChevronLeft size={18} /></button>
        <button className="icon-button" type="button" aria-label="Next positions" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}><ChevronRight size={18} /></button>
      </footer>}
    </>}
  </section>;
}
