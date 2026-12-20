"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { SolanaSignMessage, type SolanaSignMessageFeature } from "@solana/wallet-standard-features";
import bs58 from "bs58";
import { useLending } from "./live-lending";

type Session = { address: string; expires: number };
async function request(body: Record<string, string | boolean>) {
  const response = await fetch("/api/social", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: body.action === "logout",
    body: JSON.stringify(body),
  });
  if (body.action === "resume" && response.status === 401) return null;
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Verification failed");
  return data;
}
function revoke(address: string) {
  void request({ action: "logout", address }).catch(() => {});
}
function useSession() {
  const { connected, address, openWallet } = useLending();
  const [active, setActive] = useState<Session>();
  const [error, fail] = useState("");
  const [pending, wait] = useState(false);
  const [checked, setChecked] = useState("");
  const attempt = useRef(0);
  const previous = useRef("");
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_STUDIO !== "1") return;
    const n = ++attempt.current;
    // Component unmounts and reloads are not wallet disconnects.
    let last = previous.current;
    try {
      if (address) {
        last ||= localStorage.getItem("bw.lastAddress") ?? "";
        localStorage.setItem("bw.lastAddress", address);
      } else if (last) localStorage.removeItem("bw.lastAddress");
    } catch {
      /* Do not require storage for a new login. */
    }
    if (last && last !== address) revoke(last);
    previous.current = address;
    setActive(undefined);
    setChecked("");
    fail("");
    wait(false);
    if (address) {
      void request({ action: "resume", address })
        .then((result) => {
          if (n === attempt.current && result) setActive({ address, expires: result.expires });
        })
        .catch(() => {
          if (n === attempt.current) fail("Could not check your session. Try again.");
        })
        .finally(() => {
          if (n === attempt.current) setChecked(address);
        });
    }
    return () => {
      attempt.current++;
    };
  }, [address]);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setActive(undefined), Math.max(0, active.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [active]);
  async function login() {
    if (!connected) return openWallet();
    if (pending || checked !== address) return;
    const n = ++attempt.current;
    fail("");
    wait(true);
    try {
      const signer = (connected.wallet.features as Partial<SolanaSignMessageFeature>)[SolanaSignMessage];
      if (!signer) throw Error("Your wallet must support Sign Message.");
      const { nonce, message } = await request({ action: "challenge", address });
      if (n !== attempt.current) return;
      const [proof] = await signer.signMessage({
        account: connected.account,
        message: new TextEncoder().encode(message),
      });
      if (n !== attempt.current) return;
      const { expires } = await request({
        browser: true,
        action: "verify",
        address,
        nonce,
        signature: bs58.encode(proof.signature),
      });
      const session = { address, expires };
      if (n === attempt.current) setActive(session);
      else revoke(address);
    } catch (e) {
      if (n === attempt.current) fail(e instanceof Error ? e.message : "Sign-in was cancelled.");
    } finally {
      if (n === attempt.current) wait(false);
    }
  }
  const session = active && active.address === address && active.expires > Date.now() ? active : undefined;
  return {
    session,
    address,
    login,
    pending,
    restoring: checked !== address,
    error,
    expire: (expired: Session) => setActive((s) => (s === expired ? undefined : s)),
  };
}
const Context = createContext<ReturnType<typeof useSession> | null>(null);
export function WalletSessionProvider({ children }: { children: ReactNode }) {
  const value = useSession();
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useWalletSession() {
  const session = useContext(Context);
  if (!session) throw Error("Missing wallet session provider");
  return session;
}
