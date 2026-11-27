import type { ApprovalView } from "./types";
import { unitText } from "./reviewModel";
import { requireNetwork } from "../networks/catalog";
import "./approval.css";
type Props = {
  view: ApprovalView;
  onFee: (asset: string) => void;
  onConfirm: () => void;
  onReject: () => void;
  onRefresh: () => void;
  pending?: boolean;
};
const token = (s: string) => (s === "WSOL" ? "wSOL" : s);
export default function TransactionReview({
  view: v,
  onFee,
  onConfirm,
  onReject,
  onRefresh,
  pending = false,
}: Props) {
  const r = v.review,
    working = ["OPENING", "PREPARING", "SUBMITTING"].includes(v.status),
    done = ["COMPLETE", "REJECTED", "FAILED", "UNKNOWN"].includes(v.status),
    expired = !!r.expiresAt && Date.now() >= r.expiresAt;
  return (
    <main className="approval-shell" aria-busy={working}>
      <header className="approval-header">
        <span className="approval-brand">Bunny Wallet</span>
        <span className="approval-network">
          {requireNetwork(r.networkId).label}
        </span>
      </header>
      <section className="approval-content">
        <p className="approval-eyebrow">
          {done
            ? "Transaction status"
            : r.action === "connect"
            ? "Connection request"
            : r.kind === "permission"
            ? "Signature request"
            : `Transaction request${v.step > 1 ? ` · Step ${v.step}` : ""}`}
        </p>
        <h1>
          {v.status === "COMPLETE"
            ? "Request completed"
            : v.status === "REJECTED"
            ? "Request rejected"
            : v.status === "FAILED"
            ? "Request stopped"
            : v.status === "UNKNOWN"
            ? "Confirmation pending"
            : r.title}
        </h1>
        {!done && (
          <>
            <div className="approval-amounts">
              {r.trade ? (
                <>
                  <span>You pay</span>
                  <strong>
                    {r.trade.inputAmount} {token(r.trade.inputAsset)}
                  </strong>
                  <span>You receive · estimated</span>
                  <strong>
                    {r.trade.outputAmount} {token(r.trade.outputAsset)}
                  </strong>
                </>
              ) : r.assets?.length ? (
                r.assets.map((a) => (
                  <strong key={a.asset}>
                    {a.amount} {token(a.asset)}
                  </strong>
                ))
              ) : (
                r.amounts.map((a, i) => (
                  <strong key={i}>
                    {a.amount} {token(a.asset)}
                  </strong>
                ))
              )}
            </div>
            <dl className="approval-details">
              {r.origin && (
                <div>
                  <dt>Website</dt>
                  <dd>{r.origin}</dd>
                </div>
              )}
              <div>
                <dt>From</dt>
                <dd>
                  <span>{r.walletName}</span>
                  <code>{r.owner}</code>
                </dd>
              </div>
              {r.to && (
                <div>
                  <dt>To</dt>
                  <dd>
                    <code>{r.to}</code>
                  </dd>
                </div>
              )}
              {r.protocol && (
                <div>
                  <dt>Protocol</dt>
                  <dd>
                    {r.protocol === "bank"
                      ? "Tutorial Bank"
                      : r.protocol === "save"
                      ? "Save"
                      : r.protocol === "wasabi"
                      ? "Wasabi"
                      : "Jupiter"}
                  </dd>
                </div>
              )}
              {r.trade && (
                <>
                  <div>
                    <dt>Minimum received</dt>
                    <dd>
                      {r.trade.minimumReceived} {token(r.trade.outputAsset)}
                    </dd>
                  </div>
                  <div>
                    <dt>Slippage</dt>
                    <dd>{r.trade.slippageBps / 100}%</dd>
                  </div>
                  <div>
                    <dt>Route</dt>
                    <dd>{r.trade.provider}</dd>
                  </div>
                </>
              )}
              {r.agent && (
                <div>
                  <dt>Agent</dt>
                  <dd>
                    <code>{r.agent}</code>
                  </dd>
                </div>
              )}
              {r.scope && (
                <div>
                  <dt>Permission</dt>
                  <dd>{r.scope}</dd>
                </div>
              )}
            </dl>
            {r.funding &&
              [
                r.funding.fromEarn,
                r.funding.fromSmartWallet,
                r.funding.estimatedEarnFee,
              ].some((x) => Number(x) > 0) && (
                <details className="approval-disclosure">
                  <summary>Funds released for this action</summary>
                  <dl className="approval-details">
                    {Object.entries({
                      fromEarn: r.funding.fromEarn,
                      fromSmartWallet: r.funding.fromSmartWallet,
                      estimatedEarnFee: r.funding.estimatedEarnFee,
                    })
                      .filter(([, x]) => x && Number(x) > 0)
                      .map(([k, x]) => (
                        <div key={k}>
                          <dt>
                            {k === "fromEarn"
                              ? "From Earn"
                              : k === "fromSmartWallet"
                              ? "From smart wallet"
                              : "Estimated Earn fee"}
                          </dt>
                          <dd>
                            {x}{" "}
                            {token(
                              r.funding?.asset || r.amounts[0]?.asset || ""
                            )}
                          </dd>
                        </div>
                      ))}
                  </dl>
                </details>
              )}
            {r.feeAsset !== "NONE" && (
              <section className="approval-fee">
                <div className="approval-fee-choice">
                  <label htmlFor="approval-fee-token">Pay fees with</label>
                  {r.feeChoices.length > 1 ? (
                    <select
                      id="approval-fee-token"
                      value={r.feeAsset}
                      disabled={working || pending}
                      onChange={(e) => onFee(e.target.value)}
                    >
                      {r.feeChoices.map((a) => (
                        <option key={a} value={a}>
                          {token(a)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <strong>{r.feeAsset}</strong>
                  )}
                </div>
                <div className="approval-fee-total">
                  <span>Total fee</span>
                  <strong>
                    {working && v.status !== "SUBMITTING"
                      ? "Calculating…"
                      : r.feeUnits
                      ? `${unitText(
                          r.feeUnits,
                          r.feeAsset === "WSOL" || r.feeAsset === "SOL" ? 9 : 6
                        )} ${token(r.feeAsset)}`
                      : "Unavailable"}
                  </strong>
                </div>
                <details>
                  <summary>Fee breakdown</summary>
                  <dl className="approval-details">
                    {r.networkFeeLamports && (
                      <div>
                        <dt>Network</dt>
                        <dd>{unitText(r.networkFeeLamports, 9)} SOL</dd>
                      </div>
                    )}
                    {r.rentLamports && (
                      <div>
                        <dt>Account rent</dt>
                        <dd>{unitText(r.rentLamports, 9)} SOL</dd>
                      </div>
                    )}
                    {r.feeFunding?.fromEarn &&
                      Number(r.feeFunding.fromEarn) > 0 && (
                        <div>
                          <dt>Fee from Earn</dt>
                          <dd>
                            {unitText(
                              r.feeFunding.fromEarn,
                              r.feeAsset === "WSOL" ? 9 : 6
                            )}{" "}
                            {token(r.feeAsset)}
                          </dd>
                        </div>
                      )}
                    {r.feeFunding?.maxAdditionalEarnFee &&
                      Number(r.feeFunding.maxAdditionalEarnFee) > 0 && (
                        <div>
                          <dt>Additional Earn fee cap</dt>
                          <dd>
                            {unitText(
                              r.feeFunding.maxAdditionalEarnFee,
                              r.feeAsset === "WSOL" ? 9 : 6
                            )}{" "}
                            {token(r.feeAsset)}
                          </dd>
                        </div>
                      )}
                  </dl>
                  {r.pricing && (
                    <p className="approval-muted">
                      Surfpool pricing fixture: 1 SOL = $
                      {Number(r.pricing.solUsdMicros) / 1e6}. Network fees and
                      account rent are paid by Bunny in SOL.
                    </p>
                  )}
                </details>
              </section>
            )}
            {(r.programs.length > 0 || r.message) && (
              <details className="approval-disclosure">
                <summary>
                  {r.message ? "Message to sign" : "Transaction details"}
                </summary>
                {r.message && <pre>{r.message}</pre>}
                {r.programs.map((p) => (
                  <code className="approval-program" key={p}>
                    {p}
                  </code>
                ))}
              </details>
            )}
          </>
        )}
        {v.history.length > 0 && (
          <details className="approval-history" open={done}>
            <summary>
              {v.history.length} confirmed step{v.history.length > 1 ? "s" : ""}
            </summary>
            {v.history.map((h, i) => (
              <div key={i}>
                <span>{h.title}</span>
                {h.signature && <code>{h.signature}</code>}
              </div>
            ))}
            {done && v.status !== "COMPLETE" && (
              <p>Previously confirmed steps remain on-chain.</p>
            )}
          </details>
        )}
        {v.status === "UNKNOWN" && typeof v.result?.signature === "string" && (
          <div className="approval-history">
            <p>Submitted transaction</p>
            <code>{v.result.signature}</code>
          </div>
        )}
        {v.error && (
          <p className="approval-error" role="alert">
            {v.error}
          </p>
        )}
        <p className="approval-status" role="status">
          {v.status === "SUBMITTING"
            ? "Signing and submitting…"
            : v.status === "PREPARING" || v.status === "OPENING"
            ? "Preparing your transaction…"
            : !done && expired
            ? "Quote expired. Refresh to continue."
            : !done
            ? "Review the details before you sign."
            : ""}
        </p>
      </section>
      {!done && (
        <footer className="approval-actions">
          <button
            className="approval-reject"
            disabled={v.status === "SUBMITTING" || pending}
            onClick={onReject}
          >
            Reject
          </button>
          {expired || v.error ? (
            <button
              className="approval-confirm"
              disabled={working || pending}
              onClick={onRefresh}
            >
              Refresh quote
            </button>
          ) : (
            <button
              className="approval-confirm"
              disabled={!v.canConfirm || working || pending}
              onClick={onConfirm}
            >
              {v.status === "SUBMITTING"
                ? "Submitting…"
                : r.action === "connect"
                ? "Connect"
                : r.kind === "permission"
                ? "Sign message"
                : "Confirm & sign"}
            </button>
          )}
        </footer>
      )}
    </main>
  );
}
