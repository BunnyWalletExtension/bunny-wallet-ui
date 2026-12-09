import { assessDependence, type ReviewLeg } from "../lib/dependence";

export function DependenceReview({ legs, draft = false }: { legs: ReviewLeg[]; draft?: boolean }) {
  const { pairs, weights } = assessDependence(legs);
  const flagged = pairs.filter(({ score }) => score >= 40).length;
  return (
    <details className="underlying dependence-review" open={draft ? true : undefined}>
      <summary>Dependence review · {flagged} flagged {flagged === 1 ? "pair" : "pairs"}</summary>
      <p className="muted">The screen compares question terms, event groups and shared drivers. Its 0–100 score is heuristic. A low signal can miss a real dependency.</p>
      <table className="risk-table">
        <thead><tr><th scope="col">Position pair</th><th scope="col">Signal</th></tr></thead>
        <tbody>{pairs.map(({ left, right, score, severity, reasons }) => <tr key={`${left}-${right}`}>
          <th scope="row">{legs[left].question} / {legs[right].question}
            <small>{reasons.length ? reasons.join(" · ") : "No overlap found in the available inputs"}</small>
          </th>
          <td data-flagged={score >= 40}>{severity} · {score}</td>
        </tr>)}</tbody>
      </table>
      <table className="risk-table">
        <thead><tr><th scope="col">Event group</th><th scope="col">{draft ? "Draft" : "Published"}</th><th scope="col">Review weight</th></tr></thead>
        <tbody>{legs.map((leg, index) => <tr key={leg.question}>
          <th scope="row">{leg.question}</th><td>{leg.weight}%</td><td>{weights[index]}%</td>
        </tr>)}</tbody>
      </table>
      <p className="muted">{draft ? "Draft weights start equal. Review weights reduce linked exposure before a manager approves the basket." : "Review weights reduce exposure to linked positions. The published basket changes only when a manager approves a new version."}</p>
    </details>
  );
}
