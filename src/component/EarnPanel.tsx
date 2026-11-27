import { useState } from 'react';
import type { ReactNode } from 'react';
import type { ChainState, EarnAsset } from './useSurfpoolWallet';
import UiIcon from './UiIcon';
import { SUPPORTED_PROTOCOLS, type ProtocolId } from '../data/walletCatalog';
import { ProtocolLogo, CoinLogo } from './CatalogLogo';
export type { ProtocolId } from '../data/walletCatalog';
export const PROTOCOLS = SUPPORTED_PROTOCOLS;
const number=(n:number|undefined)=>n===undefined?'—':n.toLocaleString('en-US',{maximumFractionDigits:9,minimumFractionDigits:2});
export const feeLabel=(bps:number|undefined)=>bps===undefined?'—':`${bps/100}%`;
export const ProtocolMark = ProtocolLogo;
type Props={proContent:ReactNode;asset:EarnAsset;protocol:ProtocolId;onAsset:(a:EarnAsset)=>void;onProtocol:(p:ProtocolId)=>void;state:ChainState|null;ready:boolean;busy:boolean;onDeposit:()=>void;onWithdraw:()=>void;onRefresh:()=>void;tools:ReactNode};
export default function EarnPanel({asset,protocol,onAsset,onProtocol,state,ready,busy,onDeposit,onWithdraw,onRefresh,tools,proContent}:Props){
 const [view,setView]=useState<'simple'|'pro'|null>(null);
 const current=state?.earn?.mode;const selected=view??(current==='pro'?'pro':'simple');
 const tokenPosition=state?.positions?.[asset];
 const position=tokenPosition?.protocol??(asset==='USDC'?state?.earn?.protocol:null);const supported=!!tokenPosition||asset==='USDC';
 const values=tokenPosition??(asset==='USDC'?state:null);
 const fee=state?.earn?.fees[protocol];const activeFee=current==='pro'||current==='external'?fee?.proBps:fee?.simpleBps;
 const available=state?.markets?.[`${protocol}:${asset}`]?.available===true;
 const canDeposit=ready&&current==='simple'&&!state?.earn?.pendingSwitch&&(!position||position===protocol)&&available;
 const profit=values&&supported?values.assets-values.principal:undefined;
 return <div className="bw-earn-panel">
  <div className="bw-mode-picker" role="group" aria-label="Earn mode">
   <button aria-pressed={selected==='simple'} disabled={busy} className={selected==='simple'?'selected':''} onClick={()=>setView('simple')}><UiIcon name="user"/><span>Simple<small>You manage</small></span>{current==='simple'&&<span className="bw-mode-current" aria-label="Current on-chain mode"/>}</button>
   <button aria-pressed={selected==='pro'} disabled={busy} className={selected==='pro'?'selected':''} onClick={()=>setView('pro')}><UiIcon name="automation"/><span>Pro<small>Bot assistant</small></span>{current==='pro'&&<span className="bw-mode-current" aria-label="Current on-chain mode"/>}</button>
  </div>
  {selected==='simple'?<>
   <div className="bw-earn-token-picker"><label htmlFor="bw-earn-token">Asset</label><div><CoinLogo id={asset.toLowerCase() as 'usdc'|'usdt'|'wsol'}/><select id="bw-earn-token" value={asset} disabled={busy} onChange={e=>{const a=e.target.value as EarnAsset;onAsset(a);const p=state?.positions?.[a]?.protocol;if(p)onProtocol(p);else if(!state?.markets?.[`${protocol}:${a}`]?.available)onProtocol('jupiter');}}><option value="USDC">USDC</option><option value="USDT">USDT</option><option value="WSOL">wSOL</option></select></div></div>
   <section className="bw-balance-card bw-earn-card"><div className="bw-balance-label">Earn balance<span>{asset==='WSOL'?'wSOL':asset}</span></div><div className="bw-big-number">{number(supported?values?.assets:undefined)}</div><div className={`bw-earned ${profit!==undefined&&profit<0?'is-negative':''}`}><UiIcon name="earn"/><span>{number(profit)} {asset==='WSOL'?'wSOL':asset} unrealized</span></div></section>
   <div className="bw-section-heading bw-protocol-heading"><h2>Protocol</h2></div>
   <div className="bw-protocol-list" role="group" aria-label="Lending protocol">
    {PROTOCOLS.map(p=>{
     const market=state?.markets?.[`${p.id}:${asset}`],enabled=market?.available===true;
     const locked=!!position&&position!==p.id;
     return <button key={p.id} className={`bw-protocol-bar ${p.id===protocol?'selected':''} ${!enabled||locked?'unavailable':''}`} disabled={!enabled||locked||busy} aria-pressed={p.id===protocol} onClick={()=>onProtocol(p.id)} title={locked?'Withdraw this token before changing protocols':market?.reason||p.name}>
      <ProtocolMark id={p.id}/><span className="bw-protocol-name"><strong>{p.name}</strong><small>{asset==='WSOL'?'wSOL':asset}</small></span>
      {p.id===protocol?<span className="bw-protocol-check"><UiIcon name="check"/></span>:<span className="bw-protocol-state">{!enabled?(asset==='USDT'&&p.id==='wasabi'?'No vault':'Unavailable'):locked?'Position elsewhere':''}</span>}
     </button>;
    })}
   </div>
   {state?.earn?.pendingSwitch&&<p className="bw-earn-hint">Agent change awaiting confirmation.</p>}
   {current==='pro'&&<p className="bw-earn-hint">Deposits are delegated. Owner withdrawals remain available.</p>}
   {!supported&&<p className="bw-earn-hint">Current position: {position}. Connect its adapter to view or move funds.</p>}
   <div className="bw-earn-action-bar"><button className="bw-primary" disabled={!canDeposit} onClick={onDeposit}><UiIcon name="received"/>Deposit</button><button className="bw-secondary" disabled={!ready||!values?.assets||!supported||position!==protocol} onClick={onWithdraw}><UiIcon name="sent"/>Withdraw</button></div>
   <details className="bw-position-details"><summary>Position details</summary><dl className="bw-metrics"><div><dt>Principal</dt><dd>{number(values?.principal)} {asset}</dd></div><div><dt>Fees paid</dt><dd>{number(values?.feesPaid)} {asset}</dd></div><div><dt>Performance fee</dt><dd>{feeLabel(activeFee)} of profit</dd></div>{!!state?.bankUsdc&&<div><dt>Uninvested</dt><dd>{number(state.bankUsdc)} USDC</dd></div>}<div><dt>Current mode</dt><dd>{current==='pro'?'Pro':current==='simple'?'Simple':current==='external'?'External agent':'—'}</dd></div></dl><button className="bw-text-button" disabled={!ready||!supported||protocol!=='jupiter'} onClick={onRefresh}><UiIcon name="refresh"/>Refresh rate</button></details>
  </>:proContent}
  {tools}
 </div>;
}
