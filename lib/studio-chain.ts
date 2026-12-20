import {studioLimit,type StudioLimits} from "./community-price.ts";
import {ticketMarkets} from "./ticket-history-server.ts";
import { postTerms, postTransfers } from "./post-order-server.ts";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  Keypair,
  PublicKey,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
  SYSVAR_CLOCK_PUBKEY,
} from "@solana/web3.js";
import { programId, pda } from "./bunny-pool-server.ts";
import { profitShare } from "./studio-share.ts";
import { units, devnet, ata, meta, createAta, ROOT, TOKEN, discriminator } from "./smart-wallet-server.ts";
import { addresses, genesis, instruction, u64 } from "./poly-vault.ts";
import type postgres from "postgres";

export const condition = (market: string) =>
  "0x" +
  createHash("sha256")
    .update("bunny-studio-devnet-v1:" + market)
    .digest("hex");
export const digest = (message: Uint8Array) => createHash("sha256").update(message).digest("hex");
export async function network() {
  if (process.env.VERCEL ? process.env.VERCEL_ENV !== "production" : process.env.NODE_ENV === "production")
    throw Error("Devnet not configured");
  const rpc = devnet();
  if ((await rpc.getGenesisHash()) !== genesis) throw Error("Wrong cluster");
  return rpc;
}
export async function makerKey() {
  const key = Keypair.fromSecretKey(
    Uint8Array.from(
      JSON.parse(
        process.env.VERCEL
          ? process.env.BUNNY_FAUCET_DEVNET_JSON!
          : await readFile(process.env.BUNNY_FAUCET_KEY_FILE!, "utf8"),
      ),
    ),
  );
  if (key.publicKey.toBase58() !== "DJJnAW5uQ4Voutaop72AkGqUNzZo7yctfan3jAhaonwf")
    throw Error("Wrong test maker");
  return key;
}
export function studioKeys(id: string, owner: PublicKey) {
  const a = addresses(condition(id));
  if (
    a.mint.toBase58() !== "9AUhoJdxTb4fDs6FewSFJ7Qt6QrMnivfG7Miy84R2T7B" ||
    a.oracle.toBase58() !== "F7j1mwrkEo2Ssysmmuv8cwy6WCwG9umyfCp8iXpQ9qi8"
  )
    throw Error("Unexpected test pool");
  const wallet = pda("wallet", a.pool, owner);
  return { ...a, wallet, cash: pda("cash", a.pool), vault: pda("vault", wallet), source: ata(owner, a.mint) };
}
export async function buildOpen(
  rpc: ReturnType<typeof devnet>,
  owner: PublicKey,
  id: string,
  side: string,
  qty: number,
  price: number,
  seed = false,
) {
  if (
    !["YES", "NO"].includes(side) ||
    !Number.isInteger(qty) ||
    qty < 1 ||
    qty > 1000 ||
    !Number.isInteger(price) ||
    price < 1 ||
    price > 99
  )
    throw Error("Invalid order");
  const { pool, market, wallet, vault, cash, mint, source } = studioKeys(id, owner);
  const key = await makerKey(),
    maker = key.publicKey;
  const [user, state, clock] = await rpc.getMultipleAccountsInfo([wallet, market, SYSVAR_CLOCK_PUBKEY]);
  const now = Number(clock!.data.readBigInt64LE(32));
  if (!state?.owner.equals(programId) || state.data[80] || Number(state.data.readBigInt64LE(72)) <= now)
    throw Error("Market unavailable");
  const nonce = user?.data.readBigUInt64LE(80) ?? 0n;
  const position = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), wallet.toBuffer(), u64(nonce)],
    programId,
  )[0];
  const dest = ata(maker, mint),
    cost = price * qty * 10000,
    face = qty * 1000000;
  const mintTo = (to: PublicKey, n: number) =>
    new TransactionInstruction({
      programId: TOKEN,
      keys: [meta(mint, true), meta(to, true), meta(maker, false, true)],
      data: Buffer.concat([Buffer.from([14]), u64(n), Buffer.from([6])]),
    });
  const instructions: TransactionInstruction[] = [];
  if (!user)
    instructions.push(
      instruction("init_trader", [
        meta(owner, true, true),
        meta(mint),
        meta(pool),
        meta(wallet, true),
        meta(vault, true),
        meta(TOKEN),
        meta(ROOT),
      ]),
    );
  if (seed) instructions.push(createAta(owner, owner, source, mint), mintTo(source, cost));
  instructions.push(
    createAta(owner, maker, dest, mint),
    mintTo(dest, face - cost),
    instruction(
      "open",
      [
        meta(owner, true, true),
        meta(maker, false, true),
        meta(mint),
        meta(pool, true),
        meta(wallet, true),
        meta(market),
        meta(cash, true),
        meta(dest, true),
        meta(position, true),
        meta(pda("escrow", position), true),
        meta(TOKEN),
        meta(ROOT),
        meta(source, true),
      ],
      u64(nonce),
      Buffer.from([Number(side === "YES")]),
      u64(cost),
      u64(face),
      Buffer.from([1]),
      u64(now + 90),
    ),
  );
  return { instructions, position: String(position), key };
}
export async function transaction(
  rpc: ReturnType<typeof devnet>,
  owner: PublicKey,
  instructions: TransactionInstruction[],
) {
  const { blockhash, lastValidBlockHeight } = await rpc.getLatestBlockhash();
  const tx = new VersionedTransaction(
    new TransactionMessage({
      payerKey: owner,
      recentBlockhash: blockhash,
      instructions,
    }).compileToLegacyMessage(),
  );
  const sim = await rpc.simulateTransaction(tx, { sigVerify: false });
  if (sim.value.err)
    throw Error(
      "Devnet simulation failed " + JSON.stringify(sim.value.err) + " " + sim.value.logs?.slice(-4).join(" "),
    );
  return { tx, blockhash, lastValidBlockHeight };
}
export async function confirmTicket(
  db: postgres.Sql,
  rpc: ReturnType<typeof devnet>,
  owner: string,
  signature: string,
) {
  const receipt = await rpc.getTransaction(signature, {
    commitment: "confirmed",
    maxSupportedTransactionVersion: 0,
  });
  if (!receipt) return false;
  if (!receipt.meta || receipt.meta.err) throw Error("Devnet transaction failed");
  const hash = digest(receipt.transaction.message.serialize());
  const rows =
    await db`update studio_tickets set signature=${signature},confirmed_at=${(receipt.blockTime ?? 0) * 1000}
    where digest=${hash} and owner_address=${owner} and (signature is null or signature=${signature}) returning position`;
  if (!rows.length) throw Error("Unrecognized transaction");
  return true;
}

