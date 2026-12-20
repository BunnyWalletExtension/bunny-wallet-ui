"use client";
import { useState } from "react";
import { ArrowLeft, ChevronDown, SlidersHorizontal } from "lucide-react";
import type { StudioLimits } from "../lib/community-price";

function Field({
  label,
  value,
  set,
  unit = "",
  max,
  min = 1,
  required = false,
}: {
  label: string;
  value: string;
  set: (s: string) => void;
  unit?: string;
  max: number;
  min?: number;
  required?: boolean;
}) {
  const money = unit === "tUSD";
  return (
    <label>
      {label}
      <span className="limit-field">
        <input
          aria-label={label + (unit ? " (" + unit + ")" : "")}
          type="number"
          inputMode={money ? "decimal" : "numeric"}
          step={money ? 0.01 : 1}
          required={required}
          min={min}
          max={max}
          value={value}
          onChange={(e) => set(e.target.value)}
          placeholder="No limit"
        />
        {unit && <span>{unit}</span>}
      </span>
    </label>
  );
}
export function StudioCopySettings({
  plan,
  busy,
  error,
  activate,
  back,
  balance,
  used,
}: {
  plan?: StudioLimits;
  busy: boolean;
  error: string;
  activate: (p: StudioLimits) => void;
  back: () => void;
  balance?: number;
  used?: number;
}) {
  const [fixed, setFixed] = useState(plan?.ratio_pct === null);
  const [ratio, setRatio] = useState(String(plan?.ratio_pct ?? 50));
  const [cap, setCap] = useState(String((plan?.cap_cents ?? 1000) / 100));
  const [budget, setBudget] = useState(plan?.budget_cents ? String(plan.budget_cents / 100) : "");
  const [max, setMax] = useState(String(plan?.max_open ?? ""));
  const [gap, setGap] = useState(String(plan?.gap_cents ?? ""));
  const [side, setSide] = useState(plan?.copy_side ?? null);
  const count = [max, gap, side].filter(Boolean).length;
  const invalid = budget !== "" && Number(budget) < Number(cap);
  const cents = (s: string) => Math.round(Number(s) * 100);
  return (
    <form
      className="copy-settings studio-settings"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && !invalid)
          activate({
            cap_cents: cents(cap),
            ratio_pct: fixed ? null : Number(ratio),
            budget_cents: budget ? cents(budget) : null,
            max_open: max ? Number(max) : null,
            gap_cents: gap ? Number(gap) : null,
            copy_side: side,
          });
      }}
    >
      <div className="settings-head">
        <button type="button" aria-label="Back to overview" onClick={back} disabled={busy}>
          <ArrowLeft size={18} />
        </button>
        <h3>Copy settings</h3>
        <small>
          Available <b>{balance?.toLocaleString("en-US", { maximumFractionDigits: 2 }) ?? "—"} tUSD</b>
        </small>
      </div>
      <div className="compose-tabs">
        {["Copy ratio", "Fixed amount"].map((name, i) => (
          <button key={name} type="button" aria-pressed={fixed === !!i} onClick={() => setFixed(!!i)}>
            {name}
          </button>
        ))}
      </div>
      <div>
        {fixed ? (
          <Field
            label="Amount per trade"
            unit="tUSD"
            min={0.01}
            required
            max={1000}
            value={cap}
            set={setCap}
          />
        ) : (
          <Field label="Lead order" unit="%" required max={500} value={ratio} set={setRatio} />
        )}
        <div className="settings-quick">
          {(fixed ? [5, 10, 25, 50] : [25, 50, 75, 100]).map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={Number(fixed ? cap : ratio) === n}
              onClick={() => (fixed ? setCap : setRatio)(String(n))}
            >
              {n}
              {fixed ? "" : "%"}
            </button>
          ))}
        </div>
      </div>
      <div className={fixed ? "" : "copy-pair"}>
        {!fixed && (
          <Field label="Max per trade" unit="tUSD" min={0.01} required max={1000} value={cap} set={setCap} />
        )}
        <Field label="Max open budget" unit="tUSD" min={0.01} max={100000} value={budget} set={setBudget} />
      </div>
      {invalid ? (
        <small role="alert">Open budget must cover one trade.</small>
      ) : (
        used != null &&
        used > 0 && (
          <small>
            {(used / 100).toFixed(2)} tUSD in open copies
            {budget && " · " + Math.max(0, Number(budget) - used / 100).toFixed(2) + " tUSD left"}
          </small>
        )
      )}
      <details>
        <summary>
          <SlidersHorizontal size={16} />
          Risk controls <small>{count ? count + " active" : "Optional"}</small>
          <ChevronDown size={16} />
        </summary>
        <div className="copy-pair">
          <Field label="Max open positions" max={100} value={max} set={setMax} />
          <Field label="Max rise vs entry" unit="¢" min={0} max={99} value={gap} set={setGap} />
        </div>
        <div className="compose-tabs" role="group" aria-label="Copy side">
          {([null, "YES", "NO"] as const).map((s) => (
            <button
              type="button"
              key={s ?? "both"}
              className={s ?? ""}
              onClick={() => setSide(s)}
              aria-pressed={side === s}
            >
              {s ?? "Both sides"}
            </button>
          ))}
        </div>
      </details>
      <small className="settings-note">Sign each order · 10% of net profit on withdrawal</small>
      {error && <small role="alert">{error}</small>}
      <button className="primary" type="submit" disabled={busy || invalid || !cap || (!fixed && !ratio)}>
        {busy ? "Saving…" : plan ? "Save settings" : "Confirm activation"}
      </button>
    </form>
  );
}
