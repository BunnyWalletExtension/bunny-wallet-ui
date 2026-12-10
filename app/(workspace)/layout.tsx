import type { ReactNode } from "react";
import { LendingProvider } from "../../components/live-lending";
import { SiteShell } from "../../components/site-shell";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <LendingProvider><SiteShell>{children}</SiteShell></LendingProvider>;
}
