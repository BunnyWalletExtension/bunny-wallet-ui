import { socialOrigin, publicAction } from "../../../lib/social-runtime";
import {
  shareStudioPosition,
  studioData,
  prepareStudio,
  confirmTicket,
  network,
} from "../../../lib/studio-chain";
import { challenge, signIn, sessionDetails, WalletError } from "../../../lib/wallet-auth";
import { marketById, searchMarkets } from "../../../lib/community-markets";
import postgres from "postgres";
import { homedir, userInfo } from "node:os";
import { Invalid, simulate } from "../../../lib/social-local";
import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const maxDuration = 45;
const hosted = !!process.env.VERCEL;
const db = hosted
  ? process.env.VERCEL_ENV === "production" && process.env.DATABASE_URL
    ? postgres(process.env.DATABASE_URL, {
        ssl: "verify-full",
        max: 2,
        prepare: false,
        idle_timeout: 10,
        connect_timeout: 10,
      })
    : null
  : postgres({
      host: homedir() + "/.bunny-pg",
      port: 55437,
      user: userInfo().username,
      database: "bunny_wallet_social",
      max: 3,
      idle_timeout: 10,
    });
async function handle(req: NextRequest) {
  if (!db || (!hosted && process.env.NODE_ENV !== "development")) return new Response(null, { status: 404 });
  if (
    !socialOrigin(req.headers.get("host"), req.headers.get("origin"), hosted) ||
    req.headers.get("content-type") !== "application/json"
  )
    return new Response(null, { status: 403 });
  if (Number(req.headers.get("content-length")) > 140000) return new Response(null, { status: 413 });
  const b = await req.json().catch(() => null);
  if (!b || typeof b.action !== "string") throw new Invalid("Invalid body");
  if (hosted && !publicAction(b.action)) return new Response(null, { status: 403 });
  if (b.action === "search") {
    const text = String(b.query || "").trim();
    if (text.length < 2 || text.length > 100) throw new Invalid("Enter 2–100 characters");
    return Response.json(await searchMarkets(text));
  }
  const origin = req.headers.get("origin")!;
  if (b.action === "challenge") return Response.json(await challenge(db, origin, b.address));
  if (typeof b.address !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(b.address))
    throw new WalletError("Invalid wallet address.");
  const name = "bw_session_" + new URL(origin).port + "_" + b.address;
  const options = { secure: hosted, httpOnly: true, sameSite: "strict" as const, path: "/api/social" };
  if (b.action === "verify") {
    const signed = await signIn(db, origin, b.address, b.nonce, b.signature);
    if (!hosted && b.browser !== true) return Response.json(signed);
    const response = NextResponse.json({ expires: signed.expires });
    response.cookies.set(name, signed.token, { ...options, expires: new Date(signed.expires) });
    return response;
  }
  const header = req.headers.get("authorization");
  const token = header === null ? req.cookies.get(name)?.value : header.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  const { user, expires } = await sessionDetails(db, origin, b.address, token ?? "", b.action === "logout");
  if (b.action === "resume") return Response.json({ expires });
  if (b.action === "logout") {
    const response = NextResponse.json({ ok: true });
    if (!header) response.cookies.set(name, "", { ...options, maxAge: 0 });
    return response;
  }
  if (["studioRead", "studioOrder", "studioConfirm", "studioShare"].includes(b.action)) {
    try {
      if (b.action === "studioShare") return Response.json(await shareStudioPosition(db, b.address, user, b));
      if (b.action === "studioRead") return Response.json(await studioData(db, b.address));
      if (b.action === "studioOrder") return Response.json(await prepareStudio(db, b.address, user, b));
      if (typeof b.signature !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(b.signature))
        throw new Invalid("Invalid signature");
      return Response.json({ confirmed: await confirmTicket(db, await network(), b.address, b.signature) });
    } catch (err) {
      if (err instanceof Error && err.message === "Devnet transaction failed")
        return Response.json({ failed: true });
      console.error("Studio request failed", b.action);
      return Response.json(
        {
          error:
            b.action === "studioRead"
              ? "Devnet unavailable. Retry."
              : b.action === "studioConfirm"
                ? "Check the transaction on Explorer before retrying."
                : "Refresh the quote and check Devnet SOL and tUSD balances.",
        },
        { status: 422 },
      );
    }
  }
  if (b.action === "performance") {
    if (typeof b.id !== "string" || b.id.length > 60) throw new Invalid("Invalid strategy");
    // Older simultaneous positions may have a known exit but no marks for the other holdings.
    const points = await db`with allowed as (
      select id from strategies s where s.id=${b.id} and
        (s.creator=${user} or exists(select from lead_registrations where member=s.creator))
    ), exits as (
      select l.closed as at, sum(sum((l.exit_price-l.entry)*l.qty::bigint-f.fee_cents))
        over (order by l.closed) as realized
      from leader_fills f join lots l on l.id=f.id join allowed a on a.id=f.strategy_id
      where f.action='BUY' and l.closed is not null group by l.closed
    ), marks as (
      select observed_ms as at,total,realized from lead_performance p join allowed a on p.strategy_id=a.id
    )
    select at,total,realized from marks union all
    select at,null,realized from exits where not exists(select from marks where marks.at=exits.at)
    order by at`;
    return Response.json(points);
  }
  if (b.action === "snapshot") Object.assign(b, await marketById(String(b.mid)));
  const selected =
    b.action === "post" && !b.shareLot && !b.strategy && /^PM-/.test(b.id)
      ? await marketById(b.id)
      : undefined;
  const result = await simulate(db, { ...b, user }, selected);
  return Response.json(result);
}
export async function POST(req: NextRequest) {
  try {
    const response = await handle(req);
    response.headers.set("Cache-Control", "no-store");
    return response;
  } catch (e) {
    if (e instanceof WalletError) return Response.json({ error: e.message }, { status: 401 });
    if (e instanceof Invalid) return Response.json({ error: e.message }, { status: 400 });
    if (
      e instanceof postgres.PostgresError &&
      e.code === "P0001" &&
      e.message === "Close Devnet copies before registering."
    )
      return Response.json({ error: e.message }, { status: 409 });
    if (e instanceof postgres.PostgresError && e.code.startsWith("23"))
      return Response.json({ error: "Duplicate or invalid record. Refresh and retry." }, { status: 409 });
    console.error("Community API", e instanceof postgres.PostgresError ? e.code : "request failed");
    return Response.json({ error: "Community service unavailable. Please retry." }, { status: 500 });
  }
}
