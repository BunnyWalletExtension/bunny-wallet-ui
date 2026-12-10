"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowDown, ArrowUpRight, ChartNoAxesCombined, Wallet } from "lucide-react";
import { lenders, providers } from "../lib/lending";
import { displayUsdc, LendingActions, LendingFeedback, LendingPositions, LendingRates, percent, useLending } from "./live-lending";

const horizons = [[30, "30D"], [90, "90D"], [365, "1Y"]] as const;

function InterestEstimate() {
  const { rates, active } = useLending();
  const [days, setDays] = useState<number>(30);
  const principal = active ? Number(active.amount) : 1000;
  const amounts = providers.map((id) => ({
    id,
    estimate: rates?.[id] ? principal * rates[id].baseRate * days / 365 : null,
  }));
  const scale = Math.max(...amounts.map(({ estimate }) => estimate ?? 0), 0.01);
  const format = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return <article className="vault-card interest-card">
    <div className="vault-card-heading">
      <h2><ChartNoAxesCombined size={18} aria-hidden="true" /> Interest estimate</h2>
      <div className="lending-periods" role="group" aria-label="Estimate duration">
        {horizons.map(([duration, label]) => <button key={duration} type="button"
          aria-pressed={days === duration} onClick={() => setDays(duration)}>{label}</button>)}
      </div>
    </div>
    <p className="muted">{active ? "Routed amount" : "Example"} · {displayUsdc(String(principal))} USDC · simple interest</p>
    <div className="rate-chart" aria-live="polite">
      {amounts.map(({ id, estimate }) => <div key={id} className="rate-series">
        <div className="rate-heading"><span>{lenders[id].name}</span>
          <strong>{estimate === null ? "—" : `${format.format(estimate)} USDC`}</strong></div>
        <div className="rate-track" aria-hidden="true"><span data-lender={id}
          style={{ width: estimate === null ? "0%" : `${estimate / scale * 100}%` }} /></div>
      </div>)}
    </div>
    <p className="muted">Estimate assumes current rates stay constant. Network fees excluded.</p>
  </article>;
}

export function LendingPage() {
  const { address, openWallet, rates, supply, available } = useLending();
  const availableRates = providers.flatMap((id) => rates?.[id] ? [rates[id].baseRate] : []);
  const best = availableRates.length ? percent.format(Math.max(...availableRates)) : "—";
  return <main id="main" className="lending-page">
    <section className="lend-hero" aria-labelledby="lend-hero-title">
      <div className="lend-hero-media" aria-hidden="true">
        <Image src="/lending-rotor.webp" alt="" fill sizes="(max-width: 760px) 100vw, 660px" preload />
      </div>
      <div className="lend-hero-copy">
        <span className="network-pill"><i /> Solana Mainnet</span>
        <h1 id="lend-hero-title">Earn on<br /> idle <span>USDC.</span></h1>
        <p>Auto-route idle USDC to Jupiter or Kamino using current base rates.</p>
        <div className="lend-hero-actions">
          {address ? <a className="button dark" href="#lend-workspace">Open auto lending <ArrowDown size={16} aria-hidden="true" /></a> :
            <button type="button" className="button dark" onClick={openWallet}>Connect wallet <Wallet size={16} aria-hidden="true" /></button>}
          <a className="button outline" href="#supply-markets">Compare rates <ArrowUpRight size={16} aria-hidden="true" /></a>
        </div>
      </div>
    </section>

    <section className="content-section lending-workspace" aria-label="Lending workspace">
      <dl className="lending-metrics">
        <div><dt>Best base rate</dt><dd>{best}</dd></div>
        <div><dt>Wallet USDC</dt><dd>{available == null ? "—" : displayUsdc(available)}</dd></div>
        <div><dt>Supplied USDC</dt><dd>{supply === null ? "—" : displayUsdc(String(supply))}</dd></div>
      </dl>
      <div className="lend-workspace-grid">
        <div className="lend-column" id="supply-markets">
          <LendingRates />
          <InterestEstimate />
        </div>
        <div className="lend-column" id="lend-workspace">
          <LendingActions />
          <LendingFeedback />
          <LendingPositions />
        </div>
      </div>
    </section>
  </main>;
}
