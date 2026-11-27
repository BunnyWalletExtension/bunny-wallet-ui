import type {
  ApprovalStatus,
  ApprovalView,
  PreparedApproval,
  TransactionReview,
} from "./types";
type Result = Record<string, unknown>;
type Step = {
  initial: TransactionReview;
  prepare: (
    asset: string,
    previous: PreparedApproval | null
  ) => Promise<PreparedApproval>;
  submit: (prepared: PreparedApproval) => Promise<Result>;
  cancel: (prepared: PreparedApproval | null) => Promise<void>;
};
type RecordState = {
  id: string;
  status: ApprovalStatus;
  revision: number;
  step: number;
  review: TransactionReview;
  error?: string;
  history: ApprovalView["history"];
  result?: Result;
  windowId?: number;
  tabId?: number;
  ready: Promise<void>;
  closed: boolean;
  deadline: number;
  assertContext: () => void;
  current?: Step;
  prepared: PreparedApproval | null;
  resolve?: (r: Result) => void;
  reject?: (e: Error) => void;
};
const terminal = new Set<ApprovalStatus>([
  "COMPLETE",
  "REJECTED",
  "FAILED",
  "UNKNOWN",
]);
export class ApprovalBroker {
  private records = new Map<string, RecordState>();
  private deps: {
    open: (id: string) => Promise<{ windowId: number; tabId: number }>;
    focus?: (windowId: number) => Promise<void>;
    now?: () => number;
    changed?: (view: ApprovalView) => void;
  };
  constructor(deps: ApprovalBroker["deps"]) {
    this.deps = deps;
  }
  private now() {
    return (this.deps.now || Date.now)();
  }
  private get(id: string) {
    const r = this.records.get(id);
    if (!r)
      throw Error("Approval expired. Return to your wallet and review again.");
    return r;
  }
  private emit(r: RecordState) {
    this.deps.changed?.(this.view(r));
  }
  private view(r: RecordState): ApprovalView {
    return {
      id: r.id,
      status: r.status,
      revision: r.revision,
      step: r.step,
      review: r.review,
      error: r.error,
      canConfirm:
        r.status === "REVIEW" &&
        !!r.prepared &&
        !r.error &&
        (!r.review.expiresAt || this.now() < r.review.expiresAt),
      history: r.history,
      result: r.result,
      windowId: r.windowId,
    };
  }
  active() {
    const r = [...this.records.values()].find((r) => !terminal.has(r.status));
    return r ? this.view(r) : null;
  }
  status(id: string) {
    const r = this.get(id);
    if (
      !terminal.has(r.status) &&
      r.status !== "SUBMITTING" &&
      this.now() > r.deadline
    )
      this.reject(id, "Approval expired. Review the action again.");
    return this.view(r);
  }
  async focus(id: string) {
    const r = this.get(id);
    await r.ready;
    if (terminal.has(r.status)) return this.view(r);
    if (r.windowId === undefined) throw Error("Signing window is unavailable");
    await this.deps.focus?.(r.windowId);
    return this.view(r);
  }
  async binding(id: string) {
    const r = this.get(id);
    await r.ready;
    return { windowId: r.windowId, tabId: r.tabId };
  }
  start(
    review: TransactionReview,
    assertContext: () => void,
    run: (flow: { review: (step: Step) => Promise<Result> }) => Promise<Result>
  ) {
    assertContext();
    const active = this.active();
    if (active) {
      if (active.windowId) void this.deps.focus?.(active.windowId);
      throw Error("Finish or reject the current transaction first");
    }
    for (const [id, r] of this.records)
      if (terminal.has(r.status) && this.records.size > 24)
        this.records.delete(id);
    const id = crypto.randomUUID(),
      r: RecordState = {
        id,
        status: "OPENING",
        revision: 0,
        step: 0,
        review,
        history: [],
        ready: Promise.resolve(),
        closed: false,
        deadline: this.now() + 300000,
        assertContext,
        prepared: null,
      };
    this.records.set(id, r);
    r.ready = this.deps.open(id).then((w) => {
      r.windowId = w.windowId;
      r.tabId = w.tabId;
      this.emit(r);
    });
    void (async () => {
      try {
        await r.ready;
        const result = await run({ review: (step) => this.ask(r, step) });
        if (!terminal.has(r.status)) {
          r.status = "COMPLETE";
          r.result = result;
          this.emit(r);
        }
      } catch (e) {
        if (!terminal.has(r.status)) {
          r.status = "FAILED";
          r.error = e instanceof Error ? e.message : String(e);
          this.emit(r);
        }
      }
    })();
    return { id };
  }
  private async ask(r: RecordState, step: Step) {
    if (r.closed || terminal.has(r.status))
      throw Error(r.error || "Approval was closed");
    r.assertContext();
    r.current = step;
    r.step++;
    r.review = step.initial;
    r.error = undefined;
    r.prepared = null;
    r.status = "PREPARING";
    const result = new Promise<Result>((resolve, reject) => {
      r.resolve = resolve;
      r.reject = reject;
    });
    void this.prepare(r, step.initial.feeAsset).catch(() => {});
    return result;
  }
  private async prepare(r: RecordState, asset: string) {
    const step = r.current;
    if (!step) throw Error("No transaction to review");
    r.assertContext();
    const previous = r.prepared;
    r.prepared = null;
    r.error = undefined;
    r.review = {
      ...r.review,
      feeAsset: asset as TransactionReview["feeAsset"],
      feeUnits: undefined,
    };
    r.status = "PREPARING";
    const revision = ++r.revision;
    this.emit(r);
    try {
      const prepared = await step.prepare(asset, previous);
      if (terminal.has(r.status) || r.closed || r.revision !== revision) {
        await step.cancel(prepared);
        return;
      }
      try {
        r.assertContext();
      } catch (e) {
        await step.cancel(prepared);
        throw e;
      }
      r.prepared = prepared;
      r.review = prepared.review;
      r.status = "REVIEW";
      this.emit(r);
    } catch (e) {
      if (terminal.has(r.status) || r.closed) return;
      r.status = "REVIEW";
      r.error = e instanceof Error ? e.message : String(e);
      const reviewed = (e as { review?: TransactionReview }).review;
      if (reviewed) r.review = reviewed;
      this.emit(r);
    }
  }
  async setFee(id: string, revision: number, asset: string) {
    const r = this.get(id);
    if (
      r.status !== "REVIEW" ||
      r.revision !== revision ||
      !r.review.feeChoices.includes(asset as never)
    )
      throw Error("Fee selection changed. Wait for the current quote.");
    await this.prepare(r, asset);
    return this.view(r);
  }
  async refresh(id: string, revision: number) {
    const r = this.get(id);
    if (r.status !== "REVIEW" || r.revision !== revision)
      throw Error("Wait for the current quote");
    await this.prepare(r, r.review.feeAsset);
    return this.view(r);
  }
  async confirm(id: string, revision: number) {
    const r = this.get(id);
    if (terminal.has(r.status)) return this.view(r);
    if (
      r.status !== "REVIEW" ||
      r.revision !== revision ||
      !r.prepared ||
      r.error
    )
      throw Error("Review the current transaction and fee first");
    if (r.review.expiresAt && this.now() >= r.review.expiresAt)
      throw Error("Quote expired. Refresh before signing.");
    r.assertContext();
    const step = r.current!,
      prepared = r.prepared;
    r.status = "SUBMITTING";
    this.emit(r);
    try {
      const result = await step.submit(prepared);
      if (result.status === "FAILED") throw Error("Transaction failed");
      if (["UNKNOWN", "SUBMITTED"].includes(String(result.status))) {
        r.status = "UNKNOWN";
        r.result = result;
        r.error =
          "Submitted; confirmation is pending. Check Activity before starting another transfer.";
        this.emit(r);
        r.reject?.(Error(r.error));
        return this.view(r);
      }
      r.history.push({
        title: r.review.title,
        signature:
          typeof result.signature === "string" ? result.signature : undefined,
      });
      r.status = "PREPARING";
      r.current = undefined;
      r.prepared = null;
      const resolve = r.resolve;
      r.resolve = undefined;
      r.reject = undefined;
      resolve?.(result);
      this.emit(r);
      return this.view(r);
    } catch (e) {
      r.status = "FAILED";
      r.error = e instanceof Error ? e.message : String(e);
      r.reject?.(Error(r.error));
      this.emit(r);
      return this.view(r);
    }
  }
  reject(id: string, reason = "Transaction rejected") {
    const r = this.get(id);
    if (r.status === "SUBMITTING")
      throw Error("Transaction is already being submitted");
    if (terminal.has(r.status)) return this.view(r);
    r.status = "REJECTED";
    r.error = reason;
    r.revision++;
    void r.current?.cancel(r.prepared).catch(() => {});
    r.reject?.(Error(reason));
    r.resolve = undefined;
    r.reject = undefined;
    this.emit(r);
    return this.view(r);
  }
  invalidate(reason: string) {
    for (const r of this.records.values())
      if (!terminal.has(r.status) && r.status !== "SUBMITTING")
        this.reject(r.id, reason);
  }
  windowClosed(windowId: number) {
    for (const r of this.records.values())
      if (r.windowId === windowId) {
        r.closed = true;
        if (!terminal.has(r.status) && r.status !== "SUBMITTING")
          this.reject(r.id, "Confirmation window closed");
      }
  }
}
