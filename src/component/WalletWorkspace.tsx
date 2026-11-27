import PreviewApprovalHost from "../approval/preview";

import SwapPanel from "./SwapPanel";
import type { SpendPreview } from "../security/spend";
import { useWalletWorkspace } from "./useWalletWorkspace";
import { selectNetwork } from "../redux/slices/chainSlice";
import { explorerTransaction } from "../networks/catalog";
import { assetHoldings, spendableAsset } from "../functions/assetHoldings";
import { useManagedBot } from "./useManagedBot";
import BunnyMascot from "./BunnyMascot";
import ManagedProPanel from "./ManagedProPanel";
import { useEffect, useRef, useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { useDispatch } from "react-redux";
import { changePage } from "../redux/slices/pageSlice";
import { type EarnAsset } from "./useSurfpoolWallet";
import UiIcon from "./UiIcon";
import { CoinLogo } from "./CatalogLogo";
import { COINS, PROTOCOL_BY_ID, type ProtocolId } from "../data/walletCatalog";
import EarnPanel, { ProtocolMark, feeLabel } from "./EarnPanel";
import "./styles/SurfpoolExtension.css";

type Mode = "assets" | "earn" | "activity" | "swap";
const fmt = (value: number | undefined, digits = 6) =>
  value === undefined
    ? "—"
    : value.toLocaleString("en-US", {
        maximumFractionDigits: digits,
        minimumFractionDigits: 2,
      });
const short = (s: string) => `${s.slice(0, 6)}…${s.slice(-4)}`;
function TokenMark({ asset }: { asset: "SOL" | "USDC" | "USDT" | "WSOL" }) {
  return (
    <CoinLogo id={asset.toLowerCase() as "sol" | "usdc" | "usdt" | "wsol"} />
  );
}
export default function WalletWorkspace({ mode = "assets" }: { mode?: Mode }) {
  const dispatch = useDispatch();
  const {
    wallet,
    state,
    activities,
    activityLoading,
    busy,
    phase,
    online,
    notice,
    updated,
    execute,
    reload,
    setNotice,
    network,
    prepareSend,
  } = useWalletWorkspace(mode === "activity");
  const bot = useManagedBot(
    mode === "earn" && network.capabilities.earn ? state?.owner : undefined,
    wallet?.id,
    execute,
    reload
  );
  const [panel, setPanel] = useState<
      "" | "receive" | "send" | "fund" | "deposit" | "withdraw"
    >(""),
    [amount, setAmount] = useState(""),
    [asset, setAsset] = useState<"SOL" | "USDC" | "USDT" | "WSOL">(
      network.assets[0] || "SOL"
    ),
    [to, setTo] = useState(""),
    [review, setReview] = useState(false),
    [days, setDays] = useState("1");
  const [sendFunding, setSendFunding] = useState<SpendPreview | null>(null),
    [previewBusy, setPreviewBusy] = useState(false);
  const previewRequest = useRef(0);
  const [earnAsset, setEarnAsset] = useState<EarnAsset>("USDC"),
    [protocol, setProtocol] = useState<ProtocolId>("jupiter");
  useEffect(() => {
    const active = state?.positions?.[earnAsset]?.protocol;
    if (active) setProtocol(active);
  }, [state?.owner, earnAsset, state?.positions?.[earnAsset]?.protocol]);
  const selectedPosition =
    state?.positions?.[earnAsset] ?? (earnAsset === "USDC" ? state : null);
  const walletView = useRef<HTMLElement>(null);
  useEffect(() => {
    walletView.current?.scrollTo({ top: 0 });
  }, [mode]);
  const dialog = useRef<HTMLDialogElement>(null);
  const primaryInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (panel) {
      dialog.current?.showModal();
      primaryInput.current?.focus();
    } else dialog.current?.close();
  }, [panel]);
  useEffect(() => {
    previewRequest.current++;
    setSendFunding(null);
    setPreviewBusy(false);
    setPanel("");
    setReview(false);
  }, [wallet]);
  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice({ kind: "info", text: "Copied." });
    } catch {
      setNotice({
        kind: "error",
        text: "Select the address or signature and copy it manually.",
      });
    }
  }
  function open(next: typeof panel) {
    previewRequest.current++;
    setSendFunding(null);
    setPreviewBusy(false);
    setPanel(next);
    setReview(false);
    setAmount("");
    setTo("");
    setNotice(null);
  }
  function cancelPanel() {
    previewRequest.current++;
    setPreviewBusy(false);
    setSendFunding(null);
    setPanel("");
    setReview(false);
  }
  const transactionAsset = panel === "send" ? asset : earnAsset;
  const decimals =
    transactionAsset === "SOL" || transactionAsset === "WSOL" ? 9 : 6;
  const validAmount =
    new RegExp(`^\\d+(\\.\\d{1,${decimals}})?$`).test(amount) &&
    Number(amount) > 0 &&
    Number.isFinite(Number(amount));
  const effectiveFee =
    state?.earn?.mode === "simple"
      ? state.earn.fees[protocol]?.simpleBps
      : state?.earn?.fees[protocol]?.proBps;
  const balance =
    panel === "withdraw"
      ? Math.max(
          0,
          (selectedPosition?.assets || 0) -
            (Math.max(
              0,
              (selectedPosition?.assets || 0) -
                (selectedPosition?.principal || 0)
            ) *
              (effectiveFee ?? 0)) /
              10000
        )
      : panel === "send"
      ? asset === "SOL"
        ? Math.max(
            0,
            (state?.sol || 0) - (network.id === "surfpool" ? 0 : 0.000005)
          )
        : spendableAsset(state, asset)
      : panel === "deposit"
      ? (state?.balances?.[earnAsset] ??
          (earnAsset === "USDC" ? state?.usdc : 0)) ||
        0
      : asset === "SOL"
      ? state?.sol || 0
      : state?.balances?.[asset] ?? (asset === "USDC" ? state?.usdc || 0 : 0);
  let addressError = "";
  if (panel === "send" && to) {
    try {
      const p = new PublicKey(to);
      if (!PublicKey.isOnCurve(p.toBytes()))
        addressError = "Use a wallet address, not a program address.";
      else if (to === state?.owner)
        addressError = "Choose a different receiving wallet.";
    } catch {
      addressError = "Enter a valid Solana address.";
    }
  }
  const amountError =
    amount && !validAmount
      ? "Enter a positive amount with valid token decimals."
      : validAmount && Number(amount) > balance
      ? "Not enough spendable balance after Earn fees."
      : "";
  const ready = !!state && online && !busy;
  const usdcHolding = assetHoldings(state, "USDC");
  const quoteAsset = network.id === "surfpool" ? "USDC" : "SOL",
    quoteBalance = quoteAsset === "SOL" ? state?.sol : usdcHolding?.total;
  const owner = state?.owner || wallet?.publicKey;
  const switchToSurfpool = () => dispatch(selectNetwork("surfpool"));
  const capability = (kind: "Earn" | "Swap") => (
    <section className="bw-capability-card">
      <span className="bw-capability-icon">
        <UiIcon name={kind === "Earn" ? "earn" : "swap"} />
      </span>
      <h2>
        {kind} isn't enabled on {network.label}
      </h2>
      <p>
        Switch to Surfpool to try{" "}
        {kind === "Earn" ? "deposits, withdrawals and Pro" : "token swaps"}.
      </p>
      <button
        className="bw-secondary bw-full"
        disabled={busy}
        onClick={switchToSurfpool}
      >
        Switch to Surfpool
      </button>
    </section>
  );
  const investedTokens = (["USDC", "USDT", "WSOL"] as const).filter(
    (a) => (assetHoldings(state, a)?.earn || 0) > 0
  );
  async function confirm() {
    if (!validAmount || amountError || addressError) return;
    const action = panel;
    if (action !== "send" && action !== "deposit" && action !== "withdraw")
      return;
    if (
      await execute(action, {
        amount,
        asset: transactionAsset,
        protocol,
        to,
        ...(action === "send" ? { spendQuoteId: sendFunding?.id } : {}),
      })
    )
      setPanel("");
  }
  async function prepareReview() {
    if (
      !validAmount ||
      amountError ||
      (panel === "send" && (!to || addressError))
    )
      return;
    if (panel !== "send") {
      setReview(true);
      return;
    }
    if (!state || previewBusy) return;
    const request = ++previewRequest.current;
    setPreviewBusy(true);
    setNotice(null);
    try {
      const funding: SpendPreview = await prepareSend(to, amount, asset);
      if (request === previewRequest.current) {
        setSendFunding(funding);
        setReview(true);
      }
    } catch (e) {
      if (request === previewRequest.current)
        setNotice({
          kind: "error",
          text: e instanceof Error ? e.message : "Could not prepare payment",
        });
    } finally {
      if (request === previewRequest.current) setPreviewBusy(false);
    }
  }
  const title =
    panel === "fund"
      ? "Faucet"
      : panel === "receive"
      ? "Receive"
      : panel === "send"
      ? review
        ? "Confirm transfer"
        : "Send"
      : panel === "deposit"
      ? review
        ? "Review deposit"
        : "Deposit"
      : review
      ? "Review withdrawal"
      : "Withdraw";
  return (
    <main
      ref={walletView}
      className="bw-wallet"
      aria-label="Wallet workspace"
      data-network={network.id}
    >
      <div className="bw-account-row">
        <div className="bw-title-group">
          <h1>
            {mode === "earn"
              ? "Earn"
              : mode === "activity"
              ? "Activity"
              : mode === "swap"
              ? "Swap"
              : wallet?.name || "Bunny Wallet"}
          </h1>
          <span className="bw-network-status">
            <span className={online ? "bw-dot" : "bw-dot offline"} />
            <span className="bw-sr-only">
              {online
                ? "Connected"
                : notice?.kind === "error" || state
                ? "Offline"
                : "Connecting"}
            </span>
          </span>
        </div>
        <button
          className="bw-icon-button"
          aria-label="Refresh wallet balance"
          title={
            updated
              ? `Updated ${updated.toLocaleTimeString()}`
              : "Refresh balance"
          }
          disabled={busy}
          onClick={reload}
        >
          <UiIcon name="refresh" />
        </button>
      </div>
      <PreviewApprovalHost />
      {mode === "assets" && (
        <>
          <section className="bw-balance-card">
            <div className="bw-balance-label">
              {quoteAsset} balance <span>{quoteAsset}</span>
            </div>
            <div className={`bw-big-number ${!state ? "bw-loading" : ""}`}>
              {fmt(quoteBalance, quoteAsset === "SOL" ? 6 : 2)}
            </div>
            <button
              className="bw-address"
              disabled={!owner}
              onClick={() => owner && copy(owner)}
              aria-label="Copy wallet address"
            >
              <span>{owner ? short(owner) : "Loading address"}</span>
              <UiIcon name="copy" />
            </button>
            <BunnyMascot
              mood={
                busy ? "busy" : notice?.kind === "success" ? "success" : "idle"
              }
              className="bunny-balance-friend"
            />
          </section>
          <div
            className="bw-portfolio-split"
            aria-label={`${quoteAsset} balance breakdown`}
          >
            <div>
              <span>Available to use</span>
              <strong>
                {fmt(
                  state
                    ? quoteAsset === "SOL"
                      ? state.sol
                      : spendableAsset(state, "USDC")
                    : undefined
                )}{" "}
                <small>{quoteAsset}</small>
              </strong>
            </div>
            {network.capabilities.earn ? (
              <div>
                <span>In Earn</span>
                <strong>
                  {fmt(usdcHolding?.earn)} <small>USDC</small>
                </strong>
              </div>
            ) : (
              <div>
                <span>Network fees</span>
                <strong>SOL</strong>
              </div>
            )}
            {!!usdcHolding?.smartWallet && (
              <div>
                <span>In smart wallet</span>
                <strong>
                  {fmt(usdcHolding.smartWallet)} <small>USDC</small>
                </strong>
              </div>
            )}
          </div>
          <div className="bw-quick-actions">
            <button
              disabled={!ready || !network.capabilities.send}
              title={
                network.capabilities.send
                  ? "Send"
                  : "Transfers are not enabled on this network"
              }
              onClick={() => open("send")}
            >
              <span>
                <UiIcon name="sent" />
              </span>
              Send
            </button>
            <button disabled={!owner} onClick={() => open("receive")}>
              <span>
                <UiIcon name="received" />
              </span>
              Receive
            </button>
            <button
              disabled={!ready || !network.capabilities.faucet}
              title={
                network.capabilities.faucet
                  ? "Request test funds"
                  : "Faucet is only available on test networks"
              }
              onClick={() => open("fund")}
            >
              <span>
                <UiIcon name="faucet" />
              </span>
              Faucet
            </button>
          </div>
          <div className="bw-section-heading">
            <h2>Assets</h2>
          </div>
          <div className="bw-asset-list">
            {network.assets.map((symbol) => {
              const holding =
                  symbol === "SOL" ? undefined : assetHoldings(state, symbol),
                label = symbol === "WSOL" ? "wSOL" : symbol,
                total = symbol === "SOL" ? state?.sol : holding?.total;
              return (
                <details className="bw-asset-holding" key={symbol}>
                  <summary
                    className="bw-asset-row"
                    aria-label={`${label} total assets ${fmt(total)}`}
                  >
                    <TokenMark asset={symbol} />
                    <div>
                      <strong>{label}</strong>
                      <span>
                        {COINS[symbol.toLowerCase() as keyof typeof COINS].name}
                      </span>
                    </div>
                    <div className="bw-asset-value">
                      <strong>{fmt(total)}</strong>
                      {!!holding?.earn && (
                        <span>{fmt(holding.earn)} in Earn</span>
                      )}
                    </div>
                    <UiIcon name="chevron" />
                  </summary>
                  <dl className="bw-holding-details">
                    <div>
                      <dt>Available to use</dt>
                      <dd>
                        {fmt(
                          symbol === "SOL"
                            ? state?.sol
                            : spendableAsset(state, symbol)
                        )}{" "}
                        {label}
                      </dd>
                    </div>
                    {holding && (
                      <>
                        <div>
                          <dt>In wallet</dt>
                          <dd>
                            {fmt(holding.available)} {label}
                          </dd>
                        </div>
                        <div>
                          <dt>In smart wallet</dt>
                          <dd>
                            {fmt(holding.smartWallet)} {label}
                          </dd>
                        </div>
                        <div>
                          <dt>In Earn</dt>
                          <dd>
                            {fmt(holding.earn)} {label}
                          </dd>
                        </div>
                        <div>
                          <dt>Earn principal</dt>
                          <dd>
                            {fmt(holding.principal)} {label}
                          </dd>
                        </div>
                        <div>
                          <dt>Unrealized Earn return</dt>
                          <dd
                            className={
                              holding.unrealizedProfit > 0
                                ? "bw-positive"
                                : holding.unrealizedProfit < 0
                                ? "bw-negative"
                                : ""
                            }
                          >
                            {holding.unrealizedProfit > 0 ? "+" : ""}
                            {fmt(holding.unrealizedProfit)} {label}
                          </dd>
                        </div>
                      </>
                    )}
                    <div className="bw-holding-total">
                      <dt>Total owned</dt>
                      <dd>
                        {fmt(total)} {label}
                      </dd>
                    </div>
                  </dl>
                </details>
              );
            })}
          </div>
          {network.capabilities.earn && (
            <p className="bw-portfolio-note">
              Earn funds are released automatically when you send or swap. Total
              value is before any Earn exit fee.
            </p>
          )}
          <button
            className="bw-earn-link"
            onClick={() => dispatch(changePage("earn-page"))}
          >
            <span className="bw-earn-icon">
              <UiIcon name="earn" />
            </span>
            <strong>Earn</strong>
            <span className="bw-earn-link-value">
              {investedTokens.length
                ? investedTokens.length === 1
                  ? `${fmt(assetHoldings(state, investedTokens[0])?.earn)} ${
                      investedTokens[0] === "WSOL" ? "wSOL" : investedTokens[0]
                    }`
                  : `${investedTokens.length} earning assets`
                : "Explore Earn"}
            </span>
            <UiIcon name="right" />
          </button>
        </>
      )}
      {mode === "earn" && !network.capabilities.earn && capability("Earn")}
      {mode === "earn" && network.capabilities.earn && (
        <EarnPanel
          proContent={<ManagedProPanel bot={bot} state={state} ready={ready} />}
          key={`earn:${state?.owner || wallet?.name}`}
          state={state}
          asset={earnAsset}
          protocol={protocol}
          onAsset={setEarnAsset}
          onProtocol={setProtocol}
          ready={ready}
          busy={busy}
          onDeposit={() => open("deposit")}
          onWithdraw={() => open("withdraw")}
          onRefresh={() => execute("refresh", { asset: earnAsset, protocol })}
          tools={
            <details className="bw-dev-tools">
              <summary>Test tools</summary>
              <p>Simulated time only. Not a yield forecast.</p>
              <label htmlFor="bw-days">Days</label>
              <div className="bw-two-buttons">
                <select
                  id="bw-days"
                  disabled={busy}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                >
                  <option>1</option>
                  <option>7</option>
                  <option>30</option>
                </select>
                <button
                  className="bw-secondary"
                  disabled={!ready}
                  onClick={() => execute("advance", { days: Number(days) })}
                >
                  Advance
                </button>
              </div>
              {state && (
                <p>
                  fToken: {state.shares}
                  <br />
                  Exchange rate: {state.exchangePrice}
                  <br />
                  Chain clock: {new Date(state.time * 1000).toISOString()}
                </p>
              )}
            </details>
          }
        />
      )}
      {mode === "activity" && (
        <section className="bw-activity-list">
          {!activities.length && activityLoading ? (
            <div className="bw-activity-loading" role="status">
              <span className="bw-spinner" />
              Loading activity…
            </div>
          ) : !activities.length ? (
            <div className="bw-empty">
              <UiIcon name="activity" />
              <h2>No activity yet</h2>
              {network.capabilities.faucet && (
                <button
                  className="bw-primary"
                  disabled={!ready}
                  onClick={() => open("fund")}
                >
                  Faucet
                </button>
              )}
            </div>
          ) : (
            activities.map((item) => (
              <details key={item.signature} className="bw-activity-item">
                <summary>
                  <span
                    className={`bw-history-icon ${
                      item.status === "Failed" ? "failed" : ""
                    }`}
                  >
                    <UiIcon
                      name={(item.amount || 0) < 0 ? "sent" : "received"}
                    />
                  </span>
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.status}</small>
                  </span>
                  <span className={(item.amount || 0) > 0 ? "bw-positive" : ""}>
                    {item.amount
                      ? `${item.amount > 0 ? "+" : ""}${fmt(item.amount)} ${
                          item.asset
                        }`
                      : "—"}
                  </span>
                </summary>
                <code>{item.signature}</code>
                <button
                  className="bw-text-button"
                  onClick={() => copy(item.signature)}
                >
                  <UiIcon name="copy" />
                  Copy ID
                </button>
                <p className="bw-footnote">
                  {item.fee !== undefined
                    ? `Network fee: ${item.fee} SOL · `
                    : ""}
                  Slot {item.slot}
                </p>
                {explorerTransaction(network, item.signature) && (
                  <a
                    className="bw-text-button"
                    href={explorerTransaction(network, item.signature)!}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on explorer
                  </a>
                )}
              </details>
            ))
          )}
        </section>
      )}
      {mode === "swap" && !network.capabilities.swap && capability("Swap")}
      {mode === "swap" && network.capabilities.swap && (
        <SwapPanel
          key={state?.owner || wallet?.id}
          state={state}
          ready={ready}
          busy={busy}
          onSwap={(quoteId) => execute("swap", { quoteId })}
        />
      )}
      {busy && (
        <div className="bw-notice info" role="status" aria-live="polite">
          <span className="bw-spinner" />
          {phase}…
        </div>
      )}
      {notice && (
        <div
          className={`bw-notice ${notice.kind}`}
          role={notice.kind === "error" ? "alert" : "status"}
        >
          <UiIcon
            name={
              notice.kind === "success"
                ? "check"
                : notice.kind === "error"
                ? "alert"
                : "copy"
            }
          />
          <div>
            {notice.text}
            {notice.signature && (
              <button
                className="bw-notice-tx"
                onClick={() => copy(notice.signature!)}
              >
                Tx {short(notice.signature)} <UiIcon name="copy" />
              </button>
            )}
          </div>
          <button
            className="bw-notice-dismiss"
            aria-label="Dismiss notification"
            onClick={() => setNotice(null)}
          >
            <UiIcon name="close" />
          </button>
        </div>
      )}
      <dialog
        ref={dialog}
        className="bw-dialog"
        aria-labelledby="bw-dialog-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else cancelPanel();
        }}
        onClose={cancelPanel}
      >
        <div className="bw-modal-head">
          <span className="bw-modal-context">
            {panel === "deposit" || panel === "withdraw"
              ? PROTOCOL_BY_ID[protocol].name
              : network.label}
          </span>
          <button
            className="bw-icon-button"
            disabled={busy}
            aria-label="Close dialog"
            onClick={cancelPanel}
          >
            <UiIcon name="close" />
          </button>
        </div>
        <h2 id="bw-dialog-title">{title}</h2>
        {panel === "fund" && (
          <>
            <div className="bw-faucet-grant">
              <div>
                <TokenMark asset="SOL" />
                <strong>
                  {network.id === "surfpool" ? "+5 SOL" : "+1 SOL"}
                </strong>
                <span>Network fees</span>
              </div>
              {network.id === "surfpool" && (
                <>
                  <div>
                    <TokenMark asset="USDC" />
                    <strong>+1,000 USDC</strong>
                    <span>Transfers & Earn</span>
                  </div>
                  <div>
                    <TokenMark asset="USDT" />
                    <strong>+1,000 USDT</strong>
                    <span>Earn</span>
                  </div>
                  <div>
                    <TokenMark asset="WSOL" />
                    <strong>+1 wSOL</strong>
                    <span>Earn</span>
                  </div>
                </>
              )}
            </div>
            <p className="bw-helper">
              {network.id === "surfpool"
                ? "Test funds added to your balance."
                : `Request test SOL on ${network.label}. The public faucet may be rate limited.`}
            </p>
            <button
              className="bw-primary bw-full"
              disabled={!ready}
              onClick={async () => {
                if (await execute("fund")) setPanel("");
              }}
            >
              {busy ? "Adding…" : "Claim"}
            </button>
          </>
        )}
        {panel === "receive" && (
          <>
            <div className="bw-receive-card">
              <span className="bw-receive-symbol">
                <UiIcon name="received" />
              </span>
              <code>{owner}</code>
              <span className="bw-test-pill">
                {network.label} ·{" "}
                {network.assets
                  .map((a) => (a === "WSOL" ? "wSOL" : a))
                  .join(" / ")}
              </span>
            </div>
            <button
              className="bw-primary bw-full"
              onClick={() => owner && copy(owner)}
            >
              <UiIcon name="copy" />
              Copy address
            </button>
          </>
        )}
        {(panel === "send" || panel === "deposit" || panel === "withdraw") && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!review) {
                void prepareReview();
              } else confirm();
            }}
          >
            {review ? (
              <>
                <div className="bw-transfer-total">
                  {amount}{" "}
                  <span>
                    {transactionAsset === "WSOL" ? "wSOL" : transactionAsset}
                  </span>
                </div>
                <dl className="bw-metrics">
                  {panel === "send" ? (
                    <div>
                      <dt>To</dt>
                      <dd>
                        <code>{to}</code>
                      </dd>
                    </div>
                  ) : (
                    <>
                      <div>
                        <dt>Protocol</dt>
                        <dd>{PROTOCOL_BY_ID[protocol].name}</dd>
                      </div>
                      <div>
                        <dt>Mode</dt>
                        <dd>
                          {state?.earn?.mode === "pro" ? "Pro" : "Simple"}
                        </dd>
                      </div>
                      <div>
                        <dt>Performance fee</dt>
                        <dd>{feeLabel(effectiveFee)} of profit</dd>
                      </div>
                    </>
                  )}
                  {panel === "send" &&
                    sendFunding &&
                    Number(sendFunding.fromEarn) > 0 && (
                      <>
                        <div>
                          <dt>Auto-redeem from Earn</dt>
                          <dd>
                            {sendFunding.fromEarn} {asset}
                          </dd>
                        </div>
                        <div>
                          <dt>
                            Earn fee · {sendFunding.earnFeeBps / 100}% of profit
                          </dt>
                          <dd>
                            ≈ {sendFunding.estimatedEarnFee} {asset}
                          </dd>
                        </div>
                      </>
                    )}
                  {panel === "send" &&
                    sendFunding &&
                    Number(sendFunding.fromSmartWallet) > 0 && (
                      <div>
                        <dt>From smart wallet</dt>
                        <dd>
                          {sendFunding.fromSmartWallet} {asset}
                        </dd>
                      </div>
                    )}
                  <div>
                    <dt>Network fee</dt>
                    <dd>Choose when signing</dd>
                  </div>
                </dl>
              </>
            ) : (
              <>
                {panel === "send" && (
                  <>
                    <label htmlFor="bw-recipient">Recipient</label>
                    <input
                      ref={primaryInput}
                      id="bw-recipient"
                      value={to}
                      disabled={busy || previewBusy}
                      onChange={(e) => setTo(e.target.value.trim())}
                      placeholder="Solana address"
                      autoComplete="off"
                      aria-invalid={!!addressError}
                      aria-describedby="bw-address-error"
                    />
                    <p id="bw-address-error" className="bw-field-error">
                      {addressError}
                    </p>
                    <label htmlFor="bw-asset">Asset</label>
                    <select
                      id="bw-asset"
                      value={asset}
                      disabled={busy || previewBusy}
                      onChange={(e) =>
                        setAsset(
                          e.target.value as "SOL" | "USDC" | "USDT" | "WSOL"
                        )
                      }
                    >
                      {network.assets.map((a) => (
                        <option key={a} value={a}>
                          {a === "WSOL" ? "wSOL" : a}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                {panel !== "send" && (
                  <div className="bw-deposit-destination">
                    <ProtocolMark id={protocol} />
                    <div>
                      <strong>{PROTOCOL_BY_ID[protocol].name}</strong>
                      <span>
                        {panel === "deposit"
                          ? `${
                              earnAsset === "WSOL" ? "wSOL" : earnAsset
                            } lending vault`
                          : "Back to your wallet"}
                      </span>
                    </div>
                    <span className="bw-mode-tag">
                      {state?.earn?.mode === "pro" ? "Pro" : "Simple"}
                    </span>
                  </div>
                )}
                <div
                  className={`bw-amount-entry ${
                    panel !== "send" ? "large" : ""
                  }`}
                >
                  <div className="bw-amount-label">
                    <label htmlFor="bw-amount">Amount</label>
                    <span>Available to use {fmt(balance)}</span>
                  </div>
                  <div className="bw-amount-field">
                    <input
                      ref={panel === "send" ? undefined : primaryInput}
                      id="bw-amount"
                      value={amount}
                      disabled={busy || previewBusy}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="0.00"
                      inputMode="decimal"
                      autoComplete="off"
                      aria-invalid={!!amountError}
                      aria-describedby="bw-amount-error"
                    />
                    <span>
                      {transactionAsset === "WSOL" ? "wSOL" : transactionAsset}
                    </span>
                  </div>
                  {panel === "deposit" && (
                    <div className="bw-amount-presets">
                      {[0.25, 0.5, 1].map((part) => (
                        <button
                          key={part}
                          type="button"
                          disabled={!ready}
                          onClick={() =>
                            setAmount(
                              (
                                Math.floor(balance * part * 10 ** decimals) /
                                10 ** decimals
                              )
                                .toFixed(decimals)
                                .replace(/\.?0+$/, "")
                            )
                          }
                        >
                          {part === 1 ? "Max" : `${part * 100}%`}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <p id="bw-amount-error" className="bw-field-error">
                  {amountError}
                </p>
                {panel !== "send" && (
                  <div className="bw-deposit-info">
                    <span>Performance fee</span>
                    <strong>{feeLabel(effectiveFee)} of profit</strong>
                  </div>
                )}
                {panel === "deposit" && earnAsset === "WSOL" && (
                  <p className="bw-helper">
                    Uses wrapped SOL balance. Fees are paid separately in your
                    selected token.
                  </p>
                )}
                {panel === "deposit" && !state?.smartWalletReady && (
                  <p className="bw-helper">Smart wallet setup included.</p>
                )}
              </>
            )}
            <button
              className="bw-primary bw-full"
              type="submit"
              disabled={
                !ready ||
                previewBusy ||
                !validAmount ||
                !!amountError ||
                (panel === "send" && (!to || !!addressError))
              }
            >
              {busy
                ? phase
                : previewBusy
                ? "Preparing review…"
                : !review
                ? "Review"
                : panel === "send"
                ? "Send"
                : panel === "deposit"
                ? "Deposit"
                : "Withdraw"}
            </button>
            {review && (
              <button
                type="button"
                className="bw-text-button bw-full"
                disabled={busy}
                onClick={() => setReview(false)}
              >
                Edit
              </button>
            )}
          </form>
        )}
        {busy && (
          <p className="bw-modal-progress" role="status">
            <span className="bw-spinner" />
            {phase}…
          </p>
        )}
        {notice && panel && (
          <p
            className={notice.kind === "error" ? "bw-field-error" : "bw-helper"}
            role="status"
          >
            {notice.text}
          </p>
        )}
      </dialog>
    </main>
  );
}
