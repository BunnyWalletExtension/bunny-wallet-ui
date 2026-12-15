"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowRight, Layers3, Wallet } from "lucide-react";
import { products, tiers } from "../lib/products";
import { depositLender, lenders, planIdleLending, type LiveLending as LendingSnapshot } from "../lib/lending";
import { managedAmounts, type SmartWalletSnapshot } from "../lib/smart-wallet";
import { budgetCents, MINIMUM, strategies, usd, type Ledger } from "../lib/strategies";
import {
  deployVault, paperTransfer, quoteVault, settleVault, vaultFor, vaultHorizons, vaultProfiles, vaultScenarios,
  type CycleScenario, type VaultHorizon, type VaultProfile, type VaultQuote,
} from "../lib/vault";

type SaveLedger = (change: (current: Ledger) => Ledger) => Promise<void>;

function Routing({ quote }: { quote: VaultQuote }) {
  const total = quote.budget;
  const profile = vaultProfiles[quote.objective];
  const basket = strategies.find(({ id }) => id === quote.basketId);
  const percent = (amount: number) => `${(amount / total * 100).toFixed(1)}%`;
  return (
    <>
      <dl className="vault-routing">
        <div><dt><span className="routing-dot prediction" /> Prediction markets</dt><dd>{usd(quote.prediction)} <small>{percent(quote.prediction)}</small></dd></div>
        <div><dt><span className="routing-dot lending" /> Unallocated USDC</dt><dd>{usd(quote.lending)} <small>{percent(quote.lending)}</small></dd></div>
      </dl>
      <div className="vault-bar" aria-hidden="true"><span style={{ width: percent(quote.prediction) }} /></div>
      {basket ? (
        <div className="vault-basket">
          <p><strong>{basket.name}</strong> · {basket.horizonDays}-day basket</p>
          <table className="risk-table portfolio-products">
            <thead><tr><th scope="col">Tranche</th><th scope="col">Allocation share</th><th scope="col">Paper USDC</th></tr></thead>
            <tbody>{quote.lines.map((line) => <tr key={line.tier}>
              <th scope="row">{products[line.tier].title}</th><td>{line.weight}%</td><td>{usd(line.amount)}</td>
            </tr>)}</tbody>
          </table>
        </div>
      ) : (
        <p className="muted">Prediction allocation requires an eligible basket and at least $25 within the exposure cap.</p>
      )}
      <dl className="receipt">
        <dt>Risk preference</dt><dd>{profile.risk}/100</dd>
        <dt>Prediction exposure cap</dt><dd>{profile.maxExposure}% of vault</dd>
        <dt>Loss if all modeled positions lose</dt><dd>{usd(Math.max(0, quote.prediction - quote.predictionProceeds.worst))}</dd>
        {quote.interest > 0 && <><dt>Legacy simulated interest</dt><dd>{usd(quote.interest)}</dd></>}
      </dl>
    </>
  );
}

function ScenarioChart({ quote }: { quote: VaultQuote }) {
  const cases = [["All lose", quote.predictionProceeds.worst], ["Mixed", quote.predictionProceeds.mixed],
    ["All win", quote.predictionProceeds.best]] as const;
  const extent = Math.max(1, ...cases.map(([, proceeds]) => Math.abs(proceeds - quote.prediction)));
  return <article className="vault-card scenarios-card">
    <div className="vault-card-heading"><h3>Scenario P&L</h3><span className="network-pill">Paper</span></div>
    <p className="muted">{usd(quote.budget)} modeled budget</p>
    <div className="scenario-chart">
      {cases.map(([name, proceeds]) => {
        const net = proceeds - quote.prediction;
        return <div className="scenario-line" key={name}>
          <span>{name}</span>
          <div className="scenario-track" aria-hidden="true"><i className={net < 0 ? "negative" : "positive"}
            style={{ width: `${Math.abs(net) / extent * 50}%` }} /></div>
          <strong className={net < 0 ? "negative" : "positive"}>{net > 0 && "+"}{usd(net)}</strong>
        </div>;
      })}
    </div>
  </article>;
}

