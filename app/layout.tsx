import type { Metadata } from "next";
import "@fontsource-variable/geist";
import "./styles.css";

export const metadata: Metadata = {
  title: "BunnyWallet — Managed prediction portfolios",
  description: "Explore managed prediction market strategies and track a simulated allocation.",
};

export default function Layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
