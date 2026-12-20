import { sweep, type Books } from "./poly-fill.ts";
import { marginQuote, marketPnl } from "./paper-margin.ts";
import { products } from "./products.ts";
import { cohortKey, groupProducts, positionValue, productValue, strategies,
  type Ledger, type PaperMarketPosition, type Strategy } from "./strategies.ts";
import { vaultScenarios } from "./vault.ts";

export type Bid = { books?:Books; yesBid: number | null; noBid: number | null };

type Position = {
  id: string;
  title: string;
  capital: number;
  detail: string;
  order?: PaperMarketPosition;
  bid?: number | null;
  strategy?: Strategy;
  chain?: {studio?:import("./studio-mark.ts").StudioQuote;id:string;source:string;health:ReturnType<typeof import("./vault-health.ts").vaultHealth>;trigger?:number;debt:string;fee:string;margin:string};
};
export type ClosedPosition = Position & { closed: true; settledAt?: number; pnl: number; outcome: string };
export type PortfolioPosition = ClosedPosition | (Position & { closed: false; pnl: number | null });

export function portfolioSummary(ledger: Ledger, bids: ReadonlyMap<string, Bid>, trades:PortfolioPosition[]=[]) {
  const rows: PortfolioPosition[] = [];
  const closed: ClosedPosition[] = [];
  for (const order of ledger.marketPositions ?? []) {
    const { margin, debt } = marginQuote(order.costCents, order.leverage ?? 1);
    const position = { id: "market:" + order.id, title: order.title, capital: margin+(order.fee??0), order, detail: order.ticker.startsWith("PM-") ? "Polymarket · " + order.ticker : order.ticker };
    if (order.result) {
      closed.push({ ...position, closed: true, settledAt: order.settledAt, outcome: order.result, pnl: marketPnl(order, order.result) });
      continue;
    }
    const quote = bids.get(order.ticker);
    const bid = quote?.books ? sweep(quote.books[order.side].bids,order.quantity)?.avg : order.side === "YES" ? quote?.yesBid : quote?.noBid;
    const pnl = bid == null ? null : Math.max(0, Math.round(bid * order.quantity * 100) - debt) - position.capital;
    rows.push({ ...position, closed: false, bid, pnl });
  }

  for (const strategy of strategies) {
    const entries = ledger.allocations.filter(a => a.strategyId === strategy.id);
    for (const round of new Set(entries.map(a => a.round ?? 1))) {
      const key = cohortKey(strategy.id, round);
      const outcome = ledger.outcomes[key];
      const groups = groupProducts(entries.filter(a => (a.round ?? 1) === round));
      if (outcome !== undefined) {
        // Direct strategies settle once per cohort, including all products.
        const event = ledger.settlements?.[key];
        const capital = groups.reduce((sum, group) => sum + group.amount, 0);
        closed.push({ id: key, title: strategy.name, strategy, capital, closed: true,
          detail: "Cohort " + round + " · " + groups.map(group => products[group.product].title).join(", "),
          outcome: strategy.scenarios[outcome].title, settledAt: event?.settledAt,
          pnl: event?.pnl ?? groups.reduce((sum, group) => sum + positionValue(strategy, group, outcome), 0) - capital });
        continue;
      }
      for (const group of groups) {
        rows.push({ id: key + group.product, title: strategy.name, strategy, capital: group.amount, closed: false,
          detail: products[group.product].title + " · Model", pnl: positionValue(strategy, group) - group.amount });
      }
    }
  }

  const quote = ledger.vault?.cycle?.quote;
  const basket = strategies.find(s => s.id === quote?.basketId);
  if (quote && basket && quote.prediction > 0) {
    const value = quote.lines.reduce((sum, line) => sum + productValue(basket, line.tier, line.amount), 0);
    rows.push({ id: "vault", title: basket.name, strategy: basket, capital: quote.prediction, detail: "Vault · Model",
      closed: false, pnl: value - quote.prediction });
  }
  for (const receipt of ledger.vault?.receipts ?? []) {
    closed.push({ id: "vault:" + receipt.cycleId, title: "Managed vault", capital: receipt.total - receipt.pnl,
      detail: "Vault cycle", closed: true, settledAt: receipt.settledAt, outcome: vaultScenarios[receipt.scenario], pnl: receipt.pnl });
  }
  for(const trade of trades){
    if(trade.closed)closed.push(trade);
    else rows.push(trade);
  }
  closed.sort((a, b) => (b.settledAt ?? 0) - (a.settledAt ?? 0));
  const realized = closed.reduce((sum, row) => sum + row.pnl, 0);
  const total = rows.some(row => row.pnl === null) ? null : rows.reduce((sum, row) => sum + (row.pnl ?? 0), realized);
  return { rows, closed, realized, total };
}
