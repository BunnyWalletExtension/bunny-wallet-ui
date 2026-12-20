import { levels } from "./poly-fill.ts";
import type { Topic } from "./news.ts";
import type { TopicQuotes, TopicQuote } from "./topic-quotes.ts";

const gamma = "https://gamma-api.polymarket.com";
const tags: Partial<Record<Topic,string[]>> = {
  Technology:["tech"], Culture:["pop-culture"], Entertainment:["movies","music"],
  Esports:["esports","league-of-legends","cs2"],
};
const cache = new Map<Topic, { until:number; data:Promise<TopicQuotes> }>();

async function get(url:string) {
  const response = await fetch(url,{ cache:"no-store",signal:AbortSignal.timeout(8000) });
  if (!response.ok) throw Error("Polymarket unavailable");
  return response.json();
}

function pair(value:unknown):string[] {
  try {
    const items = typeof value==="string" ? JSON.parse(value) : value;
    if (Array.isArray(items) && items.length===2 && items.every(x=>typeof x==="string")) return items;
  } catch { /* Ignore malformed upstream records. */ }
  return [];
}

export function binary(m:Record<string,unknown>,now:number) {
  const [yes,no] = pair(m.clobTokenIds);
  if (m.active!==true || m.closed!==false || m.acceptingOrders!==true ||
      pair(m.outcomes).join("/")!=="Yes/No" || typeof m.endDate!=="string" || !(Date.parse(m.endDate)>now) ||
      typeof m.id!=="string" || !/^\d+$/.test(m.id) || typeof m.question!=="string" ||
      typeof m.conditionId!=="string" || !/^0x[\da-f]{64}$/i.test(m.conditionId) ||
      !/^\d{1,78}$/.test(yes) || !/^\d{1,78}$/.test(no) || yes===no) return;
  return { conditionId:m.conditionId, tokens:[yes,no], closeAt:m.endDate, title:m.question, ticker:"PM-"+m.id };
}

function valid(price:unknown):price is number {
  return typeof price==="number" && price>0 && price<1;
}

async function loadTopic(topic:Topic):Promise<TopicQuotes> {
  const groups=await Promise.allSettled((tags[topic]??[topic.toLowerCase()]).map(tag=>
    get(gamma+"/events?active=true&closed=false&order=volume24hr&ascending=false&limit=12&tag_slug="+tag)));
  const events=groups.flatMap(group=>group.status==="fulfilled" && Array.isArray(group.value)?group.value:[]);
  const checked=Date.now();
  const rows = new Map<string,TopicQuote>();
  for (const event of events) {
    for (const m of event.markets ?? []) {
      const info=binary(m,checked);
      if (!info || !valid(m.bestAsk) || !valid(m.bestBid) || m.bestBid>m.bestAsk) continue;
      rows.set(info.ticker,{ticker:info.ticker,title:info.title, closeAt:info.closeAt,
        eventTicker:"PM-E-"+event.id,eventTitle:event.title,series:"PM",
        yes:m.bestAsk,no:Number((1-m.bestBid).toFixed(6)),volume:Number(m.volume24hr)||0});
    }
  }
  return {checked,markets:[...rows.values()],partial:groups.some(g=>g.status==="rejected")};
}

export function polyTopic(topic:Topic) {
  const entry=cache.get(topic);
  if (entry && entry.until>Date.now()) return entry.data;
  const data=loadTopic(topic).catch(()=>({checked:Date.now(),markets:[],partial:true}));
  cache.set(topic,{until:Date.now()+30000,data});
  return data;
}

export function top(book:{asks:{price:string}[]; bids:{price:string}[]}) {
  const ask=Math.min(...book.asks.map(x=>Number(x.price)).filter(valid));
  const bid=Math.max(...book.bids.map(x=>Number(x.price)).filter(valid));
  if (bid>ask) throw Error("Invalid order book");
  return { ask:valid(ask)?ask:null,bid:valid(bid)?bid:null };
}

async function history(tokens:string[],start:number,end:number) {
  const bars=new Map<number,{time:number;yes:number|null;no:number|null}>();
  const span=15*86400;
  const windows=Array.from({length:Math.ceil((end-start)/span)},(_,i)=>start+i*span);
  const seconds=end-start<=86400?300:end-start>30*86400?86400:3600;
  // Limit parallel requests for markets older than the provider's 15-day page.
  const jobs=tokens.flatMap((token,i)=>windows.map(from=>({token,i,from})));
  async function readPage({token,i,from}:typeof jobs[number]) {
    const {data}=await get("https://data-api.polymarket.com/v2/prices-history?tokenId="+token+
      "&start="+from+"&end="+Math.min(end,from+span)+"&bucketSeconds="+seconds+"&limit=1000");
    for (const {timestamp:time,price} of data) {
      if (!Number.isInteger(time) || time<start || time>end || !valid(price)) continue;
      const bar=bars.get(time)??{time,yes:null,no:null};
      bar[i?"no":"yes"]=price;
      bars.set(time,bar);
    }
  }
  for(let i=0;i<jobs.length;i+=8) await Promise.all(jobs.slice(i,i+8).map(readPage));
  return [...bars.values()].sort((a,b)=>a.time-b.time);
}

export async function polyDetail(id:string,range:string|null) {
  if (!/^\d{1,18}$/.test(id)) return Response.json({error:"Invalid market."},{status:400});
  const m=await get(gamma+"/markets/"+id);
  if (m.id!==id) throw Error("Wrong market");
  if (m.closed===true && m.umaResolutionStatus==="resolved" && pair(m.outcomes).join("/")==="Yes/No") {
    const prices=pair(m.outcomePrices).join("/");
    const result=prices==="1/0"?"YES":prices==="0/1"?"NO":null;
    if (result) return Response.json({result,conditionId:m.conditionId,yes:null,no:null,yesBid:null,noBid:null,closeAt:m.endDate});
  }
  const info=binary(m,Date.now());
  if (!info) return Response.json({conditionId:m.conditionId,error:"Market unavailable or closed."},{status:409});
  const end=Math.floor(Date.now()/1000);
  const opened=Math.floor(Date.parse(m.startDate || m.createdAt)/1000);
  const start=range==="all"?opened:end-Number(range)*86400;
  if(range==="all" && (!Number.isFinite(start) || start<1577836800 || start>=end))
    return Response.json({error:"Market opening unavailable."},{status:503});
  const [[yes,no],bars]=await Promise.all([
    Promise.all(info.tokens.map(async token=>{
      const book=await get("https://clob.polymarket.com/book?token_id="+token);
      if (book.asset_id!==token || book.market!==info.conditionId) throw Error("Wrong token");
      const bids=levels(book.bids,false), asks=levels(book.asks,true);
      const observed=Number(book.timestamp);
      if (!Number.isFinite(observed)) throw Error("Invalid timestamp");
      return {...top(book),depth:{bids,asks},observed};
    })),
    range?history(info.tokens,start,end).catch(()=>null):null
  ]);
  const observed=Math.min(yes.observed,no.observed);
  const rate=m.feesEnabled===false?0:m.feeSchedule?.rate;
  const feeRate=typeof rate==="number" && rate>=0 && rate<=1 && (m.feeSchedule?.exponent??1)===1 ? rate:null;
  return Response.json({...info,feeRate,books:{YES:yes.depth,NO:no.depth},observed,yes:yes.ask,no:no.ask,yesBid:yes.bid,noBid:no.bid,start,end,bars},
    {headers:{"Cache-Control":"no-store"}});
}
