import type { Depth } from "./poly-fill.ts";
import type { Execution } from "./pm-trader-server.ts";

export async function executePaper(book:Depth,quantity:number,rate:number) {
  const response=await fetch(process.env.NEXT_PUBLIC_HOSTED_PREVIEW==="1"?"/api/pm_fill":"/api/pm-engine",{
    method:"POST", headers:{"Content-Type":"application/json"}, signal:AbortSignal.timeout(7500),
    body:JSON.stringify({bids:book.bids,asks:book.asks,quantity,rate})
  });
  if(!response.ok)throw Error("Paper simulator unavailable. No order placed.");
  const result:Execution=await response.json();
  if(!result.filled||result.shares!==quantity||!Number.isSafeInteger(result.feeCents)||result.feeCents<0 ||
    !Number.isSafeInteger(result.costCents)||result.costCents<=0||!(result.price>0&&result.price<1))
    throw Error("Could not fill the full order. No order placed.");
  return result;
}
