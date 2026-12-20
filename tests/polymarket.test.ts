import test from "node:test";
import assert from "node:assert/strict";
import { binary, top, polyDetail } from "../lib/polymarket.ts";
import { demoOrder } from "../lib/kalshi-demo.ts";

const market={id:"123",question:"Example?",conditionId:"0x"+"a".repeat(64),outcomes:'["Yes","No"]',
  clobTokenIds:JSON.stringify(["8".repeat(75),"123"]),endDate:"2027-01-01T00:00:00Z",active:true,closed:false,acceptingOrders:true};
test("binary market preserves large token IDs, rejects closed or ambiguous markets",()=>{
  assert.equal(binary(market,0)?.tokens[0],"8".repeat(75));
  assert.equal(binary(market,0)?.ticker,"PM-123");
  for(const patch of [{closed:true},{acceptingOrders:false},{outcomes:["No","Yes"]},{clobTokenIds:"oops"},
    {conditionId:"0x0"},{endDate:"invalid"},{clobTokenIds:["1","1"]}]) assert.equal(binary({...market,...patch},0),undefined);
  assert.equal(binary(market,Date.parse(market.endDate)),undefined);
});
test("CLOB best prices are order independent and missing liquidity stays null",()=>{
  const asks=[{price:"0.59"},{price:"0.54"}], bids=[{price:"0.53"},{price:"0.49"}];
  assert.deepEqual(top({asks,bids}),{ask:.54,bid:.53});
  assert.deepEqual(top({asks:[],bids:[]}),{ask:null,bid:null});
  assert.throws(()=>top({asks:bids,bids:asks}));
});
test("Polymarket tickers cannot become Kalshi orders", async()=>{
  assert.throws(()=>demoOrder({id:crypto.randomUUID(),ticker:"PM-123",quantity:1,side:"YES",price:.5}));
  assert.equal((await polyDetail("123/../../",null)).status,400);
});
test("only final unambiguous results settle paper trades",async t=>{
  const data={...market,closed:true,umaResolutionStatus:"resolved",outcomePrices:'["0","1"]'};
  t.mock.method(globalThis,"fetch",async()=>Response.json(data));
  assert.equal((await (await polyDetail("123",null)).json()).result,"NO");
  data.umaResolutionStatus="disputed";
  assert.equal((await polyDetail("123",null)).status,409);
  data.umaResolutionStatus="resolved";data.outcomePrices='["0.5","0.5"]';
  assert.equal((await polyDetail("123",null)).status,409);
});

import { levels,sweep,midpoint,risk,depthSizing,type Books } from "../lib/poly-fill.ts";
import { markPoly } from "../lib/poly-risk.ts";
import { openPaperMarket } from "../lib/paper-margin.ts";
import { emptyLedger } from "../lib/strategies.ts";
import { portfolioSummary } from "../lib/portfolio.ts";

test("walk fractional asks, size by full debit, no invented liquidity",()=>{
  const asks=levels([{price:".6",size:"5"},{price:".4",size:"1.5"},{price:"0",size:"3"}],true);
  assert.deepEqual(sweep(asks,3),{micros:1500000,avg:.5,cost:150,worst:.6});
  assert.equal(sweep(asks,7),null);
  assert.equal(sweep(asks,0),null);
  assert.equal(depthSizing(asks,2).contractsFor(75),2);
  assert.equal(depthSizing(asks,2).contractsFor(76),3);
  assert.equal(depthSizing(asks,2,true).contractsFor(757500),3);
  assert.equal(depthSizing(asks,3).contractsFor(999999),6);
});
const now=Date.parse("2026-12-01T00:00:00Z");
const order={id:"1",ticker:"PM-123",conditionId:market.conditionId,title:"Example",side:"NO" as const,
  quantity:10,costCents:600,fee:3,leverage:2,openedAt:now-60000,closeAt:market.endDate};