export async function studioData(db: postgres.Sql, address: string) {
  const rpc = await network();
  const owner = new PublicKey(address);
  const { source, mint } = studioKeys("balance", owner);
  const markets = await ticketMarkets(db,true);
  const rows =
    await db`select t.owner_address as owner,t.position,t.market,t.signature,t.fee_micros,t.post_id,t.copied_position as copied,
    exists(select from strategies s where s.creator=a.id and s.status='active') as accepting,
    c.signature as exit_tx,c.share_micros, a.handle,lead.owner_address as leader,exists(select from lead_registrations where member=a.id) as registered
    from studio_tickets t join members a on a.auth_subject='solana:'||t.owner_address
    left join studio_tickets c on c.position=t.position and c.kind='close' and c.signature is not null
    left join studio_tickets lead on lead.position=t.copied_position and lead.kind='open' and lead.signature is not null
    where t.kind='open' and t.signature is not null and
      (t.owner_address=${address} or lead.owner_address=${address} or
       (t.copied_position is null and exists(select from lead_registrations where member=a.id)))
    order by t.confirmed_at desc`;
  const keys = [source, ...rows.map((r) => new PublicKey(r.position))];
  const accounts: Awaited<ReturnType<typeof rpc.getMultipleAccountsInfo>> = [];
  for (let i = 0; i < keys.length; i += 95)
    accounts.push(...(await rpc.getMultipleAccountsInfo(keys.slice(i, i + 95))));
  const positions = rows.map((r, i) => {
    const account = accounts[i + 1],
      p = account?.data;
    const { wallet, market } = studioKeys(r.market, new PublicKey(r.owner));
    if (
      !account?.owner.equals(programId) ||
      !p ||
      p.length !== 159 ||
      !p.subarray(0, 8).equals(discriminator("account:Position")) ||
      !p.subarray(8, 40).equals(wallet.toBuffer()) ||
      !p.subarray(40, 72).equals(market.toBuffer()) ||
      !p[146] ||
      p.readBigUInt64LE(129) !== 0n
    )
      throw Error("Unexpected position");
    const yes = markets.find((m) => m.id === r.market)!.yes;
    const qty = Number(p.readBigUInt64LE(113)) / 1e6,
      entry = Number(p.readBigUInt64LE(121)) / 10000 / qty;
    const exit = p[155] === 1 ? p.readUInt16LE(156) - 10001 : null;
    const mark = p[145] ? (exit !== null && exit >= 0 ? exit / 100 : null) : p[112] ? yes : 100 - yes;
    return {
      fee: Number(r.fee_micros),
      postId: r.post_id as string | null,
      owner: String(r.owner),
      position: String(r.position),
      market: String(r.market),
      handle: String(r.handle),
      signature: String(r.signature),
      copied: r.copied as string | null,
      leader: r.leader as string | null,
      registered: Boolean(r.registered),
      accepting: Boolean(r.accepting),
      exitTx: r.exit_tx as string | null,
      share: Number(r.share_micros ?? 0),
      opened: Number(p.readBigInt64LE(147)) * 1000,
      closed: !!p[145],
      qty,
      entry,
      side: p[112] ? "YES" : "NO",
      mark,
      pnl: mark === null ? null : Math.round((mark - entry) * qty),
    };
  });
  const mine = positions.filter((p) => p.owner === address);
  const balances = mine.map((p) => (p.pnl ?? 0) * 10000 - p.share - p.fee);
  const total = Math.round(balances.reduce((a, b) => a + b, 0) / 10000);
  const realized = Math.round(balances.reduce((a, b, i) => a + (mine[i].closed ? b : 0), 0) / 10000);
  if (mine.length && mine.every((p) => p.pnl !== null)) {
    await db`insert into studio_history select ${address},${Date.now()}::bigint,${total}::bigint,${realized}::bigint
    where (select (total,realized) is distinct from (${total}::bigint,${realized}::bigint) from studio_history
    where owner_address=${address} order by at_ms desc limit 1) is not false on conflict do nothing`;
  }
  const history = await db<
    { at: string; total: string; realized: string }[]
  >`select at_ms as at,total,realized from studio_history where owner_address=${address} order by at_ms`;
  // Baseline immediately before the first trade. Post fees apply at execution.
  if (mine.length && history.length) {
    const first = Math.min(...mine.map((p) => p.opened));
    if (first < Number(history[0].at)) history.unshift({ at: String(first - 1), total: "0", realized: "0" });
  }
  const traders = await db`select distinct on (t.owner_address) t.owner_address as address,
    (select count(*)::int from studio_copy_pairs where lead_subject='solana:'||t.owner_address) as copiers,
    (select json_agg(json_build_object('at',at_ms::text,'total',total::text,'realized',realized::text) order by at_ms)
     from studio_history where owner_address=t.owner_address) as history
    from studio_tickets t join members m on m.auth_subject='solana:'||t.owner_address
    join lead_registrations r on r.member=m.id
    where t.kind='open' and t.signature is not null and t.copied_position is null`;
  const plans = await db<(StudioLimits & {lead:string})[]>`
    select substr(a.auth_subject,8) lead,p.cap_cents,p.ratio_pct,p.budget_cents,p.max_open,p.gap_cents,p.copy_side from studio_copy_plans p
    join members a on a.id=p.creator join members b on b.id=p.follower where b.auth_subject='solana:'||${address}`;
  const rewards = await postRewards(db, address);
  return {
    positions,
    markets,
    history,
    traders,
    plans,
    rewards,
    balance: Number(units(accounts[0], owner, mint)) / 1e6,
  };
}

