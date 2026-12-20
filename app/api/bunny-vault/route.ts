import { socialDb } from "../../../lib/social-db";
import { studioQuotes } from "../../../lib/portfolio-studio";
import { oracleStatus,positionLabels } from "../../../lib/oracle-status";
import { prepareExit, preparePoly, QuoteError } from "../../../lib/poly-vault";
import { activeHolds,releaseHold } from "../../../lib/demo-holds";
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
    const portfolio=params.get("view")==="portfolio";
    if (portfolio || params.get("view")==="health") {
      if (!owner) return error("Wallet required.", 400);
      const positions = await bunnyHealth(owner,mint,portfolio);
      if (params.get("asset") !== "tUSD") return Response.json(positions,{headers});
      const studio = portfolio && socialDb
        ? await studioQuotes(socialDb, owner.toBase58(), positions).catch(() => {
            console.warn("Copy Trade quotes unavailable");
            return null;
          })
        : null;
      const labels=await positionLabels(positions.filter(p=>!studio?.has(p.id)));
      return Response.json(positions.map(p=>{
        const quote = studio?.get(p.id);
        if (quote) return {...p,title:quote.title,studio:quote};
        const info=labels.get(p.market);
        return {...p,title:info?.title,ticker:info?.ticker};
      }),{headers});
    }
    const pool=await bunnyPool(owner ?? undefined,undefined,mint,params.get("view")==="balances" && params.get("asset")==="tUSD");
    if(params.get("asset")==="tUSD" && "pool" in pool)
      return Response.json({...pool,session:await oracleStatus(pool.pool)},{headers});
    return Response.json(pool,{headers});
  } catch {
    return error("BunnyWallet pool unavailable. Refresh to try again.", 502);
  }
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  if(process.env.VERCEL && ["release","claim"].includes(data?.action)) return error("Local Devnet testing only.",503);
  const owner = mainnetWallet(data?.wallet);
  const mint = vaultMint(data?.asset ?? "USDC");
  if (!mint) return error("Unknown token.",400);
  if(data?.action==="poly-open" || data?.action==="poly-exit"){
    if(data.asset!=="tUSD" || !owner || request.headers.get("sec-fetch-site")!=="same-origin")
      return error("Use the Devnet trading page.",403);
    try { return Response.json(data.action==="poly-exit"?await prepareExit(owner,data):await preparePoly(owner,data),{headers}); }
    catch(e){return error(e instanceof QuoteError?e.message:"Check Vault tUSD, Devnet SOL and market liquidity.",422)}
  }
  if (data?.action === "claim" && owner && data.asset === "tUSD") {
    try { return Response.json(await testTokens(owner,mint),{headers}); }
    catch { return error("Faucet unavailable. Check your Devnet SOL balance.",422); }
  }
  if(owner && data.asset==="USDC" && data.action==="release"){
    if(request.headers.get("sec-fetch-site")!=="same-origin")return error("Use BunnyWallet.",403);
    try {
      return Response.json(await releaseHold(owner,data.id),{headers});
    } catch {
      return error("Return unavailable. Filled or uncertain orders require a finalized market.",422);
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
