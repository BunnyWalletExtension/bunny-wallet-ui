import { acquireNetworkLock } from "../networks/operationLock";
import { previewApproval } from "../approval/preview";
import { initialReview } from "../approval/reviewModel";
import { useCallback, useEffect, useRef, useState } from "react";
import { ed25519 } from "@noble/curves/ed25519";
import { Buffer } from "buffer";
import { localTestKey } from "../surfpoolTestSession";
import { requestTransaction } from "../security/client";
import {
  authorizeManaged,
  type ManagedAction,
  type ManagedConfig,
  type ManagedStatus,
} from "../security/managed";
async function managedApi(route: string, body?: object) {
  const r = await fetch("http://127.0.0.1:18788/managed/" + route, {
    ...(body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
    signal: AbortSignal.timeout(45000),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "Pro request failed");
  return data;
}
export function useManagedBot(
  owner: string | undefined,
  walletId: string | undefined,
  execute: (
    action: "delegate" | "reclaim" | "fundAllManaged"
  ) => Promise<boolean>,
  onComplete: () => Promise<void>
) {
  const [status, setStatus] = useState<ManagedStatus | null>(null),
    [ready, setReady] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [message, setMessage] = useState("");
  const current = useRef(owner),
    inFlight = useRef(false);
  current.current = owner;
  const refresh = useCallback(async () => {
    const config: ManagedConfig = await managedApi("config");
    if (config.network !== "local-surfpool")
      throw Error("Pro is only available on Surfpool");
    const record: ManagedStatus | null = owner
      ? await managedApi("status?owner=" + encodeURIComponent(owner))
      : null;
    return record;
  }, [owner]);
  useEffect(() => {
    let live = true;
    setStatus(null);
    setReady(false);
    setError("");
    setMessage("");
    const poll = () =>
      refresh()
        .then((record) => {
          if (live) {
            setStatus(record);
            setReady(true);
            setError((old) =>
              old === "Bot unavailable. Check the local bot service." ? "" : old
            );
          }
        })
        .catch(() => {
          if (live) {
            setReady(false);
            setError("Bot unavailable. Check the local bot service.");
          }
        });
    if (!owner) return;
    void poll();
    const timer = setInterval(poll, 5000);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [refresh]);
  async function run(action: ManagedAction) {
    if (!owner || inFlight.current) return false;
    const releaseNetwork = acquireNetworkLock();
    const requestedOwner = owner;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let warning: string | undefined;
      if (localTestKey) {
        const testKey = localTestKey;
        if (testKey.publicKey.toBase58() !== owner)
          throw Error("Test wallet changed");
        if (action === "fund") {
          if (!(await execute("fundAllManaged")))
            throw Error("Could not move all funds to Pro");
        } else {
          await authorizeManaged({
            owner,
            action,
            api: managedApi,
            execute: async (kind) => {
              if (!(await execute(kind)))
                throw Error("Agent request did not confirm");
            },
            sign: async (text) => {
              const contents = JSON.parse(text.slice(text.indexOf("\n") + 1)),
                review = {
                  ...initialReview("Preview wallet", owner, "surfpool", {
                    action,
                  }),
                  kind: "permission" as const,
                  title:
                    action === "register"
                      ? "Authorize Pro management"
                      : "Revoke Pro management",
                  message: text,
                  agent: contents.agent,
                  scope:
                    action === "register"
                      ? "Manage all supported smart-wallet balances"
                      : "Revoke bot authorization",
                  feeAsset: "NONE" as const,
                  feeChoices: [],
                  expiresAt: contents.expiresAt,
                };
              const r = await previewApproval(review, {
                initial: review,
                prepare: async () => ({ review, data: text }),
                cancel: async () => {},
                submit: async () => ({
                  authorization: Buffer.from(
                    ed25519.sign(
                      new TextEncoder().encode(text),
                      testKey.secretKey.slice(0, 32)
                    )
                  ).toString("base64"),
                }),
              });
              return String(r.authorization);
            },
          });
          if (action === "register" && !(await execute("fundAllManaged")))
            warning =
              "Pro enabled. Add funds when your wallet has supported tokens.";
        }
      } else {
        const result = await requestTransaction({
          walletId,
          networkId: "surfpool",
          managed: true,
          request: { action },
        });
        warning =
          typeof result.warning === "string" ? result.warning : undefined;
      }
      const record = await refresh();
      if (current.current === requestedOwner) {
        setStatus(record);
        setMessage(
          warning ||
            (action === "register"
              ? "Pro enabled. Bunny is managing your funds."
              : action === "fund"
              ? "All available supported tokens moved to Pro."
              : "Pro disabled. Your wallet controls the funds again.")
        );
      }
      await onComplete();
      return true;
    } catch (e) {
      if (current.current === requestedOwner)
        setError(e instanceof Error ? e.message : "Pro action failed");
      return false;
    } finally {
      releaseNetwork();
      inFlight.current = false;
      setBusy(false);
    }
  }
  return { status, ready, busy, error, message, run };
}
