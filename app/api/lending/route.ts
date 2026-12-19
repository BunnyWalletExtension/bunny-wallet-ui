import bs58 from "bs58";
import { depositLender, planIdleLending, reserveUnits, usdcUnits } from "../../../lib/lending";
import { kaminoHistory, idleLendingSnapshot, LendingUnavailable, liveLending, mainnetWallet, prepareLending, solana } from "../../../lib/lending-server";

export const runtime = "nodejs";

const headers = { "Cache-Control": "no-store" };
const error = (message: string, status: number) => Response.json({ error: message }, { status, headers });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  if (params.get("view") === "history") {
    try {
      return Response.json(await kaminoHistory(), { headers: { "Cache-Control": "public, s-maxage=900" } });
    } catch {
      return error("Kamino history unavailable.", 503);
    }
  }
  const signature = params.get("signature");
  if (signature !== null) {
    try {
      if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature) || bs58.decode(signature).length !== 64) {
        return error("Invalid Solana transaction signature.", 400);
      }
      const { value: [status] } = await solana().getSignatureStatuses([signature], { searchTransactionHistory: true });
      const state = status?.err ? "failed" :
        status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized" ? "confirmed" : "pending";
      return Response.json({ state }, { headers });
    } catch {
      return error("Solana confirmation status is unavailable.", 502);
    }
  }
  const input = params.get("wallet");
  const wallet = mainnetWallet(input);
  if (input !== null && !wallet) return error("Invalid Solana wallet address.", 400);
  return Response.json(await liveLending(wallet ?? undefined), { headers });
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  const wallet = mainnetWallet(data?.wallet);
  const action = data?.action;
  const lender = data?.lender;
  if (!wallet) return error("Connect a Solana wallet.", 400);
  if (action === "lend-idle") {
    if (lender !== depositLender) return error("New USDC deposits use Kamino Earn.", 400);
    if (typeof data.reserve !== "string" || reserveUnits(data.reserve) === null || !Array.isArray(data.venues)) {
      return error("Enter a valid wallet reserve.", 400);
    }
    try {
      const snapshot = await idleLendingSnapshot(wallet);
      const eligible = data.venues.includes(depositLender) ? [depositLender] : [];
      const plan = planIdleLending(snapshot, data.reserve, eligible);
      if (plan.state !== "ready" || plan.amount !== data.amount || plan.lender !== lender) {
        return error("Balance or lending route changed. Review the updated plan.", 409);
      }
      const prepared = await prepareLending(plan.lender, "deposit", wallet, usdcUnits(plan.amount));
      return Response.json(prepared, { headers });
    } catch (problem) {
      return problem instanceof LendingUnavailable ? error(problem.message, 422) :
        error("Could not prepare this transaction. Check the provider and Solana network, then try again.", 502);
    }
  }
  if ((lender !== "jupiter" && lender !== "kamino") || action !== "withdraw") {
    return error("Choose a supported lending action and connect a Solana wallet.", 400);
  }
  const redeemAll = lender === "kamino";
  const units = typeof data.amount === "string" ? usdcUnits(data.amount) : null;
  if (redeemAll ? data.amount !== null : units === null) {
    return error(redeemAll ? "Select Redeem all shares for this Kamino vault." : "Enter a positive USDC amount with up to 6 decimals.", 400);
  }
  try {
    return Response.json(await prepareLending(lender, action, wallet, units), { headers });
  } catch (problem) {
    return problem instanceof LendingUnavailable ? error(problem.message, 422) :
      error("Could not prepare this transaction. Check the provider and Solana network, then try again.", 502);
  }
}
