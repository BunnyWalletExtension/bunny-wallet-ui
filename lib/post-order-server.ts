import type postgres from "postgres";
import { PublicKey, TransactionInstruction } from "@solana/web3.js";
import { ata, createAta, meta, TOKEN } from "./smart-wallet-server.ts";
import { u64 } from "./poly-vault.ts";
import { postBill } from "./post-order.ts";

export async function postTerms(db: postgres.Sql, buyer: string, b: Record<string, unknown>) {
  if (
    typeof b.postId !== "string" ||
    typeof b.intent !== "string" ||
    !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(b.intent) ||
    b.copied != null ||
    b.kind !== "open" ||
    typeof b.qty !== "number" ||
    (b.side !== "YES" && b.side !== "NO") ||
    ["author", "recipient", "reward", "fee", "share", "beneficiary"].some((k) => k in b)
  )
    throw Error("Invalid post request");
  const [post] = await db`select t.owner_address as author,q.yes,p.market_id
    from studio_shares s join studio_tickets t on t.digest=s.ticket
    join posts p on p.id=s.post_id join members a on a.id=p.author
    join markets m on m.id=p.market_id join quotes q on q.market=m.id
    where s.post_id=${b.postId} and m.state='open' and m.closes_ms>${Date.now()}
    and t.kind='open' and t.signature is not null and t.market=m.id and a.auth_subject='solana:'||t.owner_address`;
  if (!post || post.market_id !== b.market || b.price !== (b.side === "YES" ? post.yes : 100 - post.yes))
    throw Error("Invalid post or price");
  const bill = postBill(b.qty, b.price as number, buyer === post.author);
  if (b.totalMicros !== bill.total || b.rewardMicros !== bill.reward) throw Error("Review fee");
  return { ...bill, author: String(post.author), id: b.postId, intent: b.intent };
}

export function postTransfers(
  owner: PublicKey,
  mint: PublicKey,
  maker: PublicKey,
  terms: Awaited<ReturnType<typeof postTerms>>,
) {
  const source = ata(owner, mint);
  const pay = (to: PublicKey, value: number) =>
    new TransactionInstruction({
      programId: TOKEN,
      keys: [meta(source, true), meta(mint), meta(ata(to, mint), true), meta(owner, false, true)],
      data: Buffer.concat([Buffer.from([12]), u64(value), Buffer.from([6])]),
    });
  const author = new PublicKey(terms.author);
  // The Devnet maker receives the residual test fee. Its ATA is initialized by buildOpen.
  return [
    ...(terms.reward ? [createAta(owner, author, ata(author, mint), mint), pay(author, terms.reward)] : []),
    pay(maker, terms.remaining),
    new TransactionInstruction({
      programId: new PublicKey("MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr"),
      keys: [],
      data: Buffer.from("Bunny Studio " + terms.id + " " + terms.intent),
    }),
  ];
}
