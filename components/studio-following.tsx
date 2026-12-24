import { useState } from "react";
import { ChevronDown, Users } from "lucide-react";
import type { CommunityData } from "./community-feed";
import { Avatar } from "./community-profile";

export function StudioFollowing({
  community, following, openCopies, disabled, stop, reviewPositions,
}: {
  community: CommunityData;
  following: Set<string>;
  openCopies: { leader: string | null }[];
  disabled: boolean;
  stop: (creator: string) => Promise<void>;
  reviewPositions: () => void;
}) {
  const [collapsed, collapse] = useState(false);
  const [confirming, confirm] = useState("");
  const [stopping, setStopping] = useState("");
  const locked = disabled || !!stopping;
  return (
    <section className="dn-following" aria-label="Traders you copy">
      <button className="following-toggle" aria-expanded={!collapsed} aria-controls="following-list"
        onClick={() => collapse(!collapsed)}>
        <Users size={18} /> My copies <span>{following.size}</span><ChevronDown size={18} />
      </button>
      <div id="following-list" hidden={collapsed}>
        {!following.size && <p role="status">You’re not copying any traders.</p>}
        {Array.from(following).map((creator) => {
          const member = community.members.find((m) => m.id === creator);
          const name = member ? "@" + member.handle : creator;
          const plan = community.studioPlans.find((p) => p.creator === creator);
          const lead = community.strategies.find((s) => s.creator === creator && s.lead_address)?.lead_address;
          const count = lead && openCopies.filter((p) => p.leader === lead).length;
          const paper = community.subscriptions.filter((s) => s.creator === creator && s.mode !== "stopped");
          return (
            <article key={creator} aria-label={name}>
              <div className="following-info">
                {member && <Avatar person={member} />}
                <div>
                  <strong>{name}</strong>
                  {plan && <small>
                    {plan.ratio_pct === null ? "Fixed" : plan.ratio_pct + "% of lead"} · Up to {(plan.cap_cents / 100).toFixed(2)} tUSD per trade
                    {plan.pending.length > 0 && " · " + plan.pending.length + " pending"}
                    {!!count && " · " + count + " open"}
                  </small>}
                  {paper.map((sub) => <small key={sub.id}>
                    Paper · {sub.mode === "auto" ? "Automatic" : "Manual approval"} · {(Number(sub.budget_cents) / 100).toFixed(2)} USD budget
                  </small>)}
                </div>
              </div>
              {confirming === creator ? (
                <div className="following-confirm">
                  <p>Stop copying {name}? All copy plans and pending signals for this trader will stop. Open positions stay open.</p>
                  <div className="line">
                    <button disabled={locked} onClick={() => confirm("")}>Cancel</button>
                    <button className="close-all" disabled={locked} onClick={async () => {
                      setStopping(creator);
                      try { await stop(creator); }
                      finally { setStopping(""); confirm(""); }
                    }}>{stopping === creator ? "Stopping…" : "Confirm stop"}</button>
                  </div>
                </div>
              ) : (
                <button className="close-all" disabled={locked} onClick={() => confirm(creator)}>Stop copying</button>
              )}
            </article>
          );
        })}
      </div>
      {(following.size > 0 || openCopies.length > 0) && (
        <div className="following-help">
          <span>To register as lead, {following.size > 0 && "stop copying all traders"}
            {following.size > 0 && openCopies.length > 0 && " and "}
            {openCopies.length > 0 && ("close " + openCopies.length + " copied position" + (openCopies.length === 1 ? "" : "s"))}.</span>
          {openCopies.length > 0 && <button className="bare" disabled={locked} onClick={reviewPositions}>Review positions →</button>}
        </div>
      )}
    </section>
  );
}
