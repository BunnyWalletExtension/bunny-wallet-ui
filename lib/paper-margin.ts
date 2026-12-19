import type { Ledger, PaperMarketPosition } from "./strategies";

export const MIN_LEVERAGE = 1;
export const MAX_LEVERAGE = 5;

export function validLeverage(value: number | undefined): value is number {
  return value !== undefined && Number.isInteger(value) && value >= MIN_LEVERAGE && value <= MAX_LEVERAGE;
}

export function marginQuote(cost: number, leverage: number) {
  if (!Number.isSafeInteger(cost) || cost <= 0 || !validLeverage(leverage)) {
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
  const fee=order.fee??0;
  if (!Number.isSafeInteger(fee) || fee<0) throw Error("Invalid fee.");
  if (ledger.cash < margin+fee) throw new Error("Insufficient paper balance.");
  return { ...ledger, cash: ledger.cash - margin - fee, marketPositions: [...positions, order] };
}

// Isolated, non-recourse simulation. The virtual lender bears any unpaid debt.
export function marketPnl(order: PaperMarketPosition, result: NonNullable<PaperMarketPosition["result"]>) {
  const { margin } = marginQuote(order.costCents, order.leverage ?? 1);
  if(result==="Liquidated" || result==="Closed")return (order.payout??0)-margin-(order.fee??0);
  return (order.side === result ? order.quantity * 100 - order.costCents : -margin)-(order.fee??0);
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

export function closePaper(ledger:Ledger,id:string,priceBps:number,now=Date.now(),fee=0):Ledger{
  const order=ledger.marketPositions?.find(p=>p.id===id);
  if(!Number.isSafeInteger(fee)||fee<0 || !order || order.result || !(Date.parse(order.closeAt)>now) ||
    !Number.isInteger(priceBps)||priceBps<=0||priceBps>10000)throw Error("Position or quote unavailable.");
  const debt=marginQuote(order.costCents,order.leverage??1).debt;
  const payout=Math.max(0,Math.floor(order.quantity*priceBps/100)-debt-fee);
  return {...ledger,cash:ledger.cash+payout,marketPositions:ledger.marketPositions?.map(p=>p.id===id?
    {...p,result:"Closed" as const,exit:priceBps/10000,payout,settledAt:now}:p)};
}
