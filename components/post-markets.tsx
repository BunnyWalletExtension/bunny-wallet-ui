"use client";

import { useEffect, useState } from "react";
import type { RelatedMarket, RelatedMarketResults } from "../lib/related-markets";
import { OrderTicket } from "./order-ticket";
import { TopicBoard } from "./topic-markets";
import type { TopicSelection } from "../lib/topic-quotes";
import { Modal } from "./dialogs";

type Side = "YES" | "NO";

type CommunitySelection = {market:RelatedMarket;side:Side;markets:RelatedMarket[]};
type MatchSource = {community:CommunitySelection;event?:never;news?:never;article?:never} | { news: string; event?: never; article?: never } | { news?: never; event: string; article?: string };

export function PostMarkets({ event, article, news, selection, text, close, community }: MatchSource & { community?:CommunitySelection; selection?: TopicSelection; text: string; close: () => void }) {
  const [result, setResult] = useState<RelatedMarketResults>();
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<{ market: RelatedMarket; side: Side } | undefined>(community);
  useEffect(() => {
    if (community || selection?.venue==="polymarket") return;
    const request = new AbortController();
    fetch("/api/related-markets", {
      method: "POST", signal: request.signal, headers: { "content-type": "application/json" },
      body: JSON.stringify(news ? { news } : article ? { event, article } : { event, text }),
    }).then(async (response) => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Could not load related markets.");
      if (!request.signal.aborted) setResult(data);
    }).catch((problem) => {
      if (!request.signal.aborted) setError(problem instanceof Error ? problem.message : "Could not load related markets.");
    });
    return () => request.abort();
  }, [event, article, news, text, selection?.venue, community]);

  if (selected) return <Modal key="order" title={selected.market.ticker.startsWith("PM-")?"Polymarket":"Market details"} close={close}>
    <OrderTicket close={close} {...selected} back={() => setSelected(undefined)} />
  </Modal>;

  return <Modal key="list" title="Related markets" close={close}>
    {community && <div className="allocation-list">
      {community.markets.map(market=><article key={market.ticker} className="related-market">
        <h3>{market.title}</h3>
        <p className="muted">{market.ticker} · Closes {new Date(market.closeAt).toLocaleString()}</p>
        <div className="related-market-actions">
          {(["YES","NO"] as const).map(side=><button type="button" key={side} className="button outline" onClick={()=>setSelected({market,side})}>{side}</button>)}
        </div>
      </article>)}
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    {result && (result.markets.length > 0 || ("mode" in result && result.mode === "event")) && <>
      {result.method === "preview" || result.method === "similarity" ? <>
        {result.mode !== "abstain" && <p className="muted">{result.method === "similarity"
          ? "Related markets" : "Local matching preview"}</p>}
        {result.mode === "event" && <section aria-label="Related events">
          <h3>Related events</h3>
          <p className="muted">The story doesn’t identify a specific contract. No order is available.</p>
          <div className="allocation-list">
            {result.events.map((id, index) => <article key={id} className="related-market">
              <h3>{result.titles?.[index] || id}</h3>
              <p className="muted">Kalshi event{result.titles?.[index] ? ` · ${id}` : ""}</p>
            </article>)}
          </div>
        </section>}
      </> : <>
        <p className="muted">{result.method === "llm" ? "AI-ranked Kalshi matches" : "Kalshi matches by shared terms"}</p>
      </>}
      {result.markets.length > 0 && <div className="allocation-list">
        {result.markets.map((market) => <article key={market.ticker} className="related-market">
          <h3>{market.title}</h3>
          <p className="muted">{market.ticker} · Closes {new Date(market.closeAt).toLocaleString()}</p>
          <p className="muted">{market.reason}</p>
          <div className="related-market-actions">
            {(["YES", "NO"] as const).map((side) => {
              const ask = side === "YES" ? market.yes : market.no;
              return <button type="button" className="button outline" key={side} disabled={ask === null}
                aria-haspopup="dialog"
                onClick={() => setSelected({ market, side })}>{side} · {ask === null ? "No ask" : `${Number((ask * 100).toFixed(2))}¢`}</button>;
            })}
          </div>
        </article>)}
      </div>}
    </>}
    {selection && <TopicBoard selection={selection} open={(row, side) => setSelected({ market: { ...row, reason: "Same topic" }, side })} />}
  </Modal>;
}
