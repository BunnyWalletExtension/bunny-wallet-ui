"use client";
import { useVaultTrades } from "./use-vault-trades";
import { useWalletSession } from "./wallet-session";
import { useRouter } from "next/navigation";
import { useState, useEffect, useRef } from "react";
import {
  TrendingUp,
  TrendingDown,
  Minus,
  Users,
  Layers3,
  ArrowRight,
  Heart,
  Bookmark,
  Repeat2,
  MessageCircle,
  Plus,
  RefreshCw,
  ArrowUpRight,
  Copy,
  Check,
} from "lucide-react";
import { Avatar, ProfileCard, ProfileFields, type Member } from "./community-profile";
import "./community.css";
import { MyCopies } from "./my-copies";
import { DevnetStudio } from "./devnet-studio";
import { LeadOverview } from "./lead-overview";
import { LeadChart } from "./lead-chart";
import { CopySettings } from "./copy-settings";
import { PostMarkets } from "./post-markets";
import type {StudioLimits} from "../lib/community-price";
import { SharedOrder } from "./shared-order";
import { CommunityOrder } from "./community-order";
import { MarketPicker, type Market, type Hit } from "./community-lab";

import type { ReactNode } from "react";
type Post = {
  archived_at?: string | null;
  devnet_tx: string | null;
  vault_title?: string | null;
  signal: string | null;
  fee_cents: number | null;
  id: string;
  author: string;
  strategy_id: string;
  side: "YES" | "NO";
  body: string;
  market_id: string;
  published_ms: string;
  source_url: string;
  qty: number;
  entry: number | null;
  exit_price: number | null;
};
export type CommunityData = Data;
type Data = {
  studioPlans: (StudioLimits & {creator:string; started_ms:string;pending:string[]})[];
  credited: boolean;
  isLead: boolean;
  cash: number;
  viewer: string;
  members: Member[];
  strategies: {
    performance_ms: string | null;
    lead_address: string | null;
    chain_copiers: number;
    registered: boolean;
    copier_count: number;
    id: string;
    title: string;
    creator: string;
    mandate: string;
    status: string;
  }[];
  markets: Market[];
  earnings: { post: string; orders: number; amount: number }[];
  copiers: {
    id: string;
    follower: string;
    strategy_id: string;
    trial: boolean;
    mode: string;
    start_ms: string;
    open_count: number;
  }[];
  posts: Post[];
  replies: { id: string; author: string; post_id: string; body: string }[];
  reactions: { member: string; kind: string; post: string }[];
  payouts: { id: string; strategy_id: string; follower: string; paid_ms: string; lead_fee: string }[];
  withdrawals: {
    subscription_id: string;
    id: string;
    strategy_id: string;
    gross: string;
    lead_fee: string;
    paid_ms: string;
  }[];
  subscriptions: {
    creator: string;
    gross: string;
    profit: string;
    lead_fee: string;
    realized: string;
    invested: string;
    withdrawn: string;
    id: string;
    strategy_id: string;
    mode: string;
    budget_cents: string;
    liquid: string;
    configured: string | null;
    ratio_pct: number | null;
    stop_cents: number | null;
    triggered_ms: string | null;
    per_order_cents: string;
    max_gap_bp: number;
    trial: boolean;
    start_ms: string;
  }[];
  attempts: {
    post_id: string;
    subscription_id: string;
    fill_id: string;
    entry: number;
    status: string;
    reason: string;
    price_bp: number;
  }[];
  lots: {
    opened: string;
    closed: string | null;
    copy_count: number;
    id: string;
    subscription: string;
    trade_side: "YES" | "NO" | null;
    fee: number;
    post: string;
    qty: number;
    entry: number;
    exit_price: number | null;
  }[];
};
const money = (c: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(c / 100);

const signedPercent = new Intl.NumberFormat("en-US", {
  style: "percent",
  signDisplay: "exceptZero",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
function PositionResult({ post: p, quote }: { post: Post; quote: number }) {
  const { entry, qty } = p;
  if (entry === null) return <small>Opinion · {p.side}</small>;
  const mark = p.exit_price ?? quote;
  const cost = entry * qty + Number(p.fee_cents);
  const pnl = mark * qty - cost;
  const tone = pnl > 0 ? "gain" : pnl < 0 ? "loss" : "flat";
  const Icon = pnl > 0 ? TrendingUp : pnl < 0 ? TrendingDown : Minus;
  const closed = p.exit_price !== null;
  return (
    <div className="post-result" data-tone={tone}>
      <div className="result-info">
        <div className="result-size">
          <b className={p.side}>{p.side}</b>
          {qty.toLocaleString("en-US")} {qty === 1 ? "contract" : "contracts"}
        </div>
        <div className="result-prices">
          <span>
            Entry <b>{entry}¢</b>
          </span>
          <ArrowRight size={14} aria-hidden="true" />
          <span>
            {closed ? "Exit" : "Now"} <b>{mark}¢</b>
          </span>
        </div>
      </div>
      <div className="result-net">
        <span>{closed ? "Realized P&L" : "P&L"}</span>
        <div className="result-figures">
          <strong>
            {pnl > 0 ? "+" : ""}
            {money(pnl)}
          </strong>
          {cost > 0 && (
            <span>
              <Icon size={14} aria-hidden="true" />
              {signedPercent.format(pnl / cost)}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
const date = (ms: string) =>
  new Date(+ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
type FeedProps = {
  studioPage?: boolean;
  children: ReactNode[];
  empty: ReactNode;
  view: string;
  search: string;
  filtered: boolean;
  topics: string[];
  limit: number;
};
export default function CommunityFeed(props: FeedProps) {
  if (process.env.NEXT_PUBLIC_STUDIO !== "1")
    return (
      <div className="feed-posts">
        {props.children}
        {props.empty}
      </div>
    );
  return <LocalFeed {...props} />;
}
export function TraderStudio() {
  return (
    <LocalFeed
      studioPage
      children={[]}
      empty={null}
      view="Studio"
      search=""
      filtered={false}
      topics={[]}
      limit={0}
    />
  );
}
function LocalFeed(props: FeedProps) {
  const { session, address, login, pending, restoring, error, recheck } = useWalletSession();
  const [composeFor, compose] = useState("");
  if (session)
    return (
      <SignedFeed
        key={session.address}
        {...props}
        auth={session}
        recheck={recheck}
        startPost={composeFor === session.address}
        onStarted={() => compose("")}
      />
    );
  const connect = (
    <button className="button dark" disabled={pending || restoring} onClick={() => login()}>
      {restoring
        ? "Checking session…"
        : pending
          ? "Check wallet…"
          : address
            ? "Open Copy Trade"
            : "Connect Phantom"}
    </button>
  );
  return props.studioPage ? (
    <div className="studio">
      <h1>Copy Trade</h1>
      <section className="studio-locked">
        <Layers3 size={36} aria-hidden="true" />
        <h2>{restoring ? "Checking session…" : address ? "Sign in to Copy Trade" : "Connect Phantom"}</h2>
        <p>
          {restoring
            ? ""
            : address
              ? "Sign a message for " +
                address.slice(0, 5) +
                "…" +
                address.slice(-5) +
                ". No transaction or transfer."
              : "Access your Devnet positions, copiers and earnings."}
        </p>
        {connect}
        {error && <p role="alert">{error}</p>}
      </section>
    </div>
  ) : (
    <div className="feed-posts">
      {address && (
        <div className="bs toolbar">
          <div className="row">
            <span>Share a prediction…</span>
            <button className="primary" disabled={pending || restoring}
              onClick={() => login(() => compose(address))}>
              <Plus size={17} /> {pending ? "Check wallet…" : "Post"}
            </button>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
      )}
      {props.children}
      {props.empty}
    </div>
  );
}
function SignedFeed({
  startPost,
  onStarted,
  auth,
  recheck,
  studioPage,
  children,
  empty,
  view: newsView,
  search,
  filtered,
  topics,
  limit,
}: FeedProps & { startPost: boolean; onStarted: () => void; auth: { address: string }; recheck: () => Promise<boolean | undefined> }) {
  const [data, set] = useState<Data>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const router = useRouter();
  const [remoteMarket, setRemoteMarket] = useState<Hit>();
  const [traderQuery, searchTrader] = useState("");
  const [extra, more] = useState(0);
  const [tab, go] = useState("Explore"),
    [filter, by] = useState(""),
    [pickedMarket, select] = useState(""),
    [side, choose] = useState("");
  const [orderSide, order] = useState<"YES" | "NO">("YES");
  const [pickingPosition, setPickingPosition] = useState(false);
  const [positionSearch, setPositionSearch] = useState("");
  const [photoLoading, setPhotoLoading] = useState(false);
  const [shared, attach] = useState("");
  const [box, open] = useState(""),
    [target, focus] = useState("");
  const shareIntent = useRef("");
  const portfolio = useVaultTrades(box === "New post" && process.env.NEXT_PUBLIC_TEST_POOL === "1" ? auth.address : undefined);
  const portfolioRows = portfolio.trades.flatMap((trade) => {
    if (trade.closed || !trade.chain || !trade.order) return [];
    const { order, chain } = trade;
    return [{
      id: trade.id, marketId: order.ticker, title: trade.title, direction: order.side,
      origin: chain.studio ? chain.source : "Portfolio · Devnet",
      snapshot: !chain.studio, topic: /^PM-/.test(order.ticker) ? order.ticker : "", qty: order.quantity, entry: order.costCents / order.quantity,
      mark: trade.bid == null ? null : trade.bid * 100, pnl: trade.pnl,
    }];
  });
  const sharingPortfolio = shared.startsWith("devnet:");
  const missingPosition = sharingPortfolio && !portfolioRows.some((row) => row.id === shared);
  const [fromPost, setFromPost] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const serial = useRef(0);
  const refreshing = useRef(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  function view(t: string, f = "") {
    if (window.location.hash === "#copy-trade")
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    go(t);
    searchTrader("");
    by(f);
    document.querySelector(".feed-stream")?.scrollIntoView({ block: "start" });
  }
  function show(name: string, id = "", inline = false) {
    setFromPost(inline);
    setRemoteMarket(undefined);
    fail("");
    focus(id);
    setPickingPosition(false);
    setPositionSearch("");
    attach("");
    select(id);
    choose("");
    open(name);
    dialog.current?.showModal();
  }
  async function run(action: string, fields: Record<string, unknown> = {}, background = false) {
    if (background && refreshing.current) return;
    if (background) refreshing.current = true;
    const n = ++serial.current;
    if (!background) {
      wait(true);
      fail("");
    }
    try {
      const send = () => fetch("/api/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...fields, action, address: auth.address, token: crypto.randomUUID() }),
      });
      let res = await send();
      if (n !== serial.current) return;
      if (res.status === 401) {
        const valid = await recheck();
        if (!valid || n !== serial.current) return;
        // Never replay a post, order or other mutation automatically.
        if (action === "read") res = await send();
      }
      const d = await res.json();
      if (n !== serial.current) return;
      if (!res.ok) throw Error(d.error || "Local request failed");
      if (background && dialog.current?.open) return;
      if (
        action === "read" &&
        shared && !sharingPortfolio &&
        box === "New post" &&
        !d.lots.some((lot: Data["lots"][number]) => lot.id === shared && lot.exit_price === null)
      ) {
        attach("");
        select("");
        choose("");
        setPickingPosition(true);
        fail("Position closed. Choose another position.");
      }
      setRefreshFailed(false);
      set(d);

      if (action !== "read" && !(action === "paperCredit" && box === "Copy trader")) {
        dialog.current?.close();
        open("");
      }
      if (studioPage) return;
      if (action === "activateStudioCopy" || action === "stopStudioCopy") view("Portfolio");
      if (action === "post" || action === "portfolioShare")
        view(
          newsView === "Latest" && !filtered && !topics.length && !search ? "Explore" : "Profile",
          d.viewer,
        );
      if (action === "subscribe" && !fromPost)
        view(
          "Portfolio",
          d.subscriptions.find(
            (s: Data["subscriptions"][number]) => s.strategy_id === fields.id && s.mode !== "stopped",
          )?.id,
        );
      if (action === "buy") view("My trades");
    } catch (e) {
      if (n === serial.current) {
        if (background) setRefreshFailed(true);
        else fail(String(e));
      }
    } finally {
      if (background) refreshing.current = false;
      if (n === serial.current) wait(false);
    }
  }
  useEffect(() => {
    void run("read");
  }, []);
  useEffect(() => {
    go(!studioPage && window.location.hash === "#copy-trade" ? "Copy trade" : "Explore");
    by("");
  }, [newsView, search, filtered]);
  useEffect(() => {
    if (busy || box || !data) return;
    const refresh = () => {
      if (document.visibilityState === "visible" && !dialog.current?.open) void run("read", {}, true);
    };
    const timer = setInterval(refresh, 3000);
    window.addEventListener("focus", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
    };
  }, [busy, box, !!data]);
  useEffect(() => {
    if (data && startPost && dialog.current) {
      show("New post");
      onStarted();
    }
  }, [!!data, startPost]);
  if (!data)
    return (
      <div className="feed-posts">
        {error && <button onClick={() => run("read")}>{error} Retry</button>}
        {children}
        {empty}
      </div>
    );
  const user = data.viewer;
  const { members, strategies, markets, posts, replies, reactions, subscriptions, lots, attempts } = data;
  const member = (id: string) => members.find((m) => m.id === id)!;
  const name = (id: string) => "@" + member(id).handle;
  const strat = (id: string) => strategies.find((s) => s.id === id)!;
  const post = (id: string) => posts.find((p) => p.id === id)!;
  const quote = (id: string) => markets.find((m) => m.id === id)!;
  const price = (p: Post) => (p.side === "YES" ? quote(p.market_id).yes : 100 - quote(p.market_id).yes);
  const signals = attempts.filter((a) => a.status === "pending").length + data.studioPlans.reduce((n,p)=>n+p.pending.length,0);
  const market = remoteMarket?.mid ?? pickedMarket;
  const yesPrice = remoteMarket?.price ?? (market ? quote(market)?.yes : 0);
  const intent = shared || pickingPosition ? "Position" : "Opinion";
  const openLots = lots.filter((l) => l.exit_price === null);
  const positionCount = portfolioRows.length + openLots.length;
  function changeIntent(next: string) {
    if (next === intent) return;
    setRemoteMarket(undefined);
    select("");
    choose("");
    setPickingPosition(next === "Position");
    setPositionSearch("");
    attach("");
    fail("");
  }
  const current = market && side ? (side === "YES" ? yesPrice : 100 - yesPrice) : 0;
  const credit = !data.credited && (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        if (
          window.confirm("Add $1,000 of one-time simulated credit? This does not change your wallet balance.")
        )
          run("paperCredit");
      }}
    >
      Claim test funds
    </button>
  );
  const active = (sid: string) => subscriptions.find((s) => s.strategy_id === sid && s.mode !== "stopped");
  const leaders = strategies.filter(
    (s) =>
      s.registered &&
      s.creator !== user &&
      s.status !== "archived" &&
      [name(s.creator), s.title].join(" ").toLowerCase().includes(traderQuery.trim().toLowerCase()),
  );
  const mode = tab === "Explore" ? newsView : tab;
  const toMarket = (m:Market) => ({ticker:m.id,title:m.question,closeAt:new Date(Number(m.closes_ms)).toISOString(),yes:null,no:null,reason:"Community"});
  const selectedMarket = box === "Order" ? quote(post(target).market_id) : undefined;
  const polyOrder = selectedMarket && /^PM-\d+$/.test(selectedMarket.id) ? selectedMarket : undefined;
  const matched = posts
    .filter(p => !p.archived_at)
    .filter((p) => tab !== "Explore" || !topics.length || topics.includes(p.vault_title ? "Devnet" : quote(p.market_id).topic))
    .filter((p) => !reactions.some((r) => r.member === user && r.kind === "report" && r.post === p.id))
    .filter((p) =>
      mode === "Following"
        ? member(p.author).following ||
          reactions.some((r) => r.post === p.id && r.kind === "share" && member(r.member).following)
        : mode === "Saved"
          ? reactions.some((r) => r.member === user && r.kind === "save" && r.post === p.id)
          : tab === "Profile"
            ? p.author === filter ||
              reactions.some((r) => r.post === p.id && r.kind === "share" && r.member === filter)
            : tab === "Market"
              ? p.market_id === filter
              : tab === "History"
                ? p.strategy_id === filter
                : true,
    )
    .filter((p) =>
      [p.body, name(p.author), p.vault_title ?? quote(p.market_id).question]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    );
  function follow(id: string) {
    return (
      id !== user && (
        <button className="ghost" onClick={() => run("follow", { id })}>
          {member(id).following ? (
            <>
              <Check size={14} /> Following
            </>
          ) : (
            "+ Follow"
          )}
        </button>
      )
    );
  }
  function trader(id: string) {
    return (
      <button className="bare" onClick={() => view("Profile", id)}>
        <Avatar person={member(id)} />
        {name(id)}
      </button>
    );
  }
  function positionPicker() {

    const query = positionSearch.trim().toLowerCase();
    const paper = openLots.map((l) => {
      const p = post(l.post),
        m = quote(p.market_id);
      const direction = l.trade_side ?? p.side;
      const mark = direction === "YES" ? m.yes : 100 - m.yes;
      const origin = l.subscription ? "Copied" : l.trade_side ? "Independent" : strat(p.strategy_id).title;
      const pnl = (mark - l.entry) * l.qty - l.fee;
      return { snapshot: false, id: l.id, marketId: m.id, title: m.question, topic: m.topic, qty: l.qty, entry: l.entry,
        direction, mark, origin: "Simulation · " + origin, pnl };
    });
    const rows = [...portfolioRows, ...paper];
    const matches = rows.filter((row) =>
      [row.title, row.topic, row.marketId, row.direction, row.origin].join(" ").toLowerCase().includes(query),
    );
    const selected = rows.find((row) => row.id === shared);
    return (
      <section className="bw-position-picker">
        {portfolio.failed ? <small role="alert">Portfolio unavailable. Retrying…</small>
          : portfolio.loading && <small role="status">Loading Portfolio…</small>}
        {missingPosition && !pickingPosition && (
          <button type="button" onClick={() => { attach(""); setPickingPosition(true); }}>
            Position unavailable. Choose another position
          </button>
        )}
        {selected && (
          <div className="row">
            <small>Open position</small>
            <button
              type="button"
              onClick={() => {
                setPickingPosition(!pickingPosition);
                setPositionSearch("");
              }}
            >
              {pickingPosition ? "Keep selection" : "Change position"}
            </button>
          </div>
        )}
        {pickingPosition && (
          <>
            <input
              aria-label="Search open positions"
              placeholder="Search your positions…"
              type="search"
              value={positionSearch}
              onChange={(e) => setPositionSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
            />
            {!matches.length && !portfolio.loading && <small>{query ? "No open positions match your search." : "No open positions to share."}</small>}
          </>
        )}
        <div className="bw-position-list">
          {(pickingPosition ? matches : selected ? [selected] : []).map(
            ({ id, marketId, title, topic, qty, entry, direction, mark, origin, pnl }) => {
              const details = (
                <>
                  <small>
                    {origin}{topic && " · " + topic}
                  </small>
                  <strong>{title}</strong>
                  <span className="row">
                    <span>
                      <b className={direction}>
                        {qty} {direction}
                      </b>{" "}
                      · {Number(entry.toFixed(4))}¢ → {mark == null ? "—" : Number(mark.toFixed(4)) + "¢"}
                    </span>
                    <b className={pnl == null ? "" : pnl >= 0 ? "YES" : "NO"}>P&L {pnl == null ? "—" : money(pnl)}</b>
                  </span>
                </>
              );
              return pickingPosition ? (
                <button
                  type="button"
                  key={id}
                  aria-pressed={shared === id}
                  onClick={() => {
                    select(marketId);
                    shareIntent.current = crypto.randomUUID();
                    choose(direction);
                    attach(id);
                    setPickingPosition(false);
                    fail("");
                  }}
                >
                  {details}
                </button>
              ) : (
                <div key={id} className="bw-holding">
                  {details}
                </div>
              );
            },
          )}
        </div>
        {selected && !pickingPosition && (
          <small>{selected.snapshot
            ? "Shares a snapshot and a public link to your Devnet position."
            : "P&L updates until you close this position."} Sharing places no order.</small>
        )}
      </section>
    );
  }
  function positions(mid: string) {
    return lots
      .filter((l) => post(l.post).market_id === mid && l.exit_price === null)
      .map((l) => ({ ...l, side: l.trade_side ?? post(l.post).side }));
  }
  function held(mid: string) {
    const rows = positions(mid);
    return (["YES", "NO"] as const)
      .map((side) => {
        const qty = rows.filter((l) => l.side === side).reduce((a, l) => a + l.qty, 0);
        return qty ? "Holding " + qty + " " + side : "";
      })
      .filter(Boolean)
      .join(" · ");
  }
  const withdrawal = subscriptions.find((s) => s.id === target);
  function copyWallet() {
    if (!data) return null;
    return (
      <MyCopies
        data={data}
        run={run}
        initialLead={studioPage ? "" : filter}
        withdraw={(id) => show("Withdraw copy funds", id)}
        share={(lot) => {
          const p = post(lot.post);
          show("New post");
          select(p.market_id);
          choose(p.side);
          attach(lot.id);
        }}
        find={() => {
          if (studioPage) router.push("/#copy-trade");
          else view("Copy trade");
        }}
      />
    );
  }
  function profile(id: string) {
    return (
      <ProfileCard
        person={member(id)}
        posts={posts.filter((p) => !p.archived_at && p.author === id).length}
        strategies={strategies.filter((s) => s.creator === id).length}
      >
        {id === user ? (
          <button className="primary" onClick={() => show("Edit profile")}>
            Edit profile
          </button>
        ) : (
          follow(id)
        )}
      </ProfileCard>
    );
  }
  const profileButton = (
    <button type="button" className="studio-profile" aria-haspopup="dialog"
      title={name(user)} onClick={() => show("Edit profile")}>
      <Avatar person={member(user)} />
      Profile
    </button>
  );
  function card(id: string, preview = false) {
    const s = strat(id),
      history = posts.filter((p) => p.strategy_id === id && p.signal && p.entry !== null);
    if (!preview && s.lead_address) {
      const plan=data!.studioPlans.find(p=>p.creator===s.creator);
      return <article key={id}>
        <div className="row">{trader(s.creator)}{follow(s.creator)}</div>
        <div className="row">
          <small>{s.chain_copiers} {s.chain_copiers===1?"copier":"copiers"} · Copy Trade</small>
          <button className="primary" onClick={()=>show("Trader overview",id)}>
            <Copy size={15}/>{plan?"Manage copy":"Copy trade"}
          </button>
        </div>
      </article>;
    }
    if (preview && s.lead_address)
      return (
        <LeadOverview
          key={id}
          address={auth.address}
          lead={s.lead_address}
          person={member(s.creator)}
          canCopy={!data!.isLead && user !== s.creator && s.status === "active"}
          isLead={data!.isLead}
          plan={data!.studioPlans.find(p=>p.creator===s.creator)}
          busy={busy}
          error={error}
          activate={({cap_cents,ratio_pct,...limits})=>run("activateStudioCopy",{id,cap:cap_cents,ratio:ratio_pct,...limits})}
          stop={()=>run("stopStudioCopy",{id:s.creator})}
          close={() => dialog.current?.close()}
        />
      );
    const closed = history.filter((p) => p.exit_price !== null);
    const net = (p: Post) => ((p.exit_price ?? price(p)) - p.entry!) * p.qty - Number(p.fee_cents);
    const pnl = history.reduce((sum, p) => sum + net(p), 0);
    const realized = closed.reduce((sum, p) => sum + net(p), 0);
    const stats = (
      <div className="copy-stats">
        <div>
          <small>Total P&amp;L</small>
          <strong className={pnl < 0 ? "NO" : "YES"}>{history.length ? money(pnl) : "—"}</strong>
        </div>
        <div>
          <small>Win rate</small>
          <strong>
            {closed.length
              ? Math.round((100 * closed.filter((p) => net(p) > 0).length) / closed.length) + "%"
              : "—"}
          </strong>
        </div>
        <div>
          <small>Copiers</small>
          <strong>{s.copier_count}</strong>
        </div>
      </div>
    );
    if (preview)
      return (
        <div className="lead-preview">
          <div className="row">
            <strong>{name(s.creator)}</strong>
            <button onClick={() => dialog.current?.close()}>Close</button>
          </div>
          <small>Simulation · Lead trades only</small>
          {stats}
          <div className="row">
            <small>Realized {money(realized)}</small>
            <small>Open P&amp;L {money(pnl - realized)}</small>
          </div>
          <LeadChart key={id} address={auth.address} id={id} version={s.performance_ms} />
          <h3>Trade history</h3>
          <small>
            {history.length - closed.length} open · {closed.length} closed
          </small>
          <div className="lead-trades">
            {history.map((p) => (
              <section key={p.id}>
                <small>
                  {date(p.published_ms)} · {p.exit_price === null ? "Open" : "Closed"}
                </small>
                <strong>{quote(p.market_id).question}</strong>
                <PositionResult post={p} quote={price(p)} />
              </section>
            ))}
            {!history.length && <small>No lead trades yet.</small>}
          </div>
          {active(id) && !data!.isLead && (
            <button className="primary" onClick={() => {
              dialog.current?.close();
              view("Portfolio", active(id)?.id);
            }}>Manage copy</button>
          )}
          {s.creator !== user && !data!.isLead && s.registered && s.status === "active" && !active(id) && (
            <button className="primary" onClick={() => open("Copy trader")}>
              Set up copy
            </button>
          )}
        </div>
      );
    return (
      <article key={id}>
        <div className="row">
          {trader(s.creator)}
          {follow(s.creator)}
        </div>
        <small>{s.title} · Simulation</small>
        {stats}
        <small>
          {history.length - closed.length} open · {closed.length} closed
        </small>
        <div className="row">
          <button onClick={() => show("Trader overview", id)}>Trade history</button>
          {s.creator === user || data!.isLead || !s.registered ? null : !active(id) &&
            s.status === "paused" ? (
            <small>New subscriptions paused</small>
          ) : active(id) ? (
            <button onClick={() => view("Portfolio", active(id)?.id)}>Manage</button>
          ) : (
            <button className="primary" onClick={() => show("Trader overview", id)}>
              <Copy size={15} /> Copy
            </button>
          )}
        </div>
      </article>
    );
  }
  function renderPost(p: Post) {
    const begin = (value = p.side) => {
      fail("");
      focus(p.id);
      order(value);
      open("Order");
    };
    const m = quote(p.market_id);
    const snapshot = p.vault_title;
    const lead = p.strategy_id
      ? strategies.find((s) => s.id === p.strategy_id && s.creator === p.author)
      : (strategies.find((s) => s.creator === p.author && active(s.id)) ??
        strategies.find((s) => s.creator === p.author && s.status === "active"));
    const copying = lead && active(lead.id);
    const copierCount = lead?.lead_address ? lead.chain_copiers : lead?.copier_count;
    const id = p.id,
      comments = replies.filter((r) => r.post_id === id);
    return (
      <article key={id} className="bs person-post" aria-label={"Community post by " + name(p.author)}>
        <div className="row">
          <div className="line">
            {trader(p.author)}
            <span className="community-tag">Community</span>
          </div>
          {follow(p.author)}
        </div>
        <small>
          {date(p.published_ms)} · {snapshot ? "Devnet" : m.topic} · {snapshot ? "Portfolio snapshot" : m.id.startsWith("PM-") ? "Polymarket" : p.devnet_tx ? "Solana Devnet" : "Simulation"}
        </small>
        {snapshot ? (
          <>
            <p>{p.body.slice(p.body.indexOf("\n") + 1)}</p>
            <div className="contract">
              <strong>{snapshot}</strong>
              <span>{p.body.split("\n", 1)[0]}</span>
              <a href={p.source_url} target="_blank" rel="noopener noreferrer">View position on Solana Explorer ↗</a>
            </div>
          </>
        ) : (
          <>
            <button className="post-reason" onClick={() => begin()}>
              {p.body}
            </button>
            {p.source_url && (
              <a href={p.source_url} target="_blank" rel="noopener noreferrer">
                Source ↗
              </a>
            )}
            <div className="contract">
              <button className="question" onClick={() => begin()} aria-haspopup="dialog">
                {m.question}
                <ArrowUpRight size={18} />
              </button>
              {m.snapshot_ms && <small>{m.id}</small>}
              {p.entry === null ? (
                <PositionResult post={p} quote={price(p)} />
              ) : (
                <button
                  type="button"
                  className="position-order"
                  aria-label="Trade shared position"
                  aria-haspopup="dialog"
                  onClick={() => begin()}
                >
                  <PositionResult post={p} quote={price(p)} />
                </button>
              )}
              <div className="post-quotes">
                {(["YES", "NO"] as const).map((value) => (
                  <button key={value} className={value} onClick={() => begin(value)}>
                    {value} {!m.id.startsWith("PM-") && <b>{value === "YES" ? m.yes : 100 - m.yes}¢</b>}
                  </button>
                ))}
              </div>
              {held(m.id) && <small>{held(m.id)}</small>}
            </div>
          </>
        )}
        {lead?.registered && (lead.status === "active" || copying) ? (
          <div className="row post-copy">
            <button className="bare" onClick={() => show("Trader overview", lead.id, true)}>
              <Users size={15} />
              {copierCount} {copierCount === 1 ? "copier" : "copiers"} · History ↗
            </button>
            <button
              className="primary"
              aria-haspopup="dialog"
              title={"View " + name(p.author) + " performance"}
              onClick={() => show("Trader overview", lead.id, true)}
            >
              <Copy size={15} />
              {data!.studioPlans.some(p=>p.creator===lead.creator) ? "Copy active" : "Copy trade"}
            </button>
          </div>
        ) : (
          p.strategy_id && (
            <button className="bare" onClick={() => view("History", p.strategy_id)}>
              {strat(p.strategy_id).title} ↗
            </button>
          )
        )}
        <div className="row actions">
          <div className="line">
            {(
              [
                ["like", Heart],
                ["share", Repeat2],
                ["save", Bookmark],
              ] as const
            ).map(([kind, Icon]) => {
              const rs = reactions.filter((r) => r.post === id && r.kind === kind);
              return (
                <button
                  key={kind}
                  title={kind}
                  aria-label={kind}
                  aria-pressed={rs.some((r) => r.member === user)}
                  onClick={() => run("react", { id, kind })}
                >
                  <Icon size={17} />
                  {kind !== "save" && rs.length}
                </button>
              );
            })}
            <button onClick={() => show("Discussion", id)}>
              <MessageCircle size={17} />
              {comments.length}
            </button>
          </div>
          {user !== p.author && <button onClick={() => run("react", { id, kind: "report" })}>Hide</button>}
        </div>
        {comments.length > 0 && (
          <p className="reply">
            <b>{name(comments.at(-1)!.author)}</b> {comments.at(-1)!.body}
          </p>
        )}
      </article>
    );
  }
  const visible = filtered || tab !== "Explore" ? [] : matched.slice(0, limit + extra);
  const mixed: ReactNode[] = [];
  let cursor = 0;
  children.forEach((child, i) => {
    if (i % 3 === 1 && cursor < visible.length) mixed.push(renderPost(visible[cursor++]));
    mixed.push(child);
  });
  for (const p of visible.slice(cursor)) mixed.push(renderPost(p));
  return (
    <div className="feed-posts">
      {refreshFailed && <small role="status">Refresh failed. Showing last known prices. Retrying…</small>}
      {studioPage ? (
        <DevnetStudio
          key={auth.address + (data.isLead ? ":lead" : ":follower")}
          profileButton={profileButton}
          community={data}
          stopCopy={(id) => run("stopCopyTrader", { id })}
          leaveLead={()=>run("studioCopyStatus",{enabled:false})}
          findTraders={()=>router.push("/#copy-trade")}
          changingCopy={busy}
          copyError={error}
          address={auth.address}
          isLead={data.isLead}
          register={() => show("Register as lead trader")}
        />
      ) : (
        <>
          <div className="bs toolbar">
            <div className="row">
              <div className="line">
                <button className="bw-me" aria-label="My profile" onClick={() => view("Profile", user)}>
                  <Avatar person={member(user)} />
                </button>
                <button className="bare" onClick={() => show("New post")}>
                  Share a prediction…
                </button>
              </div>
              <button className="primary" onClick={() => show("New post")}>
                <Plus size={17} /> Post
              </button>
            </div>
            <div className="line tools">
              {data.isLead ? (
                <button className="copy-launch" onClick={() => view("My trades")}>
                  My trades
                </button>
              ) : (
                <button className="copy-launch" onClick={() => view("Copy trade")}>
                  <Copy size={15} />
                  Copy trade {signals > 0 && "(" + signals + ")"}
                </button>
              )}
              <button aria-label="Refresh community" disabled={busy} onClick={() => run("read")}>
                <RefreshCw size={14} />
              </button>
            </div>
            {error && !box && <p role="alert">{error}</p>}
          </div>
          {tab !== "Explore" && (
            <fieldset className="bs tray" disabled={busy}>
              <div className="row">
                <h3>{tab === "Portfolio" ? "Copy trade" : tab}</h3>
                <button onClick={() => view("Explore")}>Close</button>
              </div>
              {(tab === "Copy trade" || tab === "Portfolio" || tab === "My trades") && (
                <>
                  {!data.isLead && (
                    <div className="compose-tabs">
                      <button aria-pressed={tab === "Copy trade"} onClick={() => view("Copy trade")}>
                        Find traders
                      </button>
                      <button aria-pressed={tab === "Portfolio"} onClick={() => view("Portfolio")}>
                        My copies {signals > 0 && "(" + signals + ")"}
                      </button>
                      <button aria-pressed={tab === "My trades"} onClick={() => view("My trades")}>
                        My trades
                      </button>
                    </div>
                  )}
                  {tab==="My trades" && credit}
                </>
              )}
              {tab === "Copy trade" && data.isLead ? (
                <small>Lead traders cannot copy others.</small>
              ) : tab === "Copy trade" ? (
                <>
                  <input
                    className="copy-search"
                    type="search"
                    aria-label="Search traders"
                    placeholder="Search traders by name…"
                    value={traderQuery}
                    onChange={(e) => searchTrader(e.target.value)}
                  />
                  {leaders.map((s) => card(s.id))}
                  {!leaders.length && (
                    <small>
                      {traderQuery
                        ? "No matching traders."
                        : "No other lead traders yet. Traders appear after publishing a trade."}
                    </small>
                  )}
                </>
              ) : tab === "Portfolio" ? (
                <>
                  {data.studioPlans.map(plan=>{
                    const strategy=strategies.find(s=>s.creator===plan.creator && s.lead_address);
                    return <article key={plan.creator} className="studio-copy-active">
                      <div className="row"><strong>{name(plan.creator)}</strong><b className="YES">Copy active</b></div>
                      <small>{plan.ratio_pct===null?"Fixed":plan.ratio_pct+"% of lead"} · {(plan.cap_cents/100).toFixed(2)} tUSD per trade{plan.budget_cents!=null && " · "+plan.budget_cents/100+" tUSD total"}{plan.max_open && " · "+plan.max_open+" open max"}{plan.gap_cents!=null && " · +"+plan.gap_cents+"¢ max"}{plan.copy_side && " · "+plan.copy_side+" only"}</small>
                      {plan.pending.length===0 && <small>Waiting for new lead positions</small>}
                      <div className="row">
                        <button onClick={()=>strategy ? show("Trader overview",strategy.id) : run("stopStudioCopy",{id:plan.creator})}>{strategy?"Manage copy":"Stop copy"}</button>
                        {plan.pending.length>0 && strategy && <button className="primary" onClick={()=>show("Trader overview",strategy.id)}>Review new trades ({plan.pending.length})</button>}
                      </div>
                    </article>
                  })}
                  {(!data.studioPlans.length || subscriptions.length>0) && copyWallet()}
                </>
              ) : tab === "My trades" ? (
                <>
                  <article>
                    <h2>My trades</h2>
                    {!lots.some((l) => !l.subscription) && <p>No direct trades yet.</p>}
                    {lots
                      .filter((l) => !l.subscription)
                      .map((l) => {
                        const p = post(l.post),
                          actual = l.trade_side ?? p.side,
                          exit = l.exit_price ?? price({ ...p, side: actual });
                        return (
                          <div className="item" key={l.id}>
                            {quote(p.market_id).question}
                            <small>
                              {!l.trade_side ? "Own" : "Independent"} · {l.qty} {actual} · {l.entry}¢ → {exit}
                              ¢ · Fee {money(l.fee)}{" "}
                            </small>
                            <div className="row">
                              P&amp;L {money(l.qty * (exit - l.entry) - l.fee)}
                              {l.exit_price === null ? (
                                <div className="line">
                                  <button
                                    onClick={() => {
                                      show("New post");
                                      select(p.market_id);
                                      choose(actual);
                                      attach(l.id);
                                    }}
                                  >
                                    Share position
                                  </button>
                                  <button onClick={() => run("sell", { id: l.id, price: exit })}>
                                    Close at {exit}¢
                                  </button>
                                </div>
                              ) : (
                                "Closed"
                              )}
                            </div>
                          </div>
                        );
                      })}
                  </article>
                </>
              ) : (
                <>
                  {tab === "Profile" && (
                    <>
                      {profile(filter)}
                      {strategies.filter((s) => s.creator === filter).map((s) => card(s.id))}
                    </>
                  )}
                  {tab === "Market" && <h2>{quote(filter).question}</h2>}
                  {tab === "History" && card(filter)}
                  {matched.map(renderPost)}
                  {!matched.length && <p>No matching posts.</p>}
                </>
              )}
            </fieldset>
          )}
          {mixed.length ? mixed : empty}
          {!filtered && tab === "Explore" && matched.length > visible.length && (
            <button className="feed-end" onClick={() => more(extra + 15)}>
              More community posts
            </button>
          )}
        </>
      )}
      {polyOrder && (
        <PostMarkets
          text={polyOrder.question}
          community={{
            market:toMarket(polyOrder),
            side:orderSide,
            markets:data.markets.filter(m=>m.id.startsWith("PM-") && Number(m.closes_ms)>Date.now()).map(toMarket),
          }}
          close={()=>open("")}
        />
      )}
      {box === "Order" && !polyOrder && post(target).devnet_tx && (
        <SharedOrder
          address={auth.address}
          postId={target}
          market={quote(post(target).market_id)}
          initial={orderSide}
          author={name(post(target).author)}
          own={post(target).author === user}
          close={() => open("")}
        />
      )}
      {box === "Order" && !polyOrder && !post(target).devnet_tx && (
        <CommunityOrder
          isLead={data.isLead}
          market={quote(post(target).market_id)}
          author={name(post(target).author)}
          own={post(target).author === user}
          body={post(target).body}
          initial={orderSide}
          cash={data.cash}
          positions={positions(post(target).market_id)}
          busy={busy}
          error={error}
          refresh={() => run("read")}
          close={() => {
            open("");
            fail("");
          }}
          submit={(args) => run("buy", { id: target, ...args })}
        />
      )}
      <div className="bs dialog-host">
        <dialog ref={dialog} onClose={() => open("")}>
          {box === "Trader overview" && card(target, true)}
          {box === "Copy trader" && !data.credited ? (
            <div className="copy-intro">
              <div className="row">
                <h2>Copy trader</h2>
                <button onClick={() => dialog.current?.close()}>Cancel</button>
              </div>
              <strong>{name(strat(target).creator)}</strong>
              <small>
                Claim your one-time simulation balance to set up copying. No wallet funds will be used.
              </small>
              {credit}
              {error && <p role="alert">{error}</p>}
            </div>
          ) : (
            box === "Copy trader" && (
              <CopySettings
                person={member(strat(target).creator)}
                cash={data.cash}
                busy={busy}
                error={error}
                close={() => dialog.current?.close()}
                submit={(values) => run("subscribe", { ...values, id: target })}
              />
            )
          )}
          {box && box !== "Order" && box !== "Trader overview" && box !== "Copy trader" && (
            <form
              key={box}
              onSubmit={(e) => {
                e.preventDefault();
                if (box === "Register as lead trader") {
                  void run("registerLead", { confirm: true });
                  return;
                }
                if (box === "Withdraw copy funds" && withdrawal) {
                  void run("withdraw", {
                    id: target,
                    gross: +withdrawal.gross,
                    leadFee: +withdrawal.lead_fee,
                    previous: +withdrawal.withdrawn,
                  });
                  return;
                }
                if (box === "New post") {
                  if (!market || !side || pickingPosition) return;
                  const v = new FormData(e.currentTarget);
                  if (sharingPortfolio) {
                    if (!missingPosition) void run("portfolioShare", {
                      position: shared.slice("devnet:".length), body: v.get("body"), intent: shareIntent.current,
                    });
                    return;
                  }
                  void run("post", {
                    id: market,
                    side,
                    body: v.get("body"),
                    source: v.get("source"),
                    ...(shared ? { shareLot: shared, price: current } : {}),
                  });
                  return;
                }
                const v = Object.fromEntries(new FormData(e.currentTarget));
                const actions: Record<string, string> = {
                  "Edit profile": "profile",

                  "Change quote": "quote",
                  Discussion: "reply",
                };
                run(actions[box], {
                  ...v,
                  id: target,
                  price: Number(v.price),
                });
              }}
            >
              <div className="row">
                <h2>{box}</h2>
                <button type="button" onClick={() => dialog.current?.close()}>
                  Cancel
                </button>
              </div>
              {box === "Register as lead trader" && (
                <>
                  <strong>
                    {name(user)} · {auth.address.slice(0, 5)}…{auth.address.slice(-5)}
                  </strong>
                  <p>
                    Your lead trades will be visible to other traders. Lead traders cannot copy other traders.
                  </p>
                  <label className="lead-confirm">
                    <input type="checkbox" required />I understand and want to register this wallet.
                  </label>
                </>
              )}
              {box === "Withdraw copy funds" && withdrawal && (
                <>
                  <strong>{strat(withdrawal.strategy_id).title} · Simulated USD</strong>
                  <div className="row">
                    Principal returned <b>{money(+withdrawal.gross - +withdrawal.profit)}</b>
                  </div>
                  <div className="row">
                    Net realized profit <b>{money(+withdrawal.profit)}</b>
                  </div>
                  <div className="row">
                    Lead share ({withdrawal.trial ? 0 : 10}%) · {name(strat(withdrawal.strategy_id).creator)}{" "}
                    <b>{money(+withdrawal.lead_fee)}</b>
                  </div>
                  <div className="row item">
                    You receive <strong>{money(+withdrawal.gross - +withdrawal.lead_fee)}</strong>
                  </div>
                  <small>Moves funds to your local simulation balance. No open positions will close.</small>
                </>
              )}
              {box === "Edit profile" && (
                <ProfileFields person={member(user)} loading={photoLoading} setLoading={setPhotoLoading} />
              )}
              {box === "Change quote" && (
                <label>
                  {box === "Change quote" && <strong>{quote(target).question}</strong>}
                  YES price in cents
                  <input
                    type="number"
                    min="1"
                    max="99"
                    name="price"
                    defaultValue={target ? quote(target).yes : 50}
                    required
                  />
                </label>
              )}
              {box === "Discussion" && (
                <>
                  <p>{post(target).body}</p>
                  {replies
                    .filter((r) => r.post_id === target)
                    .map((r) => (
                      <p className="reply" key={r.id}>
                        {name(r.author)} · {r.body}
                      </p>
                    ))}
                </>
              )}
              {box === "New post" && (
                <>
                  <div className="compose-tabs" role="group" aria-label="Post type">
                    {["Opinion", "Position"].map((t) => (
                      <button
                        type="button"
                        key={t}
                        aria-pressed={intent === t}
                        onClick={() => changeIntent(t)}
                      >
                        {t === "Position" ? "Position (" + (portfolio.loading && !positionCount ? "…" : positionCount) + ")" : t}
                      </button>
                    ))}
                  </div>
                  {intent === "Position" ? (
                    positionPicker()
                  ) : (
                    <>
                      <MarketPicker
                        current={remoteMarket}
                        pick={(hit) => {
                          setRemoteMarket(hit);
                          select("");
                          choose("");
                          fail("");
                        }}
                      />
                      {market && (
                        <div className="compose-tabs" role="group" aria-label="Prediction">
                          {["YES", "NO"].map((v) => (
                            <button
                              key={v}
                              type="button"
                              className={v}
                              aria-pressed={v === side}
                              onClick={() => choose(v)}
                            >
                              {v} {v === "YES" ? yesPrice : 100 - yesPrice}¢
                            </button>
                          ))}
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
              {["Discussion", "New post"].includes(box) && (
                <label>
                  {box === "Discussion" ? "Reply" : shared ? "Position update" : "Your reasoning"}
                  <textarea
                    required
                    maxLength={500}
                    name="body"
                    placeholder={box === "Discussion" ? "Write a reply…" : "What’s behind your call?"}
                  />
                </label>
              )}
              {box === "New post" && !sharingPortfolio && (
                <details>
                  <summary>Add source</summary>
                  <input name="source" aria-label="Source URL" type="url" placeholder="https://…" />
                </details>
              )}
              {error && (
                <p role="alert">
                  {error}
                  {box === "New post" && (
                    <button type="button" disabled={busy} onClick={() => run("read")}>
                      Refresh & review
                    </button>
                  )}
                </p>
              )}
              <button
                className="primary"
                disabled={
                  busy ||
                  (box === "Edit profile" && photoLoading) ||
                  (box === "New post" && (pickingPosition || missingPosition || !side || !market))
                }
              >
                {busy
                  ? "Saving…"
                  : box === "Register as lead trader"
                    ? "Register as lead trader"
                    : box === "Edit profile"
                      ? "Save changes"
                      : box === "New post"
                        ? intent === "Position"
                          ? "Share position"
                          : "Post opinion"
                        : "Confirm"}
              </button>
            </form>
          )}
        </dialog>
      </div>
    </div>
  );
}
