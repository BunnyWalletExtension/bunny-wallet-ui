import { activeHolds,prepareHold,releaseHold } from "../../../lib/demo-holds";
import { devnetOracle, vaultMint, testTokens, bunnyHealth, bunnyPool } from "../../../lib/bunny-pool-server";
import { mainnetWallet } from "../../../lib/lending-server";
import { usdcUnits } from "../../../lib/lending";

const headers = { "Cache-Control": "no-store" };
const error = (error: string, status: number) => Response.json({error}, {headers, status});

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if(process.env.VERCEL && params.get("view")==="holds") return error("Reservations require local storage.",503);
  const raw = params.get("wallet");
  const mint = vaultMint(params.get("asset") ?? "USDC");
  if (!mint) return error("Unknown token.",400);
  const owner = mainnetWallet(raw);
  if (raw !== null && !owner) return error("Invalid wallet.", 400);
  if (!devnetOracle) return error("Devnet pool not configured. Deposits and withdrawals are disabled.", 503);
  try {
    if(params.get("view")==="holds" && owner) return Response.json(await activeHolds(owner),{headers});
    if (new URL(request.url).searchParams.get("view") === "health") {
      if (!owner) return error("Wallet required.", 400);
      return Response.json(await bunnyHealth(owner,mint), {headers});
    }
    return Response.json(await bunnyPool(owner ?? undefined,undefined,mint), {headers});
  } catch {
    return error("BunnyWallet pool unavailable. Refresh to try again.", 502);
  }
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  if(process.env.VERCEL && ["reserve","release","claim"].includes(data?.action)) return error("Local Devnet testing only.",503);
  const owner = mainnetWallet(data?.wallet);
  const mint = vaultMint(data?.asset ?? "USDC");
  if (!mint) return error("Unknown token.",400);
  if (data?.action === "claim" && owner && data.asset === "tUSD") {
    try { return Response.json(await testTokens(owner,mint),{headers}); }
    catch { return error("Faucet unavailable. Check your Devnet SOL balance.",422); }
  }
  if(owner && data.asset==="USDC" && (data.action==="reserve" || data.action==="release")){
    if(request.headers.get("sec-fetch-site")!=="same-origin")return error("Use BunnyWallet.",403);
    try {
      return Response.json(data.action==="reserve" ? await prepareHold(owner,data.pool,data.key,data.order) :
        await releaseHold(owner,data.id),{headers});
    } catch {
      return error(data.action==="reserve"?"Check available Vault USDC and Devnet SOL. Order not sent.":"Return unavailable. Filled or uncertain orders require a finalized market.",422);
    }
  }
  const amount = typeof data?.amount === "string" ? usdcUnits(data.amount) : null;
  if (!owner || !amount || !["deposit","withdraw"].includes(data.action)) return error("Invalid vault request.", 400);
  try {
    return Response.json(await bunnyPool(owner, {action:data.action, amount, pool:data.pool},mint), {headers});
  } catch {
    return error("Could not simulate. Refresh the pool and check Devnet token and SOL balances.", 422);
  }
}
