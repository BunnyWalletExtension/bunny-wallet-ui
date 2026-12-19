import test from "node:test";
import assert from "node:assert/strict";
import { DAY, lendingHistory } from "../lib/lending-history.ts";

const now = Date.UTC(2026,11,17,18);
const point = (days:number)=>({timestamp:new Date(now-days*DAY).toISOString(),apyActual:"0.043",tvl:"123.45"});

test("Kamino history uses latest sample per UTC day, sorted, up to 90 days",()=>{
  const days=lendingHistory([point(.2),...Array.from({length:95},(_,i)=>point(i)),point(.1)],now);
  assert.equal(days.length,90);
  assert.equal(days[0].time,now-89*DAY);
  assert.deepEqual(days.at(-1),{time:now,apy:.043,tvl:123.45});
});
test("invalid, old, future, and missing samples never become zero yields",()=>{
  assert.throws(()=>lendingHistory(null,now));
  assert.throws(()=>lendingHistory([point(1),null,point(97),point(-1),{...point(2),apyActual:" "},
    {...point(3),tvl:"-1"},{...point(4),apyActual:"Infinity"}],now),/Insufficient/);
});
