import { useEffect, useRef, useState } from "react";
import BunnyMascot from "./BunnyMascot";
import UiIcon from "./UiIcon";
import { CoinLogo } from "./CatalogLogo";
import type { ChainState, EarnAsset } from "./useSurfpoolWallet";
import type { useManagedBot } from "./useManagedBot";
const assets: EarnAsset[] = ["USDC", "USDT", "WSOL"];
const fmt = (n: number) =>
  n.toLocaleString("en-US", { maximumFractionDigits: 9 });
export default function ManagedProPanel({
  bot,
  state,
  ready,
}: {
  bot: ReturnType<typeof useManagedBot>;
  state: ChainState | null;
  ready: boolean;
}) {
  const [review, setReview] = useState<"register" | "fund" | "revoke" | null>(
      null
    ),
    [consent, setConsent] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const full = bot.status?.active && bot.status.policy?.mode === "full",
    active = full && state?.earn?.mode === "pro" && !state.earn.pendingSwitch;
  const canAct = ready && bot.ready && !bot.busy;
  const available = assets.some(
    (a) => (state?.balances?.[a] ?? (a === "USDC" ? state?.usdc : 0) ?? 0) > 0
  );
  useEffect(() => {
    setConsent(false);
    if (review) dialog.current?.showModal();
    else dialog.current?.close();
  }, [review]);
  async function confirm() {
    if (!review || !consent) return;
    if (await bot.run(review)) setReview(null);
  }
  return (
    <section className="bw-managed-pro" aria-label="Bunny Pro">
      <div className={`bw-managed-hero ${active ? "active" : ""}`}>
        <span className="bunny-kicker">A LITTLE HELP. ALL YOUR BALANCE.</span>
        <BunnyMascot mood={bot.busy ? "busy" : active ? "scanning" : "idle"} />
        <h2>{active ? "Bunny is on it." : "One tap. Full Pro."}</h2>
        <p>
          {active
            ? "Your supported funds are working in your smart wallet."
            : "Let Bunny manage all your USDC, USDT and wSOL. No limits to configure."}
        </p>
        <span className="bw-managed-badge">
          <span className={`bw-dot ${bot.ready ? "" : "offline"}`} />
          {!bot.ready
            ? "Bot unavailable"
            : active
            ? "Pro active · Scans every 10s"
            : state?.earn?.pendingSwitch
            ? "Permission change pending"
            : "Ready when you are"}
        </span>
      </div>
      {active ? (
        <>
          <button
            className="bw-primary bw-full"
            disabled={!canAct || !available}
            onClick={() => setReview("fund")}
          >
            <UiIcon name="received" />
            Add all available funds
          </button>
          <p className="bw-helper">
            New tokens received in your personal wallet need your approval to
            move into Pro.
          </p>
          <button
            className="bw-secondary bw-full"
            disabled={!canAct}
            onClick={() => setReview("revoke")}
          >
            Turn off Pro
          </button>
        </>
      ) : (
        <>
          <button
            className="bw-primary bw-full"
            disabled={!canAct}
            onClick={() => setReview("register")}
          >
            {bot.busy
              ? "Enabling Pro…"
              : state?.earn?.pendingSwitch || state?.earn?.mode === "pro"
              ? "Finish enabling Pro"
              : "Enable Pro"}
          </button>
          {state?.earn?.mode === "pro" && (
            <button
              className="bw-text-button bw-full"
              disabled={!canAct}
              onClick={() => setReview("revoke")}
            >
              Turn off Pro
            </button>
          )}
        </>
      )}
      <p className="bw-managed-feedback" role="status">
        {bot.busy
          ? "Confirming on Surfpool…"
          : bot.error ||
            bot.status?.error ||
            bot.message ||
            (active
              ? bot.status?.reason
              : "Approve once in this wallet. Bunny handles the rest.")}
      </p>
      <div className="bw-managed-assets">
        {assets.map((a) => (
          <div key={a}>
            <CoinLogo id={a.toLowerCase() as "usdc" | "usdt" | "wsol"} />
            <span>
              <strong>{a === "WSOL" ? "wSOL" : a}</strong>
              <small>
                {active
                  ? `${fmt(state?.positions?.[a]?.assets || 0)} in Earn`
                  : "Full available balance"}
              </small>
            </span>
            <UiIcon name="check" />
          </div>
        ))}
      </div>
      <p className="bw-helper bw-managed-note">
        <UiIcon name="wallet" />
        Network fees paid in Choose when signing.
      </p>
      <details className="bw-position-details">
        <summary>What Pro can do</summary>
        <p className="bw-helper">
          Performance fees apply to profit according to the selected protocol’s
          on-chain Pro fee.
        </p>
        <p className="bw-helper">
          Bunny becomes agent for your entire smart wallet and deposits its full
          supported balances. Existing supported positions keep their protocol;
          new positions use Jupiter. No automatic swaps or rebalancing.
        </p>
        <p className="bw-helper">
          Turning off Pro needs your request and the bot’s confirmation. You can
          still withdraw as the wallet owner.
        </p>
      </details>
      <dialog
        ref={dialog}
        className="bw-dialog bw-pro-review"
        aria-labelledby="bw-pro-review-title"
        onCancel={(e) => {
          if (bot.busy) e.preventDefault();
          else setReview(null);
        }}
        onClose={() => setReview(null)}
      >
        <div className="bw-modal-head">
          <span className="bw-modal-context">
            Surfpool local ·{" "}
            {review === "revoke" ? "Owner control" : "Bunny Pro"}
          </span>
          <button
            className="bw-icon-button"
            aria-label="Close Pro review"
            disabled={bot.busy}
            onClick={() => setReview(null)}
          >
            <UiIcon name="close" />
          </button>
        </div>
        <h2 id="bw-pro-review-title">
          {review === "revoke"
            ? "Turn off Pro?"
            : review === "fund"
            ? "Add all funds?"
            : "Enable Pro?"}
        </h2>
        <p className="bw-helper">
          {review === "revoke"
            ? "Return control to you. Earn positions stay invested and can be withdrawn in Simple."
            : "Bunny will manage the full balances below in your smart wallet."}
        </p>
        {review !== "revoke" && (
          <dl className="bw-metrics">
            {assets.map((a) => (
              <div key={a}>
                <dt>{a === "WSOL" ? "wSOL" : a}</dt>
                <dd>
                  {fmt(
                    state?.balances?.[a] ??
                      (a === "USDC" ? state?.usdc : 0) ??
                      0
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <p className="bw-helper">
          {review === "register"
            ? "Bot access covers your entire smart wallet, with no deposit limit. Your keys stay here."
            : review === "fund"
            ? "These funds will be managed by Bunny under your existing Pro access."
            : "The bot must confirm your request to return control."}
        </p>
        <p className="bw-helper">
          Review permissions and fees in the signing window for each step.
        </p>
        <label className="bw-managed-consent">
          <input
            type="checkbox"
            checked={consent}
            disabled={bot.busy}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>
            {review === "revoke"
              ? "I approve turning off Pro."
              : "I approve full-balance management."}
          </span>
        </label>
        <p className="bw-field-error" role="alert">
          {bot.error}
        </p>
        <button
          className="bw-primary bw-full"
          disabled={!consent || !canAct}
          onClick={confirm}
        >
          {bot.busy
            ? review === "register"
              ? "Enabling Pro…"
              : review === "revoke"
              ? "Turning off…"
              : "Adding funds…"
            : review === "revoke"
            ? "Turn off Pro"
            : review === "fund"
            ? "Add all funds"
            : "Enable Pro"}
        </button>
      </dialog>
    </section>
  );
}
