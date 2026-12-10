import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "./styles.css";
import { LendingProvider } from "../components/live-lending";
import { SiteShell } from "../components/site-shell";

export const metadata: Metadata = {
  title: "BunnyWallet — Portfolio overview",
  description: "Connect a Smart Wallet, compare live USDC rates and plan a managed prediction allocation.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body><LendingProvider><SiteShell>{children}</SiteShell></LendingProvider></body></html>;
}
