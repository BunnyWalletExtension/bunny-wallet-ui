"use client";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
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
function notifySessionChange(address: string) {
  try {
    // Only a signal. Other tabs must validate their own cookie with the server.
    localStorage.setItem("bw.sessionChanged", address + ":" + Date.now());
  } catch { /* Focus checks still work without storage. */ }
}
function revoke(address: string) {
  void request({ action: "logout", address }).then(() => notifySessionChange(address)).catch(() => {});
}
function useSession() {
  const { connected, address, openWallet } = useLending();
  const [active, setActive] = useState<Session>();
  const [error, fail] = useState("");
  const [pending, wait] = useState(false);
  const [checked, setChecked] = useState("");
  const attempt = useRef(0);
  const previous = useRef("");
  const signing = useRef(false);
  // Reuse the current session object when possible so a focus check cannot
  // invalidate the feed's reference to the active session.
  async function resume(address: string, n: number) {
    const result = await request({ action: "resume", address });
    if (n !== attempt.current) return;
    setActive((current) => {
      if (!result) return undefined;
      if (current?.address === address && current.expires === result.expires) return current;
      return { address, expires: result.expires };
    });
    fail("");
    return !!result;
  }
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_STUDIO !== "1") return;
    attempt.current++;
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
    signing.current = false;
    if (!address) return;
    let checking = false;
    async function check() {
      if (checking || signing.current) return;
      checking = true;
      const id = ++attempt.current;
      try {
        await resume(address, id);
      } catch {
        if (id === attempt.current) fail("Could not check your session. Try again.");
      } finally {
        checking = false;
        if (id === attempt.current) setChecked(address);
      }
    }
    const retry = () => {
      if (document.visibilityState === "visible") void check();
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === "bw.sessionChanged" && event.newValue?.startsWith(address + ":")) void check();
    };
    void check();
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      attempt.current++;
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("focus", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, [address]);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setActive(undefined), Math.max(0, active.expires - Date.now()));
    return () => clearTimeout(timer);
  }, [active]);
  async function login(onReady?: () => void) {
    if (!connected) return openWallet();
    if (signing.current || checked !== address) return;
    signing.current = true;
    const n = ++attempt.current;
    fail("");
    wait(true);
    try {
      // Another tab may have signed in since our last check.
      const restored = await resume(address, n);
      if (n !== attempt.current) return;
      if (restored) return onReady?.();
      const { nonce, message } = await request({ action: "challenge", address });
      if (n !== attempt.current) return;
      if (connected.provider.publicKey?.toString() !== address) throw Error("Phantom account changed.");
      const proof = await connected.provider.signMessage(new TextEncoder().encode(message), "utf8");
      if (n !== attempt.current) return;
      const { expires } = await request({
        browser: true,
        action: "verify",
        address,
        nonce,
        signature: bs58.encode(proof.signature),
      });
      const session = { address, expires };
      if (n === attempt.current) {
        setActive(session);
        notifySessionChange(address);
        onReady?.();
      } else if (previous.current !== address) revoke(address);
    } catch (e) {
      if (n === attempt.current) fail(e instanceof Error ? e.message : "Sign-in was cancelled.");
    } finally {
      if (n === attempt.current) {
        signing.current = false;
        wait(false);
      }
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
    recheck: async () => {
      if (!session || previous.current !== address || signing.current) return false;
      return resume(address, ++attempt.current);
    },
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