export async function prepareStudio(
  db: postgres.Sql,
  address: string,
  user: string,
  b: Record<string, unknown>,
) {
  const owner = new PublicKey(address),
    rpc = await network();
  const { positions, markets, plans } = await studioData(db, address);
  const [role] = await db`select exists(select from lead_registrations where member=${user}) as lead`;
  let market: string,
    position: string,
    copied: string | null = null,
    share = 0;
  let instructions: TransactionInstruction[], key: Keypair;
  const terms = b.postId !== undefined ? await postTerms(db, address, b) : null;
  if (b.kind === "open") {
    const signal = positions.find((p) => p.position === b.copied);
    if (b.copied) {
      if (
        role.lead ||
        !signal ||
        signal.owner === address ||
        !signal.registered ||
        !signal.accepting ||
        signal.closed ||
        signal.copied ||
        signal.side !== b.side ||
        signal.market !== b.market ||
        positions.some((p) => p.owner === address && p.copied === signal.position && !p.closed)
      )
        throw Error("Invalid copy");
      const plan=plans.find(p=>p.lead===signal.owner);
      if(plan && (typeof b.qty!=="number" || typeof b.price!=="number" ||
        b.qty>studioLimit(plan,signal,positions,address).qty))
        throw Error("Order exceeds copy settings");
      copied = signal.position;
    } else if (!terms && !role.lead) throw Error("Lead registration required");
    const m = markets.find((m) => m.id === b.market);
    if (!m || b.price !== (b.side === "YES" ? m.yes : 100 - m.yes) || typeof b.qty !== "number")
      throw Error("Review price");
    market = m.id;
    ({ instructions, key, position } = await buildOpen(
      rpc,
      owner,
      market,
      String(b.side),
      b.qty,
      b.price as number,
    ));
    if (terms)
      instructions.push(...postTransfers(owner, studioKeys(market, owner).mint, key.publicKey, terms));
  } else if (b.kind === "close") {
    const p = positions.find((p) => p.position === b.position && p.owner === address);
    if (!p || p.closed || p.mark === null || b.price !== p.mark) throw Error("Review position");
    position = p.position;
    market = p.market;
    const { pool, wallet, mint, source, market: marketKey, cash, vault } = studioKeys(market, owner);
    const pos = new PublicKey(position);
    key = await makerKey();
    const maker = key.publicKey;
    const clock = await rpc.getAccountInfo(SYSVAR_CLOCK_PUBKEY);
    const price = Buffer.alloc(2);
    price.writeUInt16LE(p.mark * 100);
    const gross = p.mark * p.qty * 10000;
    instructions = [
      instruction(
        "exit_position",
        [
          meta(pool, true),
          meta(wallet, true),
          meta(marketKey),
          meta(pos, true),
          meta(pda("escrow", pos), true),
          meta(cash, true),
          meta(vault, true),
          meta(ata(maker, mint), true),
          meta(TOKEN),
          meta(owner, false, true),
          meta(maker, false, true),
        ],
        price,
        u64(Number(clock!.data.readBigInt64LE(32)) + 27),
      ),
      createAta(owner, owner, source, mint),
      instruction(
        "withdraw",
        [
          meta(owner, true, true),
          meta(pool, true),
          meta(wallet, true),
          meta(vault, true),
          meta(cash, true),
          meta(source, true),
          meta(TOKEN),
        ],
        u64(gross),
      ),
    ];
    share = profitShare(positions, p);
    if (share !== b.share) throw Error("Review withdrawal");
    if (p.leader && share > 0) {
      const lead = new PublicKey(p.leader),
        dest = ata(lead, mint);
      instructions.push(
        createAta(owner, lead, dest, mint),
        new TransactionInstruction({
          programId: TOKEN,
          keys: [meta(source, true), meta(mint), meta(dest, true), meta(owner, false, true)],
          data: Buffer.concat([Buffer.from([12]), u64(share), Buffer.from([6])]),
        }),
      );
    }
  } else throw Error("Invalid request");
  const { tx } = await transaction(rpc, owner, instructions);
  tx.sign([key]);
  await db`insert into studio_tickets(digest,owner_address,market,position,kind,copied_position,share_micros,post_id,fee_micros,reward_micros,intent,exit_cents)
    values(${digest(tx.message.serialize())},${address},${market},${position},${b.kind},${copied},${share},${terms?.id ?? null},${terms?.fee ?? 0},${terms?.reward ?? 0},${terms?.intent ?? null},${b.kind === "close" ? Number(b.price) : null}) on conflict (digest) do nothing`;
  return { transaction: Buffer.from(tx.serialize()).toString("base64"), version: "legacy" };
}

