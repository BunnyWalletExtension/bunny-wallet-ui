import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "./styles.css";

export const metadata: Metadata = {
  title: "BunnyWallet — Portfolio overview",
  description: "Connect a Smart Wallet, compare live USDC rates and plan a managed prediction allocation.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
