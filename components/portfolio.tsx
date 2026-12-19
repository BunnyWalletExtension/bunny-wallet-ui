"use client";
import { NetworkPicker } from "./network-picker";

import { useState } from "react";
import { WalletBalances } from "./wallet-balances";
import { PnlHistory } from "./pnl-history";
import { portfolioSummary } from "../lib/portfolio";
import {PositionAction} from "./position-action";
import {useVaultTrades} from "./use-vault-trades";
import "./vault-health.css";
import { useLending } from "./live-lending";
import { emptyLedger } from "../lib/strategies";
import { ClosedPositions, OpenPositions, Pnl, TradeDetail, percent } from "./portfolio-positions";

const devnet = process.env.NEXT_PUBLIC_TEST_POOL === "1";

export function Portfolio() {
  const {address,openWallet}=useLending();
  if(!address)return <main id="main" className="portfolio-view">
    <div className="portfolio-heading"><h1>Portfolio</h1><NetworkPicker/></div>
    <section className="trade-panel empty-portfolio">
      <p>Connect your wallet to view your positions and P&amp;L.</p>
      <button type="button" className="button dark" onClick={openWallet}>Connect wallet</button>
    </section>
  </main>;
  return <WalletPortfolio key={address} wallet={address}/>;
}

function WalletPortfolio({wallet}:{wallet:string}) {
  const chain=useVaultTrades(devnet?wallet:undefined);
  const [selected, setSelected] = useState<string>();
  const [action,setAction]=useState<"exit"|"add">();
  function select(id?:string,mode?:"exit"|"add"){setAction(mode);setSelected(id)}
  const ledger = emptyLedger();
  const summary = portfolioSummary(ledger,new Map(),chain.trades);
  const funded = [...summary.rows,...summary.closed].reduce((a,b)=>a+b.capital,0);
  const settled = chain.trades.flatMap(p=>p.closed && p.order?.result?[p.order]:[]);
  const wins = settled.filter(order => order.result === order.side).length;
  const active = selected && (summary?.rows.find(row => row.id === selected) ?? summary?.closed.find(row => row.id === selected));
  return <main id="main" className="portfolio-view">
    <div className="portfolio-heading">
      <h1>Portfolio</h1>
      <NetworkPicker/>
    </div>
    {devnet && <div className="devnet-portfolio">
      <WalletBalances wallet={wallet} rows={chain.loading || chain.failed ? undefined : summary.rows}/>
      {chain.failed && <p role="status">{chain.loading?"Devnet unavailable · Retrying…":"Last snapshot · Reconnecting…"}</p>}
    </div>}
    {!devnet ? <p role="status">SolDevnet unavailable</p> : chain.loading ? (chain.failed?null:<p role="status">Loading positions…</p>) :
      <div className="portfolio-grid">
        <section id="performance" className="portfolio-total trade-panel" aria-labelledby="total-label">
          <h2 id="total-label">Trading P&amp;L{chain.trades.some(t=>!t.closed && t.chain?.source!=="Oracle") && " · Estimated"}</h2>
          <div className="portfolio-return">
            <Pnl cents={summary.total} />
            {summary.total !== null && funded>0 && <span data-sign={Math.sign(summary.total)} title={chain.trades.length?"Return on position capital":"Return on funded capital"}>{percent.format(summary.total / funded)}</span>}
          </div>
          <div className="portfolio-split">
            <span>Realized <Pnl cents={summary.realized} /></span>
            <span>Unrealized <Pnl cents={summary.total === null ? null : summary.total - summary.realized} /></span>
            <span>Market win rate <strong>{settled.length ? (wins / settled.length * 100).toFixed(1) + "%" : "—"}</strong>
              {settled.length > 0 && <span className="win-meter" aria-hidden="true" style={{ background: `conic-gradient(var(--positive) ${wins / settled.length * 100}%, var(--rule) 0)` }} />}
            </span>
          </div>
          {summary.total === null && <p role="status">Some prices unavailable</p>}
          <PnlHistory ledger={ledger} chain={summary.closed.filter(row=>row.chain)} openPnl={summary.total===null?null:summary.total-summary.realized} />
        </section>
        <OpenPositions rows={summary.rows} select={select} loading={false} />
        <ClosedPositions rows={summary.closed} select={select} />
        {active && action && active.order && !active.closed ?
          <PositionAction key={active.id} position={active} action={action} owner={wallet} close={()=>select(undefined)} /> :
          active && !action && <TradeDetail position={active} act={setAction} close={() => select(undefined)} />}
      </div>}
  </main>;
}