const opened=openPaperMarket(emptyLedger(),order,now);
const books:Books={YES:{asks:[],bids:[[650000,10000000]]},NO:{asks:[],bids:[[345000,10000000]]}};
const snapshot={books,conditionId:order.conditionId,observed:now};
test("HF 1 liquidates at the NO bid, pays remaining equity only once",()=>{
  assert.equal(opened.cash,99697);
  assert.equal(risk(10,300,.345)?.hf,1);
  assert.equal(risk(10,300,.3451)?.liquidatable,false);
  const closed=markPoly(opened,order.ticker,snapshot,now);
  assert.equal(closed.cash,99742);
  assert.equal(closed.marketPositions?.[0].result,"Liquidated");
  assert.equal(portfolioSummary(closed,new Map()).realized,-258);
  assert.equal(markPoly(closed,order.ticker,snapshot,now),closed);
  assert.equal(markPoly(closed,order.ticker,{...snapshot,result:"NO"},now),closed);
});
test("stale, future, pre-open, mismatched or unavailable quotes cannot liquidate",()=>{
  for(const patch of [{observed:now-31000},{observed:now+1000},{observed:now-60000},{conditionId:"other"},
    {books:{...books,NO:{bids:[],asks:[]}}}])
    assert.equal(markPoly(opened,order.ticker,{...snapshot,...patch},now),opened);
  assert.equal(markPoly(opened,order.ticker,snapshot,Date.parse(market.endDate)),opened);
});
test("official resolution repays debt with upfront interest accounted exactly once",()=>{
  const win=markPoly(opened,order.ticker,{...snapshot,result:"NO"},now);
  assert.equal(win.cash,100397);
  assert.equal(portfolioSummary(win,new Map()).realized,397);
  assert.equal(markPoly(win,order.ticker,{...snapshot,result:"YES"},now),win);
  assert.equal(markPoly(opened,order.ticker,{...snapshot,result:"YES"},now).cash,99697);
  assert.equal(markPoly(opened,order.ticker,{result:"YES",conditionId:"other"},now),opened);
});
test("30 day history splits both tokens at 15 days and merges overlapping bars",async t=>{
  const stamp=Date.now();
  let requests=0;
  t.mock.method(globalThis,"fetch",async(url:string)=>{
    const u=new URL(url), q=u.searchParams;
    if(u.pathname==="/markets/123")return Response.json({...market,endDate:new Date(stamp+86400000).toISOString()});
    if(u.pathname==="/book")return Response.json({asset_id:q.get("token_id"),market:market.conditionId,timestamp:stamp,
      asks:[{price:"0.54",size:"12"}],bids:[{price:"0.46",size:"10"}]});
    requests++;
    const start=Number(q.get("start")),end=Number(q.get("end"));
    assert.equal(end-start,15*86400);
    return Response.json({data:[{timestamp:start,price:.4},{timestamp:end,price:.6}]});
  });
  const detail=await (await polyDetail("123","30")).json();
  assert.equal(requests,4);
  assert.equal(detail.bars.length,3);
  assert.equal(detail.bars[0].no,.4);
  assert.equal(detail.bars[2].yes,.6);
});

test("Devnet midpoint marks agree for YES and NO and reject crossed books",()=>{
  assert.equal(midpoint(.11,.16,"NO"),.865);
  assert.equal(midpoint(.11,.16,"YES"),.135);
  assert.equal(midpoint(.16,.11,"YES"),null);
  assert.equal(midpoint(null,.11,"YES"),null);
  assert.equal(risk(10,4430000,.865,true)?.trigger,5094);
});

test("All starts at the market opening and fetches both tokens beyond 30 days",async t=>{
  const stamp=Date.now(), opened=Math.floor(stamp/1000)-43*86400;
  const starts:number[]=[];
  t.mock.method(globalThis,"fetch",async(url:string)=>{
    const u=new URL(url), q=u.searchParams;
    if(u.pathname==="/markets/123")return Response.json({...market,startDate:new Date(opened*1000).toISOString(),endDate:new Date(stamp+86400000).toISOString()});
    if(u.pathname==="/book")return Response.json({asset_id:q.get("token_id"),market:market.conditionId,timestamp:stamp,
      asks:[{price:"0.54",size:"12"}],bids:[{price:"0.46",size:"10"}]});
    const start=Number(q.get("start"));
    starts.push(start);
    assert(Number(q.get("end"))-start<=15*86400);
    return Response.json({data:[{timestamp:start,price:.4}]});
  });
  const detail=await (await polyDetail("123","all")).json();
  assert.equal(detail.start,opened);
  assert.equal(starts.length,6);
  assert.deepEqual(detail.bars[0],{time:opened,yes:.4,no:.4});
});
