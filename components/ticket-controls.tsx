type Side = "YES" | "NO";
export function TicketSides({
  side,
  yes,
  no,
  change,
}: {
  side: Side;
  yes: string;
  no: string;
  change: (side: Side) => void;
}) {
  return (
    <div className="ticket-options" role="group" aria-label="Order side">
      {(["YES", "NO"] as const).map((s) => (
        <button type="button" key={s} data-side={s} aria-pressed={side === s} onClick={() => change(s)}>
          {s} {s === "YES" ? yes : no}
        </button>
      ))}
    </div>
  );
}
export function TicketAllocation({
  max,
  percent,
  allocate,
}: {
  max: number;
  percent: number;
  allocate: (pct: number) => void;
}) {
  return (
    <div className="ticket-allocation">
      <div className="allocation-rail" aria-hidden="true">
        <i style={{ width: percent + "%" }} />
        {[0, 25, 50, 75, 100].map((pct) => (
          <span key={pct} data-filled={pct <= percent} />
        ))}
      </div>
      <input
        type="range"
        aria-label="Percentage of maximum order"
        aria-valuetext={percent + "%"}
        min="0"
        max="100"
        disabled={!max}
        value={percent}
        onChange={(e) => allocate(Number(e.target.value))}
      />
      <div>
        {[0, 25, 50, 75, 100].map((pct) => (
          <button key={pct} type="button" disabled={!max} onClick={() => allocate(pct)}>
            {pct}%
          </button>
        ))}
      </div>
    </div>
  );
}
