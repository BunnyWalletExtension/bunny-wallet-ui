"""Stateless adapter for agent-next/polymarket-paper-trader. Python 3.10+, stdlib only."""
import json
import math
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "vendor"))
from pm_trader.models import OrderBook, OrderBookLevel
from pm_trader.orderbook import simulate_buy_fill, simulate_sell_fill


def levels(rows):
    if not isinstance(rows, list) or len(rows) > 2000:
        raise ValueError("Invalid depth")
    result = []
    for price, size in rows:
        if not (type(price) is int and type(size) is int and 0 < price < 10**6 and 0 < size < 2**53):
            raise ValueError("Invalid level")
        result.append(OrderBookLevel(price / 1e6, size / 1e6))
    return result


def simulate(data):
    quantity = data["quantity"]
    rate = data["rate"]
    if type(quantity) is not int or not 1 <= quantity <= 10000:
        raise ValueError("Invalid size")
    if type(rate) not in (int, float) or not 0 <= rate <= 1:
        raise ValueError("Invalid rate")
    book = OrderBook(bids=levels(data["bids"]), asks=levels(data["asks"]))
    # Bunny takes whole contracts. Convert the requested quantity to the exact
    # pre-fee notional required by the upstream dollar-based buy interface.
    remaining = quantity * 10**6
    cost = 0
    for price, size in sorted(data["asks"]):
        take = min(remaining, size)
        cost += take * price
        remaining -= take
        if remaining == 0:
            break
    if remaining:
        return {"filled": False}
    buy = simulate_buy_fill(book, cost / 1e12, 0, order_type="fok", fee_rate=rate)
    if not buy.filled or abs(buy.total_shares - quantity) > 1e-7:
        return {"filled": False}
    sell = simulate_sell_fill(book, quantity, 0, order_type="fok", fee_rate=rate)
    return {
        "filled": True, "shares": quantity, "price": buy.avg_price,
        "costCents": (cost + 10**10 - 1) // 10**10, "fee": buy.fee,
        "feeCents": math.ceil(round(buy.fee * 100, 6)),
        "slippageBps": buy.slippage_bps, "levels": buy.levels_filled,
        "exitPrice": sell.avg_price if sell.filled else None,
        "exitFee": sell.fee if sell.filled else None,
    }


class handler(BaseHTTPRequestHandler):
    """Vercel Python function for hosted paper previews."""
    def do_POST(self):
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 131072:
                raise ValueError()
            output = simulate(json.loads(self.rfile.read(size)))
        except (ValueError, KeyError, TypeError, OverflowError):
            self.send_error(400)
            return
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(json.dumps(output).encode())


if __name__ == "__main__":
    print(json.dumps(simulate(json.load(sys.stdin)), allow_nan=False))
