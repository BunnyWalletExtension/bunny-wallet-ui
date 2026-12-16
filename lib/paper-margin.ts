import type { Ledger, PaperMarketPosition } from "./strategies";

export function marginQuote(cost: number, leverage: number) {
  if (!Number.isSafeInteger(cost) || cost <= 0 || ![1, 2, 3].includes(leverage)) {
    throw new Error("Invalid paper cost or leverage.");
  }
  const margin = Math.ceil(cost / leverage);
  return { margin, debt: cost - margin };
}

export const MAX_CONTRACTS = 10000;

// Use the same micro-dollar prices for sizing and charging whole contracts.
export function paperSizing(ask: number, leverage: number) {
  const micros = Math.round(ask * 1e6);
  const costFor = (quantity: number) => Math.ceil(micros * quantity / 10000);
  const marginFor = (quantity: number) => marginQuote(costFor(quantity), leverage).margin;
  const maxMargin = marginFor(MAX_CONTRACTS);
  const contractsFor = (budgetCents: number) =>
    Math.min(MAX_CONTRACTS, Math.floor(Math.min(budgetCents, maxMargin) * leverage * 10000 / micros));
  return { costFor, contractsFor, maxMargin, minimum: marginFor(1) };
}

export function openPaperMarket(ledger: Ledger, order: PaperMarketPosition, now = Date.now()): Ledger {
  const positions = ledger.marketPositions ?? [];
  if (positions.some(p => p.id === order.id)) return ledger;
  if (!(Date.parse(order.closeAt) > now)) throw new Error("This market has closed. Refresh the matches.");
  if (!Number.isSafeInteger(order.quantity) || order.quantity < 1 || order.quantity > MAX_CONTRACTS ||
      order.costCents > order.quantity * 100 || order.result !== undefined) throw new Error("Invalid paper order.");
  const { margin } = marginQuote(order.costCents, order.leverage ?? 1);
  if (ledger.cash < margin) throw new Error("Insufficient paper balance.");
  return { ...ledger, cash: ledger.cash - margin, marketPositions: [...positions, order] };
}

// Isolated, non-recourse simulation. The virtual lender bears any unpaid debt.
export function marketPnl(order: PaperMarketPosition, result: "YES" | "NO") {
  const { margin } = marginQuote(order.costCents, order.leverage ?? 1);
  return order.side === result ? order.quantity * 100 - order.costCents : -margin;
}

export function settlePaperMarket(ledger: Ledger, ticker: string, result: "YES" | "NO", settledAt = Date.now()): Ledger {
  let cash = ledger.cash;
  const marketPositions = (ledger.marketPositions ?? []).map(p => {
    if (p.ticker !== ticker || p.result !== undefined) return p;
    const { debt } = marginQuote(p.costCents, p.leverage ?? 1);
    const gross = p.side === result ? p.quantity * 100 : 0;
    cash += Math.max(0, gross - debt);
    return { ...p, result, settledAt };
  });
  return { ...ledger, cash, marketPositions };
}
