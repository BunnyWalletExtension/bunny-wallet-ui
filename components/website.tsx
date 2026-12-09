"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown, ArrowRight, ArrowUpRight, ChartNoAxesCombined, CircleDot, Layers3, Orbit, Rabbit, Wallet,
} from "lucide-react";
import { MarketDialog, StrategyDialog } from "./dialogs";
import { PortfolioBuilder } from "./portfolio-builder";
import { ModelLab } from "./model-lab";
import { ManagedVault } from "./managed-vault";
import { LiveLending } from "./live-lending";
import { applyPlan } from "../lib/composer";
import {
  activeRound, allocate, availableForProduct, cohortKey, emptyLedger, groupProducts,
  positionValue, settle, startNextRound, strategies, usd,
  type Ledger, type Strategy,
} from "../lib/strategies";
import { products } from "../lib/products";

const storageKey = "bunnywallet.managed-web.v1";
const categories = ["All strategies", "Macro", "Technology"] as const;
type Category = typeof categories[number];

function readLedger(): Ledger {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return emptyLedger();
  const ledger = JSON.parse(raw) as Ledger;
  if (ledger.version !== 1 || !Number.isSafeInteger(ledger.cash) ||
      !Array.isArray(ledger.allocations) || !ledger.outcomes) throw new Error("The saved portfolio could not be read.");
  return ledger;
}

export function Website() {
  const [ledger, setLedger] = useState<Ledger>(emptyLedger);
  const [loaded, setLoaded] = useState(false);
  const [category, setCategory] = useState<Category>("All strategies");
  const [selection, setSelection] = useState<{ strategy: Strategy; round: number }>();
  const [markets, setMarkets] = useState(false);
  const [builder, setBuilder] = useState(false);
  const [lab, setLab] = useState(false);
  const [walletPicker, setWalletPicker] = useState(false);
  const [walletAddress, setWalletAddress] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const sync = () => {
      try { setLedger(readLedger()); setLoaded(true); }
      catch { setLoaded(false); setError("Could not read the paper portfolio in this browser."); }
    };
    sync();
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey || event.key === null) sync();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  async function save(change: (current: Ledger) => Ledger) {
    const commit = () => {
      const updated = change(readLedger());
      localStorage.setItem(storageKey, JSON.stringify(updated));
      setLedger(updated);
    };
    if (navigator.locks) await navigator.locks.request(storageKey, commit);
    else commit();
  }

  const showing = strategies.filter((item) => category === "All strategies" || item.category === category);
  return (
    <>
      <header className="site-header" id="top">
        <a className="wordmark" href="#top" aria-label="BunnyWallet home">
          <span className="brand-mark"><Rabbit size={25} strokeWidth={1.8} /></span>BunnyWallet
        </a>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#vault">Vault</a>
          <a href="#strategies">Strategies</a>
          <button type="button" onClick={() => setMarkets(true)}>Markets</button>
          <button type="button" onClick={() => setLab(true)}>Model Lab</button>
          <a href="#portfolio">Portfolio</a>
        </nav>
        {walletAddress ? <a href="#lending" className="button header-action">
          {walletAddress.slice(0, 4)}…{walletAddress.slice(-4)} <Wallet size={16} />
        </a> : <button type="button" className="button header-action" onClick={() => setWalletPicker(true)}>
          Connect wallet <Wallet size={16} />
        </button>}
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-content">
            <div className="hero-label"><CircleDot size={14} /> PREDICTION MARKETS</div>
            <h1 id="hero-title">Managed<br />prediction<br />portfolios.</h1>
            <p>Preview managed prediction strategies and compare live USDC lending on Solana.</p>
            <a href="#vault" className="button hero-action">Open managed vault <ArrowDown size={17} /></a>
          </div>
          <a href="#vault" className="hero-card" aria-label="Open the managed vault">
            <span className="hero-card-icon"><Layers3 size={20} strokeWidth={1.6} /></span>
            <span><strong>Managed vault</strong><small>{loaded ? `${usd(ledger.cash)} available` : "$1,000 virtual starting balance"}</small></span>
            <ArrowUpRight size={19} className="hero-card-arrow" />
          </a>
        </section>

        <section className="market-band" aria-label="Product details">
          <a href="#lending"><span className="band-indicator" /> <strong>Live USDC lending</strong></a>
          <div><strong>2</strong> strategies</div>
          <div><strong>3</strong> risk tiers per strategy</div>
          <button type="button" onClick={() => setMarkets(true)}>Kalshi market feed <ArrowUpRight size={15} /></button>
        </section>

        <LiveLending choosing={walletPicker} choose={setWalletPicker} onAddress={setWalletAddress} />
        <ManagedVault ledger={ledger} loaded={loaded} save={save} />

        <section className="content-section strategy-section" id="strategies" aria-labelledby="strategy-title">
          <div className="section-heading">
            <div><p className="section-label"><span /> INVEST</p><h2 id="strategy-title">Explore strategies</h2></div>
            <p>Choose a direct basket, a risk tranche or an Earn Note. Compare payouts across scenarios before allocating paper funds.</p>
          </div>
          <div className="strategy-controls">
            <div className="filter-row" role="group" aria-label="Filter strategies">
              {categories.map((item) => <button key={item} type="button" aria-pressed={category === item}
                onClick={() => setCategory(item)}>{item}</button>)}
            </div>
            <button type="button" className="button outline" disabled={!loaded} onClick={() => setBuilder(true)}>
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
              <div><p className="section-label"><span /> TRACK</p><h2 id="portfolio-title">Direct positions</h2></div>
              <p>Review your model positions and the cash received when a demo cohort settles.</p>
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

      <footer className="site-footer">
        <a className="wordmark" href="#top"><span className="brand-mark"><Rabbit size={23} strokeWidth={1.8} /></span>BunnyWallet</a>
        <span>Paper investing · Model positions and virtual funds</span>
        <a href="#top">Back to top <ArrowUpRight size={15} /></a>
      </footer>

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
      {markets && <MarketDialog close={() => setMarkets(false)} />}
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

function Portfolio({ ledger, loaded, notice, error, onSettle, onReopen }: {
  ledger: Ledger; loaded: boolean; notice: string; error: string;
  onSettle: (strategy: Strategy, scenario: number, round: number) => Promise<void>;
  onReopen: (strategy: Strategy, round: number) => Promise<void>;
}) {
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
        <div><dt>Open portfolio value</dt><dd>{loaded ? usd(open.reduce((sum, position) => sum + position.value, 0)) : "—"}</dd></div>
        <div><dt>Received from settlements</dt><dd>{loaded ? usd(received) : "—"}</dd></div>
      </dl>
      {notice && <p className="notice" role="status">{notice}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      {loaded && !positions.length && <div className="portfolio-empty">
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
