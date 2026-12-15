"use client";

import { TrendingUp } from "lucide-react";
import { LendingActions, LendingFeedback, LendingPositions } from "./live-lending";

export function KaminoLending() {
  return <section className="content-section kamino-workspace" id="kamino-lending" aria-labelledby="kamino-title">
    <div className="section-heading">
      <h2 id="kamino-title"><TrendingUp size={23} aria-hidden="true" /> Kamino lending</h2>
      <span className="network-pill">Solana Mainnet</span>
    </div>
    <div className="kamino-workspace-grid">
      <div className="kamino-actions"><LendingActions /><LendingFeedback /></div>
      <LendingPositions />
    </div>
  </section>;
}
