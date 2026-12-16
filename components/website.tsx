"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight, ArrowUpRight, ChartNoAxesCombined, FlaskConical, Layers3, Orbit, Wallet,
} from "lucide-react";
import { BasketProposal } from "./basket-proposal";
import { useEventJournal } from "./use-event-journal";
import { events } from "../lib/events";
import { CapitalPreview } from "./capital-preview";
import { StrategyDialog } from "./dialogs";
import { PortfolioBuilder } from "./portfolio-builder";
import { ModelLab } from "./model-lab";
import { ManagedVault } from "./managed-vault";
import { KaminoRateCard, SmartWalletPanel, useLending } from "./live-lending";
import { marginQuote, settlePaperMarket } from "../lib/paper-margin";
import { applyPlan } from "../lib/composer";
import { readPaperLedger, savePaperLedger, subscribePaperLedger } from "../lib/paper-ledger";
import {
  activeRound, allocate, availableForProduct, cohortKey, emptyLedger, groupProducts,
  positionValue, settle, startNextRound, strategies, usd,
  type Ledger, type Strategy,
} from "../lib/strategies";
import { products } from "../lib/products";
import type { SmartWalletSnapshot } from "../lib/smart-wallet";

const categories = ["All strategies", "Macro", "Technology"] as const;
type Category = typeof categories[number];

