import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import TransactionReview from "./TransactionReview";
import type { ApprovalView } from "./types";
const id = new URLSearchParams(location.search).get("id");
async function message(method: string, extra: object = {}) {
  const r = await chrome.runtime.sendMessage({
    channel: "bunny-approval",
    id,
    method,
    ...extra,
  });
  if (!r?.ok) throw Error(r?.error || "Signing service unavailable");
  return r.result as ApprovalView;
}
function App() {
  const [view, setView] = useState<ApprovalView | null>(null),
    [error, setError] = useState(""),
    [pollError, setPollError] = useState(""),
    [pending, setPending] = useState(false),
    [password, setPassword] = useState("");
  useEffect(() => {
    let live = true,
      reading = false;
    const poll = async () => {
      if (reading) return;
      reading = true;
      try {
        const v = await message("get");
        if (live) {
          setView(v);
          setPollError("");
        }
      } catch (e) {
        if (live) setPollError(e instanceof Error ? e.message : String(e));
      } finally {
        reading = false;
      }
    };
    void poll();
    const timer = setInterval(poll, 750);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    if (view?.review.action === "connect" && view.status === "COMPLETE")
      localStorage.setItem("bunny.network", "surfpool");
  }, [view?.status, view?.review.action]);
  async function act(method: string, extra: object = {}) {
    if (!view || pending) return;
    setPending(true);
    setError("");
    try {
      const next = await message(method, { revision: view.revision, ...extra });
      setView(next);
      if (next.review.action === "connect" && next.status === "COMPLETE")
        localStorage.setItem("bunny.network", "surfpool");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }
  if (!view)
    return (
      <main className="approval-shell">
        <section className="approval-content">
          <h1>Bunny Wallet</h1>
          <p role="status">{pollError || error || "Opening transaction…"}</p>
        </section>
      </main>
    );
  return (
    <>
      {view.review.action === "connect" &&
        view.error?.includes("Wallet locked") && (
          <form
            className="approval-unlock"
            onSubmit={(e) => {
              e.preventDefault();
              void act("unlock", { password }).finally(() => setPassword(""));
            }}
          >
            <h2>Unlock Bunny Wallet</h2>
            <label htmlFor="wallet-password">Password</label>
            <input
              id="wallet-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <button disabled={pending} type="submit">
              Unlock
            </button>
            {error && <p role="alert">{error}</p>}
          </form>
        )}
      <TransactionReview
        view={
          error || pollError
            ? { ...view, error: error || pollError, canConfirm: false }
            : view
        }
        pending={pending}
        onFee={(asset) => void act("fee", { asset })}
        onConfirm={() => void act("confirm")}
        onReject={() => void act("reject")}
        onRefresh={() => void act("refresh")}
      />
      {["COMPLETE", "REJECTED", "FAILED", "UNKNOWN"].includes(view.status) && (
        <div style={{ textAlign: "center", padding: "0 22px 24px" }}>
          <button
            style={{ padding: "12px 24px", cursor: "pointer" }}
            onClick={() => window.close()}
          >
            Close window
          </button>
        </div>
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
