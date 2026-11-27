import { useEffect, useRef, useState } from "react";
import { spendableAsset } from "../functions/assetHoldings";
import { CoinLogo } from "./CatalogLogo";
import UiIcon from "./UiIcon";
import { surfpoolApi, type ChainState } from "./useSurfpoolWallet";
import {
  SWAP_ASSETS,
  swapAmountUnits,
  swapDecimals,
  assertSwapQuote,
  type SwapAsset,
  type SwapQuote,
} from "../security/swap";
const label = (asset: SwapAsset) => (asset === "WSOL" ? "wSOL" : asset);
const display = (value: string) =>
  value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
const fmt = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: 9 });
export default function SwapPanel({
  state,
  ready,
  busy,
  onSwap,
}: {
  state: ChainState | null;
  ready: boolean;
  busy: boolean;
  onSwap: (id: string) => Promise<boolean>;
}) {
  const [input, setInput] = useState<SwapAsset>("SOL"),
    [output, setOutput] = useState<SwapAsset>("USDC"),
    [amount, setAmount] = useState(""),
    [slippage, setSlippage] = useState(50),
    [quote, setQuote] = useState<SwapQuote | null>(null),
    [loading, setLoading] = useState(false),
    [error, setError] = useState(""),
    [review, setReview] = useState(false),
    [now, setNow] = useState(Date.now());
  const requestId = useRef(0),
    dialog = useRef<HTMLDialogElement>(null);
  const balance = (asset: SwapAsset) =>
    asset === "SOL" ? state?.sol || 0 : spendableAsset(state, asset);
  const available = Math.max(0, balance(input));
  let amountError = "";
  if (amount) {
    try {
      swapAmountUnits(amount, input);
      if (Number(amount) > available)
        amountError = "Not enough spendable balance after Earn fees.";
    } catch (e) {
      amountError = (e as Error).message;
    }
  }
  const valid = !!amount && !amountError && input !== output;
  const expired = !!quote && quote.expiresAt <= now,
    locked = busy || loading;
  useEffect(() => {
    requestId.current++;
    setQuote(null);
    setError("");
    setLoading(false);
    setReview(false);
  }, [input, output, amount, slippage, state?.owner]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      requestId.current++;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (review) dialog.current?.showModal();
    else dialog.current?.close();
  }, [review]);
  async function getQuote() {
    if (!state || !valid || busy) return;
    const id = ++requestId.current;
    setLoading(true);
    setError("");
    setQuote(null);
    setReview(false);
    try {
      const result: SwapQuote = await surfpoolApi("/swap/quote", {
        owner: state.owner,
        inputAsset: input,
        outputAsset: output,
        amount,
        slippageBps: slippage,
      });
      assertSwapQuote(result, state.owner, input, output, amount, slippage);
      if (id === requestId.current) {
        setQuote(result);
        setNow(Date.now());
      }
    } catch (e) {
      if (id === requestId.current)
        setError(
          e instanceof Error ? e.message : "Could not get a quote. Try again."
        );
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }
  async function confirm() {
    if (!quote || Date.now() >= quote.expiresAt) {
      setError("Quote expired. Refresh it before swapping.");
      return;
    }
    if (await onSwap(quote.id)) {
      setReview(false);
      setQuote(null);
      setAmount("");
    } else {
      setReview(false);
      setQuote(null);
      setError(
        "Swap did not complete. Check the wallet notification and get a new quote."
      );
    }
  }
  function tokenSelect(
    kind: "pay" | "receive",
    value: SwapAsset,
    onChange: (a: SwapAsset) => void
  ) {
    return (
      <div className="bw-swap-token">
        <CoinLogo
          id={value.toLowerCase() as "sol" | "usdc" | "usdt" | "wsol"}
        />
        <select
          aria-label={kind === "pay" ? "Token to pay" : "Token to receive"}
          value={value}
          disabled={busy}
          onChange={(e) => onChange(e.target.value as SwapAsset)}
        >
          {SWAP_ASSETS.map((a) => (
            <option key={a} value={a}>
              {label(a)}
            </option>
          ))}
        </select>
      </div>
    );
  }
  return (
    <section className="bw-swap-panel" aria-label="Token swap">
      <p className="bw-swap-intro">A little switch. A new possibility.</p>
      <div className="bw-swap-card">
        <div className="bw-swap-label">
          <label htmlFor="bw-swap-amount">You pay</label>
          <span>Available {fmt(balance(input))}</span>
        </div>
        <div className="bw-swap-entry">
          <input
            id="bw-swap-amount"
            value={amount}
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            disabled={busy}
            aria-invalid={!!amountError}
            aria-describedby="bw-swap-amount-error"
            onChange={(e) => setAmount(e.target.value)}
          />
          {tokenSelect("pay", input, (a) => {
            setInput(a);
            if (a === output) setOutput(input);
          })}
        </div>
        <div className="bw-swap-presets">
          {[0.25, 0.5, 1].map((part) => (
            <button
              type="button"
              key={part}
              disabled={!ready || busy || !available}
              onClick={() =>
                setAmount(
                  (
                    Math.floor(available * part * 10 ** swapDecimals(input)) /
                    10 ** swapDecimals(input)
                  ).toFixed(swapDecimals(input))
                )
              }
            >
              {part === 1 ? "Max" : `${part * 100}%`}
            </button>
          ))}
        </div>
      </div>
      <button
        className="bw-swap-reverse"
        aria-label="Reverse swap tokens"
        disabled={busy}
        onClick={() => {
          setInput(output);
          setOutput(input);
          setAmount("");
        }}
      >
        <UiIcon name="swap" />
      </button>
      <div className="bw-swap-card receive">
        <div className="bw-swap-label">
          <span>You receive</span>
          <span>Estimated</span>
        </div>
        <div className="bw-swap-entry">
          <output
            aria-label="Estimated amount to receive"
            className={quote && !expired ? "" : "muted"}
          >
            {loading ? "…" : quote ? display(quote.outputAmount) : "0.00"}
          </output>
          {tokenSelect("receive", output, (a) => {
            setOutput(a);
            if (a === input) setInput(output);
          })}
        </div>
      </div>
      <p id="bw-swap-amount-error" className="bw-field-error" role="alert">
        {amountError}
      </p>
      <div
        className="bw-swap-slippage"
        role="group"
        aria-label="Maximum slippage"
      >
        <span>Max slippage</span>
        <div>
          {[10, 50, 100].map((bps) => (
            <button
              type="button"
              key={bps}
              aria-pressed={bps === slippage}
              disabled={busy}
              onClick={() => setSlippage(bps)}
            >
              {bps / 100}%
            </button>
          ))}
        </div>
      </div>
      {quote && (
        <dl className="bw-swap-metrics">
          <div>
            <dt>Route</dt>
            <dd>
              {quote.provider}
              {quote.route.length > 1 ? ` · ${quote.route.length} hops` : ""}
            </dd>
          </div>
          <div>
            <dt>Minimum received</dt>
            <dd>
              {display(quote.minimumReceived)} {label(output)}
            </dd>
          </div>
          {quote.priceImpactPct !== null && (
            <div>
              <dt>Price impact</dt>
              <dd>{quote.priceImpactPct}%</dd>
            </div>
          )}
          <div>
            <dt>Quote</dt>
            <dd className={expired ? "bw-negative" : ""}>
              {expired
                ? "Expired"
                : `${Math.max(
                    0,
                    Math.ceil((quote.expiresAt - now) / 1000)
                  )}s remaining`}
            </dd>
          </div>
        </dl>
      )}
      <p className="bw-swap-error" role="alert">
        {error}
      </p>
      <button
        className="bw-primary bw-full"
        disabled={!ready || locked || !valid}
        onClick={() => (quote && !expired ? setReview(true) : void getQuote())}
      >
        {busy
          ? "Swapping…"
          : loading
          ? "Finding a route…"
          : quote && !expired
          ? "Review swap"
          : quote
          ? "Refresh quote"
          : "Get quote"}
      </button>
      <p className="bw-swap-footnote">
        Earn funds are released automatically if needed. Paymaster covers
        network fees and account setup.
      </p>
      <dialog
        ref={dialog}
        className="bw-dialog"
        aria-labelledby="bw-swap-review-title"
        onCancel={(e) => {
          if (busy) e.preventDefault();
          else setReview(false);
        }}
        onClose={() => setReview(false)}
      >
        <div className="bw-modal-head">
          <span className="bw-modal-context">
            Surfpool local · {quote?.provider}
          </span>
          <button
            className="bw-icon-button"
            aria-label="Close swap review"
            disabled={busy}
            onClick={() => setReview(false)}
          >
            <UiIcon name="close" />
          </button>
        </div>
        <h2 id="bw-swap-review-title">Review swap</h2>
        {quote && (
          <>
            <div className="bw-swap-review-amount">
              <span>You pay</span>
              <strong>
                {display(quote.inputAmount)} {label(input)}
              </strong>
              <UiIcon name="received" />
              <span>You receive · Estimated</span>
              <strong>
                {display(quote.outputAmount)} {label(output)}
              </strong>
            </div>
            <dl className="bw-metrics">
              <div>
                <dt>Minimum received</dt>
                <dd>
                  {display(quote.minimumReceived)} {label(output)}
                </dd>
              </div>
              <div>
                <dt>Max slippage</dt>
                <dd>{slippage / 100}%</dd>
              </div>
              {quote.funding && Number(quote.funding.fromEarn) > 0 && (
                <>
                  <div>
                    <dt>Auto-redeem from Earn</dt>
                    <dd>
                      {quote.funding.fromEarn} {label(input)}
                    </dd>
                  </div>
                  <div>
                    <dt>
                      Earn fee · {quote.funding.earnFeeBps / 100}% of profit
                    </dt>
                    <dd>
                      ≈ {quote.funding.estimatedEarnFee} {label(input)}
                    </dd>
                  </div>
                </>
              )}
              {quote.funding && Number(quote.funding.fromSmartWallet) > 0 && (
                <div>
                  <dt>From smart wallet</dt>
                  <dd>
                    {quote.funding.fromSmartWallet} {label(input)}
                  </dd>
                </div>
              )}
              <div>
                <dt>Pool fees</dt>
                <dd>{quote.route.length ? "Included in quote" : "None"}</dd>
              </div>
              <div>
                <dt>Network & account setup</dt>
                <dd>Choose when signing</dd>
              </div>
            </dl>
            <p className="bw-helper">
              {expired
                ? "Quote expired. Refresh before signing."
                : "Your wallet signs one atomic transaction on Surfpool."}
            </p>
            <button
              className="bw-primary bw-full"
              disabled={!ready || busy}
              onClick={() => (expired ? void getQuote() : void confirm())}
            >
              {busy ? "Swapping…" : expired ? "Refresh quote" : "Confirm swap"}
            </button>
          </>
        )}
      </dialog>
    </section>
  );
}
