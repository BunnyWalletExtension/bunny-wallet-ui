import type { ReactNode } from "react";
import { DemoProvider } from "../../components/kalshi-demo";
import { LendingProvider } from "../../components/live-lending";
import { SiteShell } from "../../components/site-shell";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <LendingProvider><DemoProvider><SiteShell>{children}</SiteShell></DemoProvider></LendingProvider>;
}
