"use client";

import { useEffect, useState } from "react";
import {
  ArrowDown, ArrowRight, ArrowUpRight, ChartNoAxesCombined, CircleDot, Layers3, Orbit, Rabbit, Wallet,
} from "lucide-react";
import { MarketDialog, StrategyDialog } from "./dialogs";
import {
  allocate, emptyLedger, markValue, scenarioValue, settle, strategies, usd,
  type Ledger, type Strategy,
} from "../lib/strategies";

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
  const [strategy, setStrategy] = useState<Strategy>();
  const [markets, setMarkets] = useState(false);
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
          <a href="#strategies">Strategies</a>
          <button type="button" onClick={() => setMarkets(true)}>Markets</button>
          <a href="#portfolio">Portfolio</a>
        </nav>
        <a href="#portfolio" className="button header-action">Paper wallet <Wallet size={16} /></a>
      </header>

      <main>
        <section className="hero" aria-labelledby="hero-title">
          <div className="hero-content">
            <div className="hero-label"><CircleDot size={14} /> PREDICTION MARKETS</div>
            <h1 id="hero-title">Managed<br />prediction<br />portfolios.</h1>
            <p>Explore curated positions across real-world events and track a simulated allocation in one place.</p>
            <a href="#strategies" className="button hero-action">Explore strategies <ArrowDown size={17} /></a>
          </div>
          <a href="#portfolio" className="hero-card" aria-label="Open the paper portfolio">
            <span className="hero-card-icon"><Layers3 size={20} strokeWidth={1.6} /></span>
            <span><strong>Paper portfolio</strong><small>{loaded ? `${usd(ledger.cash)} available` : "$1,000 virtual starting balance"}</small></span>
            <ArrowUpRight size={19} className="hero-card-arrow" />
          </a>
        </section>

        <section className="market-band" aria-label="Product details">
          <div><span className="band-indicator" /> <strong>Paper investing</strong></div>
          <div><strong>2</strong> strategies</div>
          <div><strong>3</strong> positions per basket</div>
          <button type="button" onClick={() => setMarkets(true)}>Kalshi market feed <ArrowUpRight size={15} /></button>
        </section>

        <section className="content-section strategy-section" id="strategies" aria-labelledby="strategy-title">
          <div className="section-heading">
            <div><p className="section-label"><span /> INVEST</p><h2 id="strategy-title">Explore strategies</h2></div>
            <p>Each basket has predefined positions, weights and a model horizon. Review its composition before allocating paper funds.</p>
          </div>
          <div className="filter-row" role="group" aria-label="Filter strategies">
            {categories.map((item) => <button key={item} type="button" aria-pressed={category === item}
              onClick={() => setCategory(item)}>{item}</button>)}
          </div>
          <div className="strategy-list">
            {showing.map((item) => (
              <button className="strategy-row" type="button" key={item.id} onClick={() => setStrategy(item)}>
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
              <div><p className="section-label"><span /> TRACK</p><h2 id="portfolio-title">Your portfolio</h2></div>
              <p>Review your model positions and the cash received when a demo cohort settles.</p>
            </div>
            <Portfolio ledger={ledger} loaded={loaded} notice={notice} error={error} onSettle={async (item, scenario) => {
              setError("");
              setNotice("");
              try {
                await save((current) => settle(current, item, scenario));
                setNotice(`${item.name} settled. Paper proceeds were returned to your balance.`);
              } catch (problem) {
                setError(problem instanceof Error ? problem.message : "Could not settle the cohort.");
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

      {strategy && <StrategyDialog strategy={strategy} balance={loaded ? ledger.cash : 0}
        settled={ledger.outcomes[strategy.id] !== undefined} close={() => setStrategy(undefined)}
        confirm={async (selected, amount, id) => {
          await save((current) => allocate(current, { strategyId: selected.id, reserved: amount, id, createdAt: Date.now() }));
          setStrategy(undefined);
          setError("");
          setNotice(`${usd(amount)} allocated to ${selected.name}.`);
          requestAnimationFrame(() => document.getElementById("portfolio")?.scrollIntoView());
        }} />}
      {markets && <MarketDialog close={() => setMarkets(false)} />}
    </>
  );
}

function Portfolio({ ledger, loaded, notice, error, onSettle }: {
  ledger: Ledger; loaded: boolean; notice: string; error: string;
  onSettle: (strategy: Strategy, scenario: number) => Promise<void>;
}) {
  const [scenarios, setScenarios] = useState<Record<string, number>>({});
  const [working, setWorking] = useState<string>();
  const positions = strategies.flatMap((item) => {
    const entries = ledger.allocations.filter(({ strategyId }) => strategyId === item.id);
    if (!entries.length) return [];
    const model = ledger.outcomes[item.id];
    const capital = entries.reduce((sum, entry) => sum + entry.reserved, 0);
    const value = entries.reduce((sum, entry) =>
      sum + (model === undefined ? markValue(item, entry.reserved) : scenarioValue(item, entry.reserved, model)), 0);
    return [{ item, model, capital, value }];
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
      {positions.map(({ item, model, capital, value }) => <article className="position" key={item.id}>
        <div className="position-heading"><h3>{item.name}</h3><span className="label">
          {model === undefined ? "OPEN · MODEL MARK" : `SETTLED · ${item.scenarios[model].title.toUpperCase()}`}
        </span></div>
        <dl className="receipt">
          <dt>Allocated capital</dt><dd>{usd(capital)}</dd>
          <dt>{model === undefined ? "Model exit estimate" : "Paper payout"}</dt><dd>{usd(value)}</dd>
          <dt>{model === undefined ? "Estimated P&L" : "Realized P&L"}</dt><dd>{usd(value - capital)}</dd>
        </dl>
        {model === undefined && <div className="settlement-controls">
          <label className="field">Demo settlement scenario
            <select value={scenarios[item.id] ?? 1}
              onChange={(event) => setScenarios({ ...scenarios, [item.id]: Number(event.target.value) })}>
              {item.scenarios.map(({ title }, index) => <option key={title} value={index}>{title}</option>)}
            </select>
          </label>
          <button className="button outline" disabled={Boolean(working)} type="button" onClick={async () => {
            setWorking(item.id);
            try { await onSettle(item, scenarios[item.id] ?? 1); }
            finally { setWorking(undefined); }
          }}>Settle demo cohort <ArrowRight size={15} /></button>
        </div>}
      </article>)}
    </>
  );
}