// A post only points to an already confirmed position. Publishing never places a trade.
export async function shareStudioPosition(
  db: postgres.Sql,
  address: string,
  user: string,
  b: Record<string, unknown>,
) {
  if (
    typeof b.body !== "string" ||
    !b.body.trim() ||
    b.body.trim().length > 500 ||
    typeof b.position !== "string" ||
    typeof b.intent !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(b.intent)
  )
    throw Error("Invalid post");
  const { positions } = await studioData(db, address);
  const held = positions.find((p) => p.owner === address && p.position === b.position && !p.closed);
  if (!held) throw Error("Not an open position of this wallet");
  return publishPosition(db, user, held, b.body.trim(), b.intent);
}

export async function publishPosition(
  db: postgres.Sql,
  user: string,
  held: { owner: string; position: string; market: string; side: string; qty: number; entry: number },
  body: string,
  intent: string,
) {
  return db.begin(async (q) => {
    const [ticket] =
      await q`select t.digest from studio_tickets t join members m on m.auth_subject='solana:'||t.owner_address
      where m.id=${user} and t.owner_address=${held.owner} and t.position=${held.position} and t.market=${held.market}
      and t.kind='open' and t.signature is not null
      and not exists(select from studio_tickets c where c.position=t.position and c.kind='close' and c.signature is not null)`;
    if (!ticket) throw Error("Position unavailable");
    const id = "devnet-" + intent;
    const [created] =
      await q`insert into posts values(${id},${user},null,${held.market},${held.side},${body},null,${Date.now()},null)
      on conflict(id) do nothing returning id`;
    if (created) await q`insert into studio_shares values(${id},${ticket.digest},${held.qty},${held.entry})`;
    else if (!(await q`select from studio_shares where post_id=${id} and ticket=${ticket.digest}`).length)
      throw Error("Post already exists");
    return { id };
  });
}

export function postRewards(db: postgres.Sql, address: string) {
  return db`select t.signature,t.reward_micros,t.post_id,m.question from studio_tickets t
    join posts p on p.id=t.post_id join members a on a.id=p.author join markets m on m.id=p.market_id
    where a.auth_subject='solana:'||${address} and t.signature is not null and t.kind='open' and t.reward_micros>0
    order by t.confirmed_at desc`;
}