export function Website() {
  const { address: walletAddress, rates } = useLending();
  const [ledger, setLedger] = useState<Ledger>(emptyLedger);
  const [loaded, setLoaded] = useState(false);
  const [category, setCategory] = useState<Category>("All strategies");
  const [selection, setSelection] = useState<{ strategy: Strategy; round: number }>();
  const [builder, setBuilder] = useState(false);
  const [lab, setLab] = useState(false);
  const [smartWallet, setSmartWallet] = useState<SmartWalletSnapshot>();
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const sync = () => {
      try { setLedger(readPaperLedger()); setLoaded(true); }
      catch { setLoaded(false); setError("Could not read the paper portfolio in this browser."); }
    };
    sync();
    return subscribePaperLedger(sync);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    const openLinkedBuilder = () => {
      if (window.location.hash === "#risk-builder") setBuilder(true);
    };
    openLinkedBuilder();
    window.addEventListener("hashchange", openLinkedBuilder);
    return () => window.removeEventListener("hashchange", openLinkedBuilder);
  }, [loaded]);

  const save = savePaperLedger;
  const showing = strategies.filter((item) => category === "All strategies" || item.category === category);
  return (
    <>
      <main id="main">
        <section className="content-section dashboard-intro" aria-labelledby="hero-title">
          <div><p className="topic-label">Prediction markets</p><h1 id="hero-title">Portfolio tools</h1>
            <p>Draft Kalshi baskets, test allocations and manage your Smart Wallet.</p></div>
          <a className="button dark" href="#baskets">Open Basket Studio <Layers3 size={17} aria-hidden="true" /></a>
        </section>

        <nav className="content-section workspace-jump" aria-label="Portfolio sections">
          <a href="#baskets">Basket Studio</a><a href="#lending">Smart Wallet</a>
          <a href="#simulation">Paper portfolio</a><a href="#portfolio">Positions</a>
        </nav>

        <div className="content-section">
          <KaminoRateCard />
        </div>

        <div className="content-section lending-grid capital-actions">
          <section className="vault-card basket-overview" id="baskets" aria-labelledby="basket-title">
            <div className="vault-card-heading">
              <h2 id="basket-title">Basket Studio</h2><span className="network-pill">Preview</span>
            </div>
            <p className="muted">Draft 3–5 YES or NO positions from Kalshi price history. Basket investment is planned.</p>
            <Link href="/" className="event-text-link">Find an event <ArrowUpRight size={15} aria-hidden="true" /></Link>
            <BasketProposal />
            <details className="underlying basket-funding">
              <summary>Preview funding</summary>
              <CapitalPreview />
            </details>
          </section>
          <SmartWalletPanel onSmartWallet={setSmartWallet} />
        </div>

        <SavedScenarios />

        <section className="content-section paper-heading" id="simulation" aria-labelledby="paper-title">
          <div><h2 id="paper-title">Paper portfolio</h2><p className="muted">Test allocations and settlement with simulated funds.</p></div>
          <button type="button" className="button outline" onClick={() => setLab(true)}><FlaskConical size={16} aria-hidden="true" /> Research lab</button>
        </section>
        <ManagedVault ledger={ledger} loaded={loaded} save={save} rates={rates} smartWallet={smartWallet?.owner === walletAddress ? smartWallet : undefined} />

        <section className="content-section strategy-section" id="strategies" aria-labelledby="strategy-title">
          <div className="section-heading">
            <h2 id="strategy-title">Paper strategies</h2>
          </div>
          <div className="strategy-controls">
            <div className="filter-row" role="group" aria-label="Filter strategies">
              {categories.map((item) => <button key={item} type="button" aria-pressed={category === item}
                onClick={() => setCategory(item)}>{item}</button>)}
            </div>
            <button type="button" className="button outline" id="risk-builder" disabled={!loaded} onClick={() => setBuilder(true)}>
              Build a portfolio <ArrowUpRight size={16} />
            </button>
          </div>
          <div className="strategy-list">
            {showing.map((item) => (
              <button className="strategy-row" type="button" key={item.id} onClick={() => setSelection({ strategy: item, round: activeRound(ledger, item.id) })}>
                <span className={`strategy-icon ${item.category.toLowerCase()}`}>
                  {item.category === "Macro" ? <ChartNoAxesCombined size={26} strokeWidth={1.55} /> : <Orbit size={27} strokeWidth={1.55} />}
                </span>
                <span className="strategy-name"><strong>{item.name}</strong><small>{item.summary}</small></span>
                <span className="strategy-time"><small>MODEL HORIZON</small><strong>{item.horizon}</strong></span>
                <span className="row-arrow" aria-hidden="true"><ArrowUpRight size={20} /></span>
              </button>
            ))}
          </div>
        </section>

        <section className="portfolio-shell" id="portfolio" aria-labelledby="portfolio-title">
          <div className="content-section portfolio-section">
            <div className="section-heading">
              <h2 id="portfolio-title">Direct positions</h2><span className="network-pill">Paper</span>
              <Link className="button plain" href="/app">Portfolio P&L <ArrowUpRight size={15} aria-hidden="true" /></Link>
            </div>
            <Portfolio ledger={ledger} loaded={loaded} notice={notice} error={error} onSettle={async (item, scenario, round) => {
              setError("");
              setNotice("");
              try {
                await save((current) => settle(current, item, scenario, round));
                setNotice(`${item.name} settled. Paper proceeds were returned to your balance.`);
              } catch (problem) {
                setError(problem instanceof Error ? problem.message : "Could not settle the cohort.");
              }
            }} onReopen={async (item, round) => {
              setError("");
              try {
                await save((current) => startNextRound(current, item.id, round));
                setNotice(`Cohort ${round + 1} opened for ${item.name}.`);
                setSelection({ strategy: item, round: round + 1 });
              } catch (problem) {
                setError(problem instanceof Error ? problem.message : "Could not open a new cohort.");
              }
            }} />
          </div>
        </section>
      </main>

      {selection && <StrategyDialog strategy={selection.strategy} round={selection.round}
        available={(product) => loaded ? availableForProduct(ledger, selection.strategy.id, product) : 0}
        settled={ledger.outcomes[cohortKey(selection.strategy.id, selection.round)] !== undefined} close={() => setSelection(undefined)}
        confirm={async (selected, product, amount, id) => {
          await save((current) => allocate(current, { strategyId: selected.id, round: selection.round, product, reserved: amount, id, createdAt: Date.now() }));
          setSelection(undefined);
          setError("");
          setNotice(`${usd(amount)} allocated to ${selected.name} · ${products[product].title}.`);
          requestAnimationFrame(() => document.getElementById("portfolio")?.scrollIntoView());
        }} />}
      {lab && <ModelLab close={() => setLab(false)} />}
      {builder && <PortfolioBuilder ledger={ledger} close={() => setBuilder(false)} confirm={async (plan, id) => {
        await save((current) => applyPlan(current, plan, id, Date.now()));
        setBuilder(false);
        setError("");
        setNotice(`${usd(plan.profile.budget - plan.cash)} allocated across ${plan.lines.length} strategies.`);
        requestAnimationFrame(() => document.getElementById("portfolio")?.scrollIntoView());
      }} />}
    </>
  );
}

