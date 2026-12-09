"use client";

import { useEffect, useRef, useState } from "react";
import { Activity, ArrowRight } from "lucide-react";
import { Modal } from "./dialogs";

type Sample = { id: string; label: string; features: number[] };
type Metadata =
  | { available: false; reason: string }
  | {
    available: true;
    version: string;
    features: string[];
    classifierTrees: number;
    regressorTrees: number;
    samples: Sample[];
  };
type Result = { version: string; probability: number; absoluteCorrelation: number; cutoff: number; flagged: boolean };

const formatVector = (values: number[]) => `[\n  ${values.join(",\n  ")}\n]`;
const percentage = (value: number) => `${(value * 100).toFixed(2)}%`;

export function ModelLab({ close }: { close: () => void }) {
  const [metadata, setMetadata] = useState<Metadata>();
  const [sample, setSample] = useState("");
  const [input, setInput] = useState("");
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/model-lab", { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error("Could not load model status.");
        return response.json() as Promise<Metadata>;
      })
      .then((data) => {
        if (controller.signal.aborted) return;
        setMetadata(data);
        const first = data.available ? data.samples[0] : undefined;
        if (first) { setSample(first.id); setInput(formatVector(first.features)); }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMetadata({ available: false, reason: "Could not load model status." });
      });
    return () => { controller.abort(); run.current?.abort(); };
  }, []);

  async function infer() {
    if (run.current) return;
    setError("");
    setResult(undefined);
    let features: unknown;
    try {
      features = JSON.parse(input);
    } catch {
      setError("Enter a JSON array containing the 20 features in order.");
      return;
    }
    if (!metadata?.available || !Array.isArray(features) || features.length !== metadata.features.length ||
        !features.every((value) => typeof value === "number" && Number.isFinite(value))) {
      setError("Enter exactly 20 finite numeric values.");
      return;
    }
    const controller = new AbortController();
    run.current = controller;
    setBusy(true);
    try {
      const response = await fetch("/api/model-lab", {
        method: "POST", signal: controller.signal, headers: { "content-type": "application/json" },
        body: JSON.stringify({ features }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Inference failed.");
      if (!controller.signal.aborted) setResult(data);
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem instanceof Error ? problem.message : "Inference failed.");
    } finally {
      run.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  return (
    <Modal title="Model Lab" close={close}>
      <p className="modal-intro">Run the trained LightGBM classifier and regressor from the public Senthos artifacts.</p>
      {!metadata && <p className="notice" role="status">Loading the verified models…</p>}
      {metadata && !metadata.available && <p className="error" role="alert">{metadata.reason}</p>}
      {metadata?.available && <>
        <div className="modal-meta">
          <span>Model {metadata.version}</span>
          <span>{metadata.classifierTrees} classifier trees</span>
          <span>{metadata.regressorTrees} regression trees</span>
        </div>
        <form className="form-panel builder-form" onSubmit={(event) => { event.preventDefault(); void infer(); }}>
          <div className="field"><label htmlFor="lab-sample">Synthetic sample</label>
            <select id="lab-sample" value={sample} disabled={busy} onChange={(event) => {
              const option = metadata.samples.find(({ id }) => id === event.target.value);
              setSample(event.target.value);
              if (option) setInput(formatVector(option.features));
              setResult(undefined);
              setError("");
            }}>
              {metadata.samples.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
              <option value="custom">Custom vector</option>
            </select>
          </div>
          <label className="field">20-feature JSON vector
            <textarea rows={5} spellCheck={false} value={input} disabled={busy} required onChange={(event) => {
              setInput(event.target.value); setSample("custom"); setResult(undefined); setError("");
            }} />
          </label>
          <p className="muted">Order: {metadata.features[0]} to {metadata.features.at(-1)}. The original feature mapping is unverified. Live Kalshi markets use the separate dependence review.</p>
          <button className="button dark" disabled={busy}>
            <Activity size={16} /> {busy ? "Running inference…" : "Run inference"} <ArrowRight size={16} />
          </button>
        </form>
      </>}
      {error && <p className="error" role="alert">{error}</p>}
      {result && <section className="builder-preview" aria-label="Inference result" aria-live="polite">
        <div className="product-heading"><h3>Inference result</h3>
          <span>{result.flagged ? "Above cutoff" : "Below cutoff"}</span>
        </div>
        <dl className="receipt">
          <dt>Classifier probability</dt><dd>{percentage(result.probability)}</dd>
          <dt>Estimated absolute correlation</dt><dd>{result.absoluteCorrelation.toFixed(4)}</dd>
          <dt>Classifier cutoff</dt><dd>{percentage(result.cutoff)}</dd>
        </dl>
        <p className="muted">These scores describe the input vector. Synthetic samples verify inference without measuring accuracy on market data.</p>
      </section>}
    </Modal>
  );
}
