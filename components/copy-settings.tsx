import { useState } from "react";
import { Avatar, type Member } from "./community-profile";

const dollars = (n: number) => "$" + (n / 100).toFixed(2);
const cents = (n: string) => Math.round(Number(n) * 100);

export function CopySettings({
  person,
  cash,
  busy,
  error,
  close,
  submit,
}: {
  person: Member;
  cash: number;
  busy: boolean;
  error: string;
  close: () => void;
  submit: (values: Record<string, unknown>) => void;
}) {
  const [budget, setBudget] = useState(String(Math.min(100, cash / 100)));
  const [cap, setCap] = useState(String(Math.min(10, cash / 100)));
  const [ratio, setRatio] = useState("50");
  const [sizing, setSizing] = useState("ratio");
  const [mode, setMode] = useState("confirm");
  const [gap, setGap] = useState("2");
  const [stop, setStop] = useState("");
  const [review, setReview] = useState(false);
  const total = cents(budget),
    limit = cents(cap),
    pct = sizing === "ratio" ? Number(ratio) : null,
    loss = stop ? cents(stop) : null;
  const invalid =
    total < 1 || total > cash || total > 100000
      ? "Check the allocation and available funds."
      : limit < 1 || limit > total
        ? "Per-order amount must fit the allocation."
        : pct !== null && (!Number.isInteger(pct) || pct < 1 || pct > 500)
          ? "Choose 1–500%."
          : gap === "" || !Number.isInteger(+gap) || +gap < 0 || +gap > 99
            ? "Choose a price gap from 0 to 99¢."
            : loss !== null && (loss < 1 || loss > total)
              ? "Loss limit must fit the allocation."
              : "";
  const execution =
    mode === "auto"
      ? "Automatic entries and exits"
      : mode === "confirm"
        ? "Approve entries · Close manually"
        : "Auto · 7 days, then close all";
  return (
    <form
      className="copy-settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (busy || invalid) return;
        if (!review) {
          setReview(true);
          return;
        }
        submit({ budget: total, cap: limit, sizing, ratio: pct, mode, gap: Number(gap), stop: loss });
      }}
    >
      <div className="row">
        <h2>{review ? "Review copy" : "Copy trade"}</h2>
        <button type="button" onClick={close} disabled={busy}>
          Cancel
        </button>
      </div>
      <div className="row">
        <span className="line">
          <Avatar person={person} />
          <strong>@{person.handle}</strong>
        </span>
        <small>Simulation</small>
      </div>
      {review ? (
        <div className="copy-review">
          {[
            ["Total allocation", dollars(total)],
            ["Order size", pct === null ? dollars(limit) + " fixed" : pct + "% of lead order"],
            ["Per-order limit", dollars(limit)],
            ["Max price increase", gap + "¢"],
            ["Total loss trigger", loss === null ? "Off" : dollars(loss)],
            ["Execution", execution],
            ["Free after allocation", dollars(cash - total)],
          ].map(([label, value]) => (
            <div className="row" key={label}>
              <span>{label}</span>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      ) : (
        <>
          <label>
            <span className="row">
              Allocation ($)<small>{dollars(cash)} available</small>
            </span>
            <input
              type="number"
              min=".01"
              max={Math.min(1000, cash / 100)}
              step=".01"
              required
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </label>
          <div className="compose-tabs" role="group" aria-label="Order sizing">
            {["ratio", "fixed"].map((t) => (
              <button type="button" key={t} aria-pressed={sizing === t} onClick={() => setSizing(t)}>
                {t === "ratio" ? "Copy ratio" : "Fixed amount"}
              </button>
            ))}
          </div>
          <div className={pct === null ? "" : "copy-pair"}>
            {pct !== null && (
              <label>
                Lead order (%)
                <input
                  type="number"
                  required
                  min="1"
                  max="500"
                  value={ratio}
                  onChange={(e) => setRatio(e.target.value)}
                />
              </label>
            )}
            <label>
              {pct === null ? "Amount per trade ($)" : "Max per trade ($)"}
              <input
                type="number"
                required
                min=".01"
                step=".01"
                max={total / 100}
                value={cap}
                onChange={(e) => setCap(e.target.value)}
              />
            </label>
          </div>
          <label>
            Execution
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="confirm">Confirm each entry</option>
              <option value="auto">Auto copy</option>
              <option value="trial">7-day auto trial</option>
            </select>
          </label>
          <div className="copy-pair">
            <label>
              Max price rise (¢)
              <input
                type="number"
                required
                min="0"
                max="99"
                value={gap}
                onChange={(e) => setGap(e.target.value)}
              />
            </label>
            <label>
              Total stop loss ($)
              <input
                type="number"
                min=".01"
                step=".01"
                max={total / 100}
                value={stop}
                onChange={(e) => setStop(e.target.value)}
                placeholder="Off"
              />
            </label>
          </div>
        </>
      )}
      {loss !== null && (
        <small>
          At the loss trigger, all copies for this allocation close at the observed price. Losses may exceed
          the trigger.
        </small>
      )}
      {(invalid || error) && <p role="alert">{invalid || error}</p>}
      {review && (
        <button type="button" disabled={busy} onClick={() => setReview(false)}>
          Edit settings
        </button>
      )}
      <button className="primary" disabled={busy || !!invalid} type="submit">
        {busy ? "Saving…" : review ? "Start copying · " + dollars(total) : "Review copy"}
      </button>
    </form>
  );
}
