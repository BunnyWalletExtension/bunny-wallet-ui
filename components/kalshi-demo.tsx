"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { demoRequest, importDemoKey, type DemoKey } from "../lib/kalshi-client";
import { usd } from "../lib/strategies";

type Session = { auth?: DemoKey; balance?: number; connect: (auth?: DemoKey) => void; refresh: () => void; error: string };
const Context = createContext<Session | null>(null);
export function useDemo() {
  const session = useContext(Context);
  if (!session) throw Error("Missing Kalshi Demo context");
  return session;
}

export function DemoProvider({children}: {children:ReactNode}) {
  const [auth, setAuth] = useState<DemoKey>();
  const [balance, setBalance] = useState<number>();
  const [error, setError] = useState("");
  const [revision, refresh] = useState(0);
  useEffect(() => {
    if (!auth) return;
    let active = true;
    demoRequest<{balance:number}>(auth,"balance").then(data=>{
      if (!Number.isSafeInteger(data.balance)) throw Error("Demo balance unavailable.");
      if (active) { setBalance(data.balance); setError(""); }
    }).catch(e=>{ if (active) {setBalance(undefined); setError(e.message);} });
    return ()=>{active=false};
  },[auth,revision]);
  function connect(next?: DemoKey) {
    setBalance(undefined);
    setError("");
    setAuth(next);
  }
  return <Context.Provider value={{auth,balance,connect,error,refresh:()=>refresh(v=>v+1)}}>{children}</Context.Provider>;
}

export function DemoAccount() {
  const { auth, balance, connect, error, refresh } = useDemo();
  const [problem,setProblem] = useState("");
  const [busy,setBusy] = useState(false);
  if (auth) return <div className="demo-account">
    <strong>Kalshi Demo · {balance == null ? "—" : usd(balance)}</strong>
    {error && <p role="alert">{error}</p>}
    <div className="ticket-options">
      <button type="button" onClick={refresh}>Refresh</button>
      <button type="button" onClick={()=>connect()}>Disconnect</button>
    </div>
  </div>;
  return <form className="demo-account" onSubmit={async e=>{
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setProblem("");
    try {
      const file = data.get("pem") as File;
      if (!file.size || file.size > 16000) throw Error();
      const key = await importDemoKey(String(data.get("id")),await file.text());
      form.reset();
      connect(key);
    } catch {setProblem("Choose a valid Kalshi Demo RSA private key file.");}
    finally {setBusy(false);}
  }}>
    <strong>Connect Kalshi Demo</strong>
    <p>Use only <a href="https://demo.kalshi.co/" target="_blank" rel="noreferrer">Demo</a> credentials. Your key file stays in this tab and is cleared on reload.</p>
    <label>Demo API key ID<input name="id" required autoComplete="off" /></label>
    <label>Demo RSA key file<input name="pem" type="file" required /></label>
    <button className="button dark" disabled={busy}>Connect Demo</button>
    {problem && <p role="alert">{problem}</p>}
  </form>;
}

type Position = {ticker:string; position_fp:string; market_exposure_dollars:string; realized_pnl_dollars:string; fees_paid_dollars:string};
export function DemoPortfolio() {
  const {auth,balance} = useDemo();
  const [positions,setPositions] = useState<Position[]>();
  const [error,setError] = useState("");
  const [revision, reload] = useState(0);
  useEffect(()=>{
    setPositions(undefined);
    setError("");
    if (!auth || balance === undefined) return;
    let active = true;
    async function load(key:DemoKey) {
      const rows:Position[] = [];
      let cursor = "";
      do {
        const data = await demoRequest<{market_positions:Position[];cursor?:string}>(key,"positions",{cursor});
        if (!active) return;
        rows.push(...data.market_positions.filter(p=>Number(p.position_fp)!==0));
        cursor=data.cursor ?? "";
      } while(cursor);
      setPositions(rows);
    }
    void load(auth).catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[auth,balance,revision]);
  return <section className="demo-portfolio">
    <DemoAccount />
    {auth && balance !== undefined && <div className="demo-account">
      <div className="ticket-row"><h2>Unsettled positions</h2>
        <button className="button outline" type="button" onClick={()=>reload(x=>x+1)}>Refresh positions</button></div>
      {error ? <p role="alert">{error}</p> : !positions ? <p>Loading…</p> : !positions.length ? <p>No unsettled positions.</p> :
        positions.map(p=><div className="demo-position" key={p.ticker}>
          <strong>{p.ticker}</strong>
          <span>{Number(p.position_fp)>0?"YES":"NO"} × {Math.abs(Number(p.position_fp))}</span>
          <span>Exposure {usd(Number(p.market_exposure_dollars)*100)}</span>
          <span>Realized P&amp;L {usd(Number(p.realized_pnl_dollars)*100)}</span>
          <span>Fees {usd(Number(p.fees_paid_dollars)*100)}</span>
        </div>)}
      <a href="https://demo.kalshi.co/" target="_blank" rel="noreferrer">View orders on Kalshi Demo ↗</a>
    </div>}
  </section>;
}