export function ManagedVault({ ledger, loaded, save, smartWallet, rates }: {
  ledger: Ledger; loaded: boolean; save: SaveLedger; smartWallet?: SmartWalletSnapshot; rates?: LendingSnapshot["rates"];
}) {
  const vault = vaultFor(ledger);
  const [funding, setFunding] = useState("500");
  const [transfer, setTransfer] = useState("500");
  const [withdrawal, setWithdrawal] = useState("");
  const [objective, setObjective] = useState<VaultProfile>("balanced");
  const [budget, setBudget] = useState<{ owner: string; value: string }>();
  const [horizon, setHorizon] = useState<VaultHorizon>("medium");
  const [scenario, setScenario] = useState<CycleScenario>("mixed");
  const [draft, setDraft] = useState<{ quote: VaultQuote; id: string }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);

  async function transact(change: (current: Ledger) => Ledger, message: string) {
    if (inFlight.current) return false;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await save(change);
      setDraft(undefined);
      setNotice(message);
      return true;
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "The paper vault could not be updated.");
      return false;
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  function move(action: "topup" | "deposit" | "withdraw", input: string) {
    const id = crypto.randomUUID();
    const cents = budgetCents(input);
    const receipt = action === "topup" ? "added to the paper wallet." :
      action === "deposit" ? "transferred from the wallet to the vault." : "returned from the vault to the wallet.";
    void transact((current) => paperTransfer(current, action, cents, id), `${usd(cents)} ${receipt}`);
  }

  const deployed = vault.cycle?.quote;
  const last = vault.receipts[0];
  const profile = vaultProfiles[objective];
  const exposure = profile.maxExposure;
  const sample = quoteVault({ ...ledger, vault: { available: 100_000, receipts: [], transfers: [] } }, objective, horizon);
  const userBudget = smartWallet && budget?.owner === smartWallet.owner ? budget.value : "";
  const projected = smartWallet?.initialized ? managedAmounts(smartWallet.usdc, exposure, userBudget) : undefined;
  const destination = rates && projected ? planIdleLending({ rates, available: projected.idle }, "0", [depositLender]) : null;
  const visualExposure = projected && Number(smartWallet?.usdc) > 0
    ? Number(projected.prediction) / Number(smartWallet?.usdc) * 100 : exposure;

  return (
    <section className="content-section managed-vault strategy-section" id="vault" aria-labelledby="vault-title">
      <div className="section-heading">
        <h2 id="vault-title">Managed Vault</h2><span className="network-pill devnet">Preview</span>
      </div>
      <div className="vault-insights">
        <article className="vault-card profile-card">
          <fieldset className="vault-objectives" disabled={busy}>
            <legend>Risk profile</legend>
            <div className="vault-profiles">
              {Object.entries(vaultProfiles).map(([id, profile]) => <label key={id}>
                <input type="radio" name="vault-objective" value={id} checked={objective === id}
                  onChange={() => { setObjective(id as VaultProfile); setDraft(undefined); }} />
                <span><strong>{profile.title}</strong><small>{profile.risk}/100</small></span>
              </label>)}
            </div>
          </fieldset>
          <label className="field">Horizon
            <select value={horizon} disabled={busy}
              onChange={(event) => { setHorizon(event.target.value as VaultHorizon); setDraft(undefined); }}>
              {Object.entries(vaultHorizons).map(([id, { title, days }]) => <option key={id} value={id}>{title} · {days} days</option>)}
            </select>
          </label>
          <p className="muted">{tiers.filter((tier) => profile.weights[tier] > 0)
            .map((tier) => `${products[tier].title} ${profile.weights[tier]}%`).join(" · ")}</p>
          {smartWallet?.initialized && <label className="field">Strategy budget · Devnet USDC
            <input inputMode="decimal" value={userBudget} placeholder={smartWallet.usdc}
              onChange={(event) => setBudget({ owner: smartWallet.owner, value: event.target.value })} />
          </label>}
        </article>
        <article className="vault-card allocation-card">
          <div className="vault-card-heading"><h3>Allocation plan</h3><span className="network-pill">Target</span></div>
          <div className="allocation-visual">
            <div className="allocation-donut" aria-hidden="true" style={{ background: `conic-gradient(var(--accent) 0 ${visualExposure}%, var(--chart-purple) ${visualExposure}% 100%)` }}>
              <div><strong>{Math.round(visualExposure)}%</strong><span>Vault</span></div>
            </div>
            <dl className="allocation-legend">
              <div><dt><i className="legend-dot vault-dot" /> Prediction Vault</dt><dd>{projected ? `${projected.prediction} USDC` : `${exposure}%`}</dd></div>
              <div><dt><i className="legend-dot idle-dot" /> Idle for lending</dt><dd>{projected ? `${projected.idle} USDC` : `${100 - exposure}%`}</dd></div>
            </dl>
          </div>
          {projected === null && <p className="error" role="alert">Enter a budget within your Smart Wallet balance.</p>}
          {destination?.state === "ready" && <p className="muted">Indicative route · {lenders[destination.lender].name}</p>}
          <p className="muted">Preview · Mainnet vault execution pending</p>
        </article>
        <ScenarioChart quote={deployed ?? draft?.quote ?? sample} />
      </div>
      <details className="vault-card paper-controls">
      <summary>Paper trading controls</summary>
      <div className="vault-balance-grid">
        <article className="vault-card">
          <div className="vault-card-heading"><h3><Wallet size={19} /> Paper wallet</h3><strong>{loaded ? usd(ledger.cash) : "—"}</strong></div>
          <form className="vault-transfer" onSubmit={(event) => { event.preventDefault(); move("topup", funding); }}>
            <label className="field">Top-up amount in USDC
              <input className="amount-input" inputMode="decimal" value={funding} onChange={(event) => setFunding(event.target.value)} required />
            </label>
            <button className="button outline" disabled={!loaded || busy}>Add demo USDC</button>
          </form>
        </article>
        <article className="vault-card">
          <div className="vault-card-heading"><h3><Layers3 size={19} /> Liquid in vault</h3><strong>{loaded ? usd(vault.available) : "—"}</strong></div>
          <form className="vault-transfer" onSubmit={(event) => { event.preventDefault(); move("deposit", transfer); }}>
            <label className="field">Transfer amount in USDC
              <input inputMode="decimal" value={transfer} onChange={(event) => setTransfer(event.target.value)} required />
            </label>
            <button className="button dark" disabled={!loaded || busy}>Move to vault <ArrowDown size={15} /></button>
          </form>
        </article>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      {deployed && vault.cycle ? (
        <article className="vault-card vault-run">
          <div className="vault-card-heading"><h3>Active vault cycle</h3><span className="label">{vaultProfiles[deployed.objective].title} · {vaultHorizons[deployed.horizon].days} model days</span></div>
          <Routing quote={deployed} />
          <div className="vault-transfer">
            <div className="field"><label htmlFor="vault-scenario">Demo market outcome</label>
              <select id="vault-scenario" value={scenario} onChange={(event) => setScenario(event.target.value as CycleScenario)}>
                {Object.entries(vaultScenarios).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            <button type="button" className="button dark" disabled={busy} onClick={() => {
              const cycleId = vault.cycle?.id;
              if (cycleId) void transact((current) => settleVault(current, cycleId, scenario), "Paper proceeds and unallocated funds returned to the vault.");
            }}>Settle vault cycle <ArrowRight size={15} /></button>
          </div>
        </article>
      ) : (
        <article className="vault-card vault-run">
          <div className="vault-transfer">
            <button type="button" className="button outline" disabled={!loaded || busy || vault.available < MINIMUM} onClick={() => {
              setError("");
              try { setDraft({ quote: quoteVault(ledger, objective, horizon), id: crypto.randomUUID() }); }
              catch (problem) { setError(problem instanceof Error ? problem.message : "Unable to calculate an allocation."); }
            }}>Preview vault allocation <ArrowRight size={15} /></button>
          </div>
          {vault.available < MINIMUM && <p className="muted">Move at least 25 paper USDC into the vault to preview an allocation.</p>}
          {draft && <section className="vault-preview" aria-label="Vault allocation preview">
            <h4>Allocation preview</h4>
            <Routing quote={draft.quote} />
            <button className="button dark" type="button" disabled={busy} onClick={() => {
              void transact((current) => deployVault(current, draft.quote, draft.id, Date.now()),
                "Paper vault cycle started.");
            }}>Start vault cycle <ArrowRight size={15} /></button>
          </section>}
        </article>
      )}
      <div className="vault-balance-grid">
        <article className="vault-card">
          <h3>Withdraw liquid USDC</h3>
          <form className="vault-transfer" onSubmit={(event) => { event.preventDefault(); move("withdraw", withdrawal); }}>
            <label className="field">Withdraw amount in USDC
              <input inputMode="decimal" value={withdrawal} onChange={(event) => setWithdrawal(event.target.value)} required />
            </label>
            <button className="button outline" disabled={!loaded || busy || vault.available <= 0}>Withdraw to wallet</button>
          </form>
        </article>
        {last && <article className="vault-card">
          <div className="vault-card-heading"><h3>Latest settlement</h3><span className="label">{vaultScenarios[last.scenario]}</span></div>
          <dl className="receipt">
            <dt>Prediction proceeds</dt><dd>{usd(last.predictionProceeds)}</dd>
            <dt>Unallocated USDC released</dt><dd>{usd(last.lendingPrincipal)}</dd>
            {last.interest > 0 && <><dt>Legacy simulated interest</dt><dd>{usd(last.interest)}</dd></>}
            <dt>Returned to vault</dt><dd>{usd(last.total)}</dd>
            <dt>Cycle P&L</dt><dd>{usd(last.pnl)}</dd>
          </dl>
        </article>}
      </div>
      </details>
    </section>
  );
}
