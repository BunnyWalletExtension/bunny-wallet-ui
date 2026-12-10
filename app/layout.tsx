import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "./styles.css";

export const metadata: Metadata = {
  title: "BunnyWallet — Managed prediction portfolios",
  description: "One Solana app for Smart Wallet, risk-based prediction vaults and USDC lending.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
