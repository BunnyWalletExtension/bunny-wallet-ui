"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { compose, STRATEGY_CAP, type Objective, type Plan } from "../lib/composer";
import { products } from "../lib/products";
import { budgetCents, MINIMUM, strategies, usd, type Ledger } from "../lib/strategies";
import { Modal } from "./dialogs";

const objectiveLabels: Record<Objective, string> = {
  balanced: "Balanced",
  preserve: "Limit downside",
  upside: "Prioritize modeled upside",
};

type Preview = { plan: Plan; id: string };

export function PortfolioBuilder({ ledger, close, confirm }: {
  ledger: Ledger; close: () => void; confirm: (plan: Plan, id: string) => Promise<void>;
}) {
  const [budget, setBudget] = useState(String(Math.min(500, ledger.cash / 100)));
  const [horizon, setHorizon] = useState(75);
  const [maxLoss, setMaxLoss] = useState("40");
  const [objective, setObjective] = useState<Objective>("balanced");
  const [preview, setPreview] = useState<Preview>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);

  function invalidate() {
    setPreview(undefined);
    setError("");
  }

  return (
    <Modal title="Portfolio builder" close={close}>
      <p className="modal-intro">Compare an allocation across current paper cohorts. You set the budget, horizon and maximum modeled loss.</p>
      <form className="form-panel builder-form" onSubmit={(event) => {
        event.preventDefault();
        setError("");
        setPreview(undefined);
        try {
          const plan = compose(ledger, { budget: budgetCents(budget), maxLoss: Number(maxLoss), horizon, objective });
          setPreview({ plan, id: crypto.randomUUID() });
        } catch (problem) {
          setError(problem instanceof Error ? problem.message : "Could not generate a portfolio.");
        }
      }}>
        <div className="builder-fields">
          <label className="field">Paper budget in USD
            <input inputMode="decimal" value={budget} required disabled={busy}
              onChange={(event) => { setBudget(event.target.value); invalidate(); }} />
          </label>
          <label className="field">Maximum modeled loss (%)
            <input type="number" min="0" max="100" step="1" required value={maxLoss} disabled={busy}
              onChange={(event) => { setMaxLoss(event.target.value); invalidate(); }} />
          </label>
          <div className="field"><label htmlFor="builder-horizon">Horizon</label>
            <select id="builder-horizon" value={horizon} disabled={busy} onChange={(event) => { setHorizon(Number(event.target.value)); invalidate(); }}>
              {[30, 45, 60, 75, 90].map((days) => <option key={days} value={days}>{days} days</option>)}
            </select>
          </div>
          <div className="field"><label htmlFor="builder-objective">Objective</label>
            <select id="builder-objective" value={objective} disabled={busy}
              onChange={(event) => { setObjective(event.target.value as Objective); invalidate(); }}>
              {Object.entries(objectiveLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </div>
        </div>
        <p className="muted">{usd(ledger.cash)} available. At most {STRATEGY_CAP}% of the input budget per strategy.</p>
        <button className="button dark" disabled={busy || ledger.cash < MINIMUM}>Build paper plan <ArrowRight size={16} /></button>
      </form>
      {preview && <PlanPreview key={preview.id} plan={preview.plan} />}
      {error && <p className="error" role="alert">{error}</p>}
      {!!preview?.plan.lines.length && <button className="button dark confirm-plan" type="button" disabled={busy} onClick={async () => {
        if (writing.current) return;
        writing.current = true;
        setBusy(true);
        setError("");
        try { await confirm(preview.plan, preview.id); }
        catch (problem) { setError(problem instanceof Error ? problem.message : "Could not save this plan."); }
        finally { writing.current = false; setBusy(false); }
      }}>{busy ? "Applying…" : "Confirm paper plan"} <ArrowRight size={16} /></button>}
    </Modal>
  );
}

function PlanPreview({ plan }: { plan: Plan }) {
  const [ai, setAi] = useState(false);
  const [explaining, setExplaining] = useState(false);
  const [explanation, setExplanation] = useState("");
  const [error, setError] = useState("");
  const controller = useRef<AbortController | null>(null);
  const { budget, horizon, objective, maxLoss } = plan.profile;
  const modeledLoss = Math.max(0, budget - plan.worst);
  const lossPercent = Math.round(modeledLoss / budget * 10_000) / 100;
  const percent = (amount: number) => Math.min(100, Math.round(amount / budget * 10_000) / 100);
  useEffect(() => {
    const request = new AbortController();
    fetch("/api/explain-portfolio", { signal: request.signal })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => { if (!request.signal.aborted) setAi(data?.enabled === true); })
      .catch(() => {});
    return () => { request.abort(); controller.current?.abort(); };
  }, []);

  async function explain() {
    const request = new AbortController();
    controller.current = request;
    setExplaining(true);
    setError("");
    try {
      const response = await fetch("/api/explain-portfolio", {
        method: "POST", signal: request.signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({
          objective, horizon, maxLoss, modeledLoss: lossPercent, cashWeight: percent(plan.cash),
          lines: plan.lines.map(({ strategyId, product, amount }) => ({ strategyId, product, weight: percent(amount) })),
        }),
      });
      const data = await response.json();
      if (!response.ok || typeof data.explanation !== "string") throw new Error(data.error || "Could not get an explanation.");
      if (!request.signal.aborted) setExplanation(data.explanation);
    } catch (problem) {
      if (!request.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not get an explanation.");
    } finally {
      if (!request.signal.aborted) setExplaining(false);
    }
  }

  return (
    <section className="builder-preview" aria-label="Calculated plan">
      <div className="product-heading"><h3>Calculated plan</h3><span>{objectiveLabels[objective]} · {horizon} days</span></div>
      {!plan.lines.length && <p role="status" className="muted">Cash only. The available modeled products did not improve this objective within the limits you set.</p>}
      <table className="risk-table">
        <thead><tr><th scope="col">Allocation</th><th scope="col">Weight</th><th scope="col">Paper USD</th></tr></thead>
        <tbody>
          {plan.lines.map((line) => <tr key={line.strategyId}>
            <th scope="row">{strategies.find(({ id }) => id === line.strategyId)?.name}
              <small>{products[line.product].title} · Cohort {line.round} · {line.days} days</small>
            </th>
            <td>{percent(line.amount)}%</td><td>{usd(line.amount)}</td>
          </tr>)}
          <tr><th scope="row">Cash kept in wallet</th><td>{percent(plan.cash)}%</td><td>{usd(plan.cash)}</td></tr>
        </tbody>
      </table>
      <dl className="receipt">
        <dt>Modeled loss if all legs lose</dt><dd>{usd(modeledLoss)} ({lossPercent}%)</dd>
        <dt>Value in combined mixed scenarios</dt><dd>{usd(plan.mixed)}</dd>
        <dt>Value if all legs win</dt><dd>{usd(plan.best)}</dd>
      </dl>
      <p className="muted">The calculation assumes losses can occur together and applies the selected product’s payout rules. Results use sample prices and outcomes.</p>
      {ai && !!plan.lines.length && !explanation && <button type="button" className="button outline" disabled={explaining}
        onClick={() => void explain()}><Sparkles size={15} /> {explaining ? "Requesting explanation…" : "Explain with Claude"}</button>}
      {explanation && <div className="form-panel" role="status"><strong>Claude explanation</strong><p>{explanation}</p></div>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