function SavedScenarios() {
  const { journal, update } = useEventJournal();
  const scenarios = Object.values(journal.baskets).sort((first, second) => second.savedAt - first.savedAt);
  return <section id="saved-scenarios" className="content-section saved-scenarios" aria-labelledby="saved-scenarios-title">
    <div className="event-panel">
      <div className="event-panel-heading"><h2 id="saved-scenarios-title">Saved event scenarios</h2><span className="mode-label">Paper preview</span></div>
      {!scenarios.length && <p className="muted">Save a basket scenario from an event to compare it here.</p>}
      {scenarios.map((scenario) => {
        const event = events.find(({ slug }) => slug === scenario.event);
        if (!event) return null;
        return <div key={event.slug} className="saved-scenario-row">
          <Link className="event-text-link" href={`/events/${event.slug}#event-basket`}>{event.title} <ArrowUpRight size={15} aria-hidden="true" /></Link>
          <span>{usd(scenario.budgetCents)} budget · {usd(scenario.resultCents)} scenario value</span>
          <button className="button plain" type="button" aria-label={`Remove saved scenario for ${event.title}`} onClick={() => {
            update((previous) => {
              const baskets = { ...previous.baskets };
              delete baskets[event.slug];
              return { ...previous, baskets };
            });
          }}>Remove</button>
        </div>;
      })}
    </div>
  </section>;
}

