"use client";

import { useState } from "react";
import { Layers3 } from "lucide-react";

const deposit = 1000;
const liquid = 100;
const supplied = deposit - liquid;
const amountFormat = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

function usdc(amount: number) {
  return `${amountFormat.format(amount)} USDC`;
}

export function CapitalPreview() {
  const [input, setInput] = useState("300");
  const amount = Number(input);
  const valid = input.trim() !== "" && Number.isFinite(amount) && amount >= 0 &&
    amount <= deposit && /^\d+(\.\d{1,2})?$/.test(input);
  const investment = valid ? amount : 0;
  const fromLending = Math.max(0, investment - liquid);
  const remainingLiquid = Math.max(0, liquid - investment);
  const remainingLending = supplied - fromLending;

  return <article className="vault-card capital-preview" aria-labelledby="funding-title">
    <div className="vault-card-heading">
      <h3 id="funding-title"><Layers3 size={18} aria-hidden="true" /> Basket funding preview</h3>
      <span className="network-pill">Illustrative</span>
    </div>
    <p className="muted">Start with 1,000 USDC in your Smart Wallet. Keep 100 USDC available and lend 900 USDC.</p>
    <label className="field">Basket investment (USDC)
      <input type="text" inputMode="decimal" value={input} onChange={(event) => setInput(event.target.value)}
        aria-invalid={!valid} aria-describedby={!valid ? "funding-error" : undefined} />
    </label>
    {!valid ? <p id="funding-error" className="error" role="status">Enter 0–1,000 USDC with up to two decimal places.</p> :
      <div className="capital-result" aria-live="polite" aria-atomic="true">
        <dl className="receipt">
          <dt>Use from Smart Wallet</dt><dd>{usdc(Math.min(investment, liquid))}</dd>
          <dt>Withdraw from lending</dt><dd>{usdc(fromLending)}</dd>
        </dl>
        <div className="capital-bar" aria-hidden="true">
          <span data-part="available" style={{ flexGrow: remainingLiquid }} />
          <span data-part="lending" style={{ flexGrow: remainingLending }} />
          <span data-part="basket" style={{ flexGrow: investment }} />
        </div>
        <dl className="capital-legend">
          <div data-part="available"><dt>Liquid</dt><dd>{usdc(remainingLiquid)}</dd></div>
          <div data-part="lending"><dt>Still lending</dt><dd>{usdc(remainingLending)}</dd></div>
          <div data-part="basket"><dt>In basket</dt><dd>{usdc(investment)}</dd></div>
        </dl>
      </div>}
    <p className="muted">Before interest and fees. Basket proceeds return to your Smart Wallet after redemption.</p>
  </article>;
}
