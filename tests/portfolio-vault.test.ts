import {test} from "node:test";
import assert from "node:assert/strict";
import {emptyLedger} from "../lib/strategies.ts";
import {portfolioSummary} from "../lib/portfolio.ts";
import {portfolioTrade,type ChainTrade} from "../lib/portfolio-vault.ts";
const no:ChainTrade={id:"a",market:"m",yes:false,face:"5000000",margin:"450000",debt:"450000",fee:"4500",
  opened:10,observed:20,now:25,close:500,resolved:false,result:0,yesBps:8250,settled:false,liquidationBps:null,conditionId:"c"};
test("one portfolio includes both sides, leverage, interest and exact micro-unit debt",()=>{
  const fed=portfolioTrade(no,25);
  const btc=portfolioTrade({...no,id:"b",yes:true,margin:"501667",debt:"1003333",fee:"10034",yesBps:3105},25);
  const summary=portfolioSummary(emptyLedger(),new Map(),[fed,btc]);
  assert.equal(summary.rows.length,2);
  assert.equal(fed.bid,0.175);
  assert.equal(fed.pnl,-2.95);
  assert.equal(btc.pnl,3.7466);
  assert.equal(btc.order?.leverage,3);
  assert.equal(btc.chain?.health?.trigger,2307);
  assert.ok(Math.abs(summary.total!-.7966)<1e-10);
  assert.equal(summary.realized,0);
});
test("no valid price gives no P&L, stale marks disable health, matching reference is indicative only",()=>{
  assert.equal(portfolioTrade({...no,observed:0},60).pnl,null);
  const quote={observed:59000,yesBid:.79,yes:.81,conditionId:"c"};
  const stale=portfolioTrade(no,60,{...quote,conditionId:"other"});
  assert.equal(stale.chain?.health,null);
  assert.equal(stale.chain?.source,"Stale oracle price");
  const value=portfolioTrade(no,60,quote);
  assert.equal(value.chain?.source,"Indicative");
  assert.equal(value.chain?.health,null);
  assert.equal(value.pnl,9.55);
});
test("settlement, refund and liquidation use actual payout rules with no duplicate open row",()=>{
  const close=(result:number,liquidationBps:number|null=null)=>portfolioTrade({...no,result,settled:true,liquidationBps},600);
  assert.equal(close(2).pnl,409.55);
  assert.equal(close(1).pnl,-45.45);
  assert.equal(close(0).pnl,-.45);
  assert.equal(close(0,9200).pnl,-45.45);
  const summary=portfolioSummary(emptyLedger(),new Map(),[close(2)]);
  assert.equal(summary.realized,409.55);
  assert.equal(summary.rows.length,0);
});

test("dated chain income keeps fractional cents, missing dates are never guessed",async()=>{
  const {pnlHistory}=await import("../lib/pnl-history.ts");
  const now=Date.now();
  const history=pnlHistory(emptyLedger(),7,now,[{pnl:3.7466,settledAt:now},{pnl:100}]);
  assert.equal(history.days.at(-1)?.pnl,3.7466);
  assert.equal(history.undated,1);
});

test("voluntary exit uses signed held-side price for NO and is distinct from liquidation",()=>{
  const trade=portfolioTrade({...no,settled:true,liquidationBps:11701},80);
  assert.ok(trade.closed);
  assert.equal(trade.outcome,"Closed");
  assert.equal(trade.order?.exit,.17);
  assert.equal(trade.pnl,-5.45);
});
test("paper exit credits proceeds after debt and fee exactly once",async()=>{
  const {openPaperMarket,closePaper,marketPnl}=await import("../lib/paper-margin.ts");
  const ledger=emptyLedger(),order=portfolioTrade(no,25).order!;
  const opened=openPaperMarket(ledger,{...order,fee:1},1000);
  const closed=closePaper(opened,order.id,1700,2000,1);
  assert.equal(closed.cash,ledger.cash-7);
  assert.equal(marketPnl(closed.marketPositions![0],"Closed"),-7);
  assert.throws(()=>closePaper(closed,order.id,1700,3000));
  assert.throws(()=>closePaper(opened,order.id,1700,500000));
});

test("a 1× position reports P&L and exit proceeds without lending health",()=>{
  const unleveraged={...no,margin:"900000",debt:"0",fee:"0"};
  const open=portfolioTrade(unleveraged,25);
  assert.equal(open.order?.leverage,1);
  assert.equal(open.chain?.health,null);
  assert.equal(open.bid,.175);
  assert.equal(open.pnl,-2.5);
  assert.equal(portfolioTrade({...unleveraged,settled:true,liquidationBps:11701},25).pnl,-5);
});

const studio = {
  title: "Visitors score twice", yes: 68, copied: true, feeMicros: "0", shareMicros: "0",
};
const copy: ChainTrade = {
  ...no, studio, face: "100000000", margin: "38000000", fee: "0", debt: "0", observed: 0, yesBps: 0,
};

test("Copy Trade uses the matching side even without a Polymarket label or oracle", () => {
  const row = portfolioTrade(copy, 25);
  assert.equal(row.title, studio.title);
  assert.equal(row.bid, 0.32);
  assert.equal(row.pnl, -600);
  assert.equal(row.chain?.source, "Copy Trade · Copied");
  const update = portfolioTrade({...copy, studio: {...studio,yes: 55}}, 30);
  assert.equal(update.id, row.id);
  assert.equal(update.pnl, 700);
});

test("shared post fee is counted once and quoted YES order stays a single direct position", () => {
  const direct = portfolioTrade({...copy, yes: true, face: "80000000", margin: "36000000",
    studio: {...studio,yes:53,copied:false,feeMicros:"360000"}}, 25);
  assert.equal(direct.capital, 3636);
  assert.equal(direct.pnl, 604);
  assert.equal(direct.chain?.source, "Copy Trade · Direct");
  const summary = portfolioSummary(emptyLedger(),new Map(),[direct,portfolioTrade(no,25)]);
  assert.equal(summary.rows.length, 2);
});

test("confirmed NO exit uses actual exit price and lead share, independent of later quotes", () => {
  const closed = portfolioTrade({...copy, settled:true,liquidationBps:14501,
    studio: {...studio,yes:90,shareMicros:"700000"}}, 50);
  assert.equal(closed.closed, true);
  assert.equal(closed.bid, 0.45);
  assert.equal(closed.pnl, 630);
  const summary = portfolioSummary(emptyLedger(),new Map(),[closed]);
  assert.equal(summary.rows.length, 0);
  assert.equal(summary.closed.length, 1);
});