function Portfolio({ ledger, loaded, notice, error, onSettle, onReopen }: {
  ledger: Ledger; loaded: boolean; notice: string; error: string;
  onSettle: (strategy: Strategy, scenario: number, round: number) => Promise<void>;
  onReopen: (strategy: Strategy, round: number) => Promise<void>;
}) {
  const [marketError, setMarketError] = useState("");
  const [scenarios, setScenarios] = useState<Record<string, number>>({});
  const [working, setWorking] = useState<string>();
  const positions = strategies.flatMap((item) => {
    const entries = ledger.allocations.filter(({ strategyId }) => strategyId === item.id);
    const rounds = Array.from(new Set(entries.map(({ round }) => round ?? 1))).sort((a, b) => b - a);
    return rounds.map((round) => {
      const key = cohortKey(item.id, round);
      const model = ledger.outcomes[key];
      const groups = groupProducts(entries.filter((entry) => (entry.round ?? 1) === round));
      const holdings = groups.map((position) => ({ ...position, value: positionValue(item, position, model) }));
      const capital = holdings.reduce((sum, holding) => sum + holding.amount, 0);
      const value = holdings.reduce((sum, holding) => sum + holding.value, 0);
      return { item, key, round, model, capital, value, holdings };
    });
  });
  const open = positions.filter(({ model }) => model === undefined);
  const received = positions.filter(({ model }) => model !== undefined).reduce((sum, position) => sum + position.value, 0);

  return (
    <>
      <dl className="portfolio-metrics">
        <div><dt>Available paper funds</dt><dd>{loaded ? usd(ledger.cash) : "—"}</dd></div>
        <div><dt>Open strategy value</dt><dd>{loaded ? usd(open.reduce((sum, position) => sum + position.value, 0)) : "—"}</dd></div>
        <div><dt>Received from settlements</dt><dd>{loaded ? usd(received) : "—"}</dd></div>
      </dl>
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {!!ledger.marketPositions?.length && <section className="position" id="feed-positions" aria-labelledby="feed-positions-title">
        <h3 id="feed-positions-title">Market positions from the feed</h3>
        <p className="muted">Simulate an outcome to settle all open paper orders for that ticker. Winning contracts pay $1 each before loan repayment. A loss costs only your margin. The simulated lender absorbs unpaid debt.</p>
        {marketError && <p role="alert">{marketError}</p>}
        {ledger.marketPositions.map((position, index, orders) => {
          const { margin, debt } = marginQuote(position.costCents, position.leverage ?? 1);
          const payout = position.result === position.side ? position.quantity * 100 - debt : 0;
          const firstOpen = orders.findIndex(p => p.ticker === position.ticker && !p.result) === index;
          return <div key={position.id}>
            <div className="allocation-line">
              <div><strong>{position.title}</strong><span className="label">{position.ticker} · {position.side} × {position.quantity} · {position.leverage ?? 1}×</span></div>
              <span className="allocation-numbers">{position.result
                ? <>Simulated {position.result} · Received {usd(payout)} · P&amp;L {usd(payout - margin)}</>
                : <>Cost {usd(position.costCents)} · Margin {usd(margin)} · Loan {usd(debt)}</>}</span>
            </div>
            {firstOpen && <div className="related-market-actions">
              {(["YES", "NO"] as const).map(result => <button type="button" className="button outline" key={result}
                disabled={!!working} onClick={async () => {
                  setWorking(position.id);
                  setMarketError("");
                  try { await savePaperLedger(current => settlePaperMarket(current, position.ticker, result)); }
                  catch { setMarketError("Could not settle the paper orders."); }
                  finally { setWorking(undefined); }
                }}>Simulate {result}</button>)}
            </div>}
          </div>;
        })}
      </section>}
      {loaded && !positions.length && !ledger.marketPositions?.length && <div className="portfolio-empty">
        <Wallet size={24} strokeWidth={1.6} />
        <div><strong>No allocations yet</strong><p>Choose a strategy to see your first position here.</p></div>
        <a href="#strategies" className="button outline">Browse strategies <ArrowRight size={16} /></a>
      </div>}
      {positions.map(({ item, key, round, model, capital, value, holdings }) => <article className="position" key={key}>
        <div className="position-heading"><div><h3>{item.name}</h3><span className="label">Cohort {round}</span></div><span className="label">
          {model === undefined ? "OPEN · MODEL MARK" : `SETTLED · ${item.scenarios[model].title.toUpperCase()}`}
        </span></div>
        <dl className="receipt">
          <dt>Allocated capital</dt><dd>{usd(capital)}</dd>
          <dt>{model === undefined ? "Model exit estimate" : "Paper payout"}</dt><dd>{usd(value)}</dd>
          <dt>{model === undefined ? "Estimated P&L" : "Realized P&L"}</dt><dd>{usd(value - capital)}</dd>
        </dl>
        <table className="risk-table portfolio-products">
          <thead><tr><th scope="col">Product</th><th scope="col">Allocated</th>
            <th scope="col">{model === undefined ? "Model value" : "Received"}</th><th scope="col">P&L</th></tr></thead>
          <tbody>{holdings.map(({ product, amount, value: productValue }) => <tr key={product}>
            <th scope="row">{products[product].title}</th><td>{usd(amount)}</td><td>{usd(productValue)}</td>
            <td className={productValue < amount ? "loss" : ""}>{usd(productValue - amount)}</td>
          </tr>)}</tbody>
        </table>
        {model === undefined && <div className="settlement-controls">
          <label className="field">Demo settlement scenario
            <select value={scenarios[key] ?? 1}
              onChange={(event) => setScenarios({ ...scenarios, [key]: Number(event.target.value) })}>
              {item.scenarios.map(({ title }, index) => <option key={title} value={index}>{title}</option>)}
            </select>
          </label>
          <button className="button outline" disabled={Boolean(working)} type="button" onClick={async () => {
            setWorking(key);
            try { await onSettle(item, scenarios[key] ?? 1, round); }
            finally { setWorking(undefined); }
          }}>Settle demo cohort <ArrowRight size={15} /></button>
        </div>}
        {model !== undefined && round === activeRound(ledger, item.id) &&
          <div className="settlement-controls"><button className="button outline" disabled={Boolean(working)} type="button"
            onClick={async () => {
              setWorking(key);
              try { await onReopen(item, round); }
              finally { setWorking(undefined); }
            }}>Open next paper cohort <ArrowRight size={15} /></button></div>}
      </article>)}
    </>
  );
}
