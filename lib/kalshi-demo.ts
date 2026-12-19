export const demoRoot = "https://external-api.demo.kalshi.co/trade-api/v2";
export const demoPaths = {
  balance: "/portfolio/balance",
  positions: "/portfolio/positions",
  order: "/portfolio/events/orders",
};
export type DemoAction = keyof typeof demoPaths;
export type DemoOrder = {
  ticker: string; side: "YES" | "NO"; quantity: number; price: number; id: string;
};

// V2 uses one YES order book. A NO purchase crosses the YES bid.
export function demoOrder(input: DemoOrder) {
  const { ticker, side, quantity, price, id } = input;
  const units = Math.round(price * 10000);
  if (typeof ticker !== "string" || /^PM-/i.test(ticker) || !/^[A-Z0-9][A-Z0-9_.-]{1,180}$/i.test(ticker) ||
      (side !== "YES" && side !== "NO") || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000 ||
      !Number.isFinite(price) || units < 1 || units >= 10000 || Math.abs(price * 10000 - units) > 1e-7 ||
      typeof id !== "string" || !/^[a-f0-9-]{36}$/i.test(id)) throw Error("Invalid demo order.");
  return { ticker, client_order_id: id, side: side === "YES" ? "bid" : "ask",
    count: quantity.toFixed(2), price: ((side === "YES" ? units : 10000 - units) / 10000).toFixed(4),
    time_in_force: "fill_or_kill", self_trade_prevention_type: "taker_at_cross" };
}
