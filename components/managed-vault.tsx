"use client";

import { useRef, useState } from "react";
import { ArrowDown, ArrowRight, Layers3, Wallet } from "lucide-react";
import { products } from "../lib/products";
import { budgetCents, MINIMUM, strategies, usd, type Ledger } from "../lib/strategies";
import {
  deployVault, paperTransfer, quoteVault, settleVault, VAULT_APY, vaultFor, vaultHorizons, vaultProfiles, vaultScenarios,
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
        <div><dt><span className="routing-dot lending" /> USDC lending</dt><dd>{usd(quote.lending)} <small>{percent(quote.lending)}</small></dd></div>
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
        <p className="muted">All vault funds stay in lending for this cycle. Prediction allocation requires an eligible basket and at least $25 within the exposure cap.</p>
      )}
      <dl className="receipt">
        <dt>Risk preference</dt><dd>{profile.risk}/100</dd>
        <dt>Prediction exposure cap</dt><dd>{profile.maxExposure}% of vault</dd>
        <dt>Loss if all modeled positions lose</dt><dd>{usd(Math.max(0, quote.prediction - quote.predictionProceeds.worst))}</dd>
        <dt>Estimated lending interest · {VAULT_APY * 100}% model APY</dt><dd>{usd(quote.interest)}</dd>
      </dl>
    </>
  );
}

export function ManagedVault({ ledger, loaded, save }: { ledger: Ledger; loaded: boolean; save: SaveLedger }) {
  const vault = vaultFor(ledger);
  const [funding, setFunding] = useState("500");
  const [transfer, setTransfer] = useState("500");
  const [withdrawal, setWithdrawal] = useState("");
  const [objective, setObjective] = useState<VaultProfile>("balanced");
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

  return (
    <section className="content-section managed-vault strategy-section" id="vault" aria-labelledby="vault-title">
      <div className="section-heading">
        <div><p className="section-label"><span /> MANAGE</p><h2 id="vault-title">Managed vault</h2></div>
        <p>Fund the paper wallet, move USDC into the vault and choose an investment objective. Unallocated capital earns modeled lending interest during the cycle.</p>
      </div>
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
          <p className="muted">Deposits added during this cycle stay liquid for the next one. Settlement advances the demo through the selected number of model days.</p>
          <div className="vault-transfer">
            <div className="field"><label htmlFor="vault-scenario">Demo market outcome</label>
              <select id="vault-scenario" value={scenario} onChange={(event) => setScenario(event.target.value as CycleScenario)}>
                {Object.entries(vaultScenarios).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            <button type="button" className="button dark" disabled={busy} onClick={() => {
              const cycleId = vault.cycle?.id;
              if (cycleId) void transact((current) => settleVault(current, cycleId, scenario), "Prediction proceeds and lending funds returned to the vault.");
            }}>Settle vault cycle <ArrowRight size={15} /></button>
          </div>
        </article>
      ) : (
        <article className="vault-card vault-run">
          <h3>Personalize allocation</h3>
          <fieldset className="vault-objectives" disabled={busy}>
            <legend>Investment objective</legend>
            <div className="vault-profiles">
              {Object.entries(vaultProfiles).map(([id, profile]) => <label key={id}>
                <input type="radio" name="vault-objective" value={id} checked={objective === id}
                  onChange={() => { setObjective(id as VaultProfile); setDraft(undefined); }} />
                <span><strong>{profile.title}</strong><small>{profile.description}</small></span>
              </label>)}
            </div>
          </fieldset>
          <div className="vault-transfer">
            <div className="field"><label htmlFor="vault-horizon">Investment horizon</label>
              <select id="vault-horizon" value={horizon} disabled={busy} onChange={(event) => { setHorizon(event.target.value as VaultHorizon); setDraft(undefined); }}>
                {Object.entries(vaultHorizons).map(([id, { title, days }]) => <option key={id} value={id}>{title} · {days} model days</option>)}
              </select>
            </div>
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
                "Vault cycle started. Unallocated USDC moved into modeled lending.");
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
            <dt>Lending principal returned</dt><dd>{usd(last.lendingPrincipal)}</dd>
            <dt>Lending interest</dt><dd>{usd(last.interest)}</dd>
            <dt>Returned to vault</dt><dd>{usd(last.total)}</dd>
            <dt>Cycle P&L</dt><dd>{usd(last.pnl)}</dd>
          </dl>
        </article>}
      </div>
    </section>
  );
}
