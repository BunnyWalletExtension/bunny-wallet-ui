import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "./styles.css";
import "./event-desk.css";
import "./discovery.css";

export const metadata: Metadata = {
  title: "BunnyWallet — Events, prediction baskets and USDC lending",
  description: "Follow events, explore prediction-market baskets and manage USDC on Solana.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-scroll-behavior="smooth">
      {/* Extensions keep registration attributes on body. Leave those intact and check all descendants. */}
      <body suppressHydrationWarning={process.env.NODE_ENV === "development"}>{children}</body>
    </html>
  );
}
