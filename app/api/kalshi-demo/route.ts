import {consumeHold, recordResult} from "../../../lib/demo-holds.ts";
import {fillState} from "../../../lib/demo-deposit.ts";
import { demoOrder, demoPaths, demoRoot } from "../../../lib/kalshi-demo.ts";

const headers = { "Cache-Control": "private, no-store" };
const fail = (error: string, status: number) => Response.json({ error }, { status, headers });

// Pass through a single browser-signed request. No server account or arbitrary target URL.
export async function POST(request: Request) {
  if (request.headers.get("sec-fetch-site") !== "same-origin" ||
      !request.headers.get("content-type")?.startsWith("application/json")) return fail("Use BunnyWallet.", 403);
  const data = await request.json().catch(() => null);
  const action = data?.action;
  if (action !== "order" && action !== "positions" && action !== "balance") return fail("Unknown request.", 400);
  if(process.env.VERCEL && action==="order")return fail("Hosted trading requires persistent reservation storage.",503);
  const auth = new Headers();
  for (const header of ["KALSHI-ACCESS-KEY", "KALSHI-ACCESS-TIMESTAMP", "KALSHI-ACCESS-SIGNATURE"]) {
    const value = request.headers.get(header);
    if (!value || value.length > 1024) return fail("Missing demo authorization.", 401);
    auth.set(header, value);
  }
  const url = new URL(demoRoot + demoPaths[action as keyof typeof demoPaths]);
  let body: string | undefined;
  if (action === "order") {
    try { body = JSON.stringify(demoOrder(data.order)); } catch { return fail("Invalid demo order.", 400); }
    try {
      if(!await consumeHold(auth.get("KALSHI-ACCESS-KEY")!,data.order,data.signature))
        return fail("Confirmed Vault reservation required. No order sent.",409);
    } catch {return fail("Could not verify Vault reservation. No order sent.",503);}
    auth.set("Content-Type","application/json");
  } else if (action === "positions" && typeof data.cursor === "string" && data.cursor) {
    url.searchParams.set("cursor",data.cursor);
  }
  try {
    const response = await fetch(url, { method: body ? "POST" : "GET", headers: auth, body,
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(12000) });
    const result = await response.json();
    if (!response.ok) {
      if(action==="order" && [400,401,403,404,422,429].includes(response.status)) recordResult(data.order.id,"refund");
      if (response.status === 401) return fail("Check the Demo API key, signing file and device clock.",401);
      return fail(response.status >= 500 ? "Kalshi Demo unavailable. Check your account before retrying." :
        result?.error?.message ?? "Kalshi Demo rejected this request.", response.status);
    }
    if(action==="order")recordResult(data.order.id,fillState(result,data.order.quantity));
    return Response.json(result, { headers });
  } catch {
    return fail("No response from Kalshi Demo. Check your account before retrying.",502);
  }
}
