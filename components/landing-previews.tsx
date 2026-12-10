"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { lenders, providers, type LiveLending } from "../lib/lending";
import { products, tiers } from "../lib/products";
import { vaultProfiles, type VaultProfile } from "../lib/vault";

const percent = new Intl.NumberFormat("en-US", {
  style: "percent", minimumFractionDigits: 2, maximumFractionDigits: 2,
});

export function RiskPreview() {
  const [objective, setObjective] = useState<VaultProfile>("balanced");
  const profile = vaultProfiles[objective];
  const exposure = profile.maxExposure;

  return <div className="product-preview risk-preview" data-landing-reveal>
    <fieldset>
      <legend>Investment objective</legend>
      <div className="preview-objectives">
        {Object.entries(vaultProfiles).map(([id, option]) => <label key={id}>
          <input type="radio" name="landing-risk" value={id} checked={objective === id}
            onChange={() => setObjective(id as VaultProfile)} />
          <span>{option.title}</span>
        </label>)}
      </div>
    </fieldset>
    <div className="preview-split">
      <div className="preview-donut" aria-hidden="true"
        style={{ "--risk-exposure": `${exposure}%` } as CSSProperties}>
        <span key={exposure}>{exposure}%</span>
      </div>
      <dl className="preview-legend" aria-live="polite">
        <div><dt><i /> Prediction Vault</dt><dd>{exposure}%</dd></div>
        <div><dt><i /> Available for lending</dt><dd>{100 - exposure}%</dd></div>
      </dl>
    </div>
    <div className="preview-tiers">
      {tiers.filter((tier) => profile.weights[tier] > 0).map((tier) =>
        <span key={tier}>{products[tier].title} <strong>{profile.weights[tier]}%</strong></span>)}
    </div>
  </div>;
}

export function YieldPreview() {
  const [rates, setRates] = useState<LiveLending["rates"]>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    async function loadRates() {
      try {
        const response = await fetch("/api/lending", { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("Rates unavailable");
        const quote = await response.json() as LiveLending;
        if (!controller.signal.aborted) {
          setRates(quote.rates);
          setFailed(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setRates(undefined);
          setFailed(true);
        }
      }
    }
    void loadRates();
    const timer = window.setInterval(loadRates, 60_000);
    return () => { controller.abort(); window.clearInterval(timer); };
  }, []);

  const scale = Math.max(.04, ...providers.map((id) => rates?.[id]?.baseRate ?? 0));
  const anyRate = providers.some((id) => rates?.[id]);

  return <div className="product-preview yield-preview" aria-label="USDC lending rates" data-landing-reveal>
    <div className="yield-preview-heading">
      <strong>USDC supply rates</strong>
      <small>{anyRate ? "Mainnet · annualized" : failed || rates ? "Rates unavailable" : "Loading rates"}</small>
    </div>
    {providers.map((id) => {
      const rate = rates?.[id];
      return <div className="preview-rate" key={id}>
        <div><span>{lenders[id].name}</span><strong>{rate ? percent.format(rate.baseRate) : "—"}</strong></div>
        <div className="rate-track" aria-hidden="true"><span data-lender={id}
          style={{ "--rate-scale": rate ? rate.baseRate / scale : 0 } as CSSProperties} /></div>
      </div>;
    })}
  </div>;
}
