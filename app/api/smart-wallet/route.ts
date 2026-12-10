import bs58 from "bs58";
import { mainnetWallet } from "../../../lib/lending-server";
import { reserveUnits, usdcUnits } from "../../../lib/lending";
import { devnet, prepareSmartWallet, readSmartWallet, SmartWalletError } from "../../../lib/smart-wallet-server";

export const runtime = "nodejs";
const headers = { "Cache-Control": "no-store" };
const error = (message: string, status: number) => Response.json({ error: message }, { status, headers });

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const signature = params.get("signature");
  try {
    if (signature !== null) {
      if (!/^[1-9A-HJ-NP-Za-km-z]{64,88}$/.test(signature) || bs58.decode(signature).length !== 64) {
        return error("Invalid Devnet transaction signature.", 400);
      }
      const { value: [status] } = await devnet().getSignatureStatuses([signature], { searchTransactionHistory: true });
      const state = status?.err ? "failed" :
        status?.confirmationStatus === "confirmed" || status?.confirmationStatus === "finalized" ? "confirmed" : "pending";
      return Response.json({ state }, { headers });
    }
    const owner = mainnetWallet(params.get("wallet"));
    if (!owner) return error("Connect a Solana wallet.", 400);
    return Response.json(await readSmartWallet(owner), { headers });
  } catch (problem) {
    return problem instanceof SmartWalletError ? error(problem.message, 422) : error("Devnet wallet data is unavailable.", 502);
  }
}

export async function POST(request: Request) {
  const data = await request.json().catch(() => null);
  const owner = mainnetWallet(data?.wallet);
  const action = data?.action;
  if (!owner || (action !== "create" && action !== "fund" && action !== "withdraw")) {
    return error("Choose a Devnet Smart Wallet action.", 400);
  }
  const amount = typeof data.amount === "string" ? usdcUnits(data.amount) : null;
  const fee = typeof data.setupFee === "string" ? reserveUnits(data.setupFee) : null;
  if (action === "create" ? fee === null : amount === null) return error("Enter a valid Devnet USDC amount.", 400);
  try {
    return Response.json(await prepareSmartWallet(owner, action, amount, fee), { headers });
  } catch (problem) {
    return problem instanceof SmartWalletError ? error(problem.message, 422) : error("Could not prepare the Devnet transaction.", 502);
  }
}
