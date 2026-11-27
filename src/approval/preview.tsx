import { useEffect, useRef, useSyncExternalStore } from "react";
import { ApprovalBroker } from "./broker";
import TransactionReview from "./TransactionReview";
import type { ApprovalView, TransactionReview as ReviewModel } from "./types";
let snapshot: ApprovalView | null = null;
const listeners = new Set<() => void>();
const broker = new ApprovalBroker({
  open: async () => ({ windowId: 1, tabId: 1 }),
  changed: (view) => {
    snapshot = view;
    listeners.forEach((fn) => fn());
  },
});
export async function previewApproval(
  initial: ReviewModel,
  prepare: Parameters<Parameters<typeof broker.start>[2]>[0]["review"] extends (
    s: infer S
  ) => unknown
    ? S
    : never
) {
  let result: Record<string, unknown> | undefined;
  const { id } = broker.start(
    initial,
    () => {},
    async (flow) => {
      result = await flow.review(prepare);
      return result;
    }
  );
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    const v = broker.status(id);
    if (v.status === "COMPLETE") return result!;
    if (["REJECTED", "FAILED", "UNKNOWN"].includes(v.status))
      throw Error(v.error || "Transaction cancelled");
  }
}
export default function PreviewApprovalHost() {
  const view = useSyncExternalStore(
      (fn) => {
        listeners.add(fn);
        return () => {
          listeners.delete(fn);
        };
      },
      () => snapshot
    ),
    dialog = useRef<HTMLDialogElement>(null);
  const active =
    !!view &&
    !["COMPLETE", "REJECTED", "FAILED", "UNKNOWN"].includes(view.status);
  useEffect(() => {
    if (active && !dialog.current?.open) dialog.current?.showModal();
    else if (!active) dialog.current?.close();
  }, [active]);
  useEffect(
    () => () => {
      broker.invalidate("Wallet view closed");
    },
    []
  );
  async function run(fn: () => unknown) {
    try {
      await fn();
    } catch {}
  }
  return (
    <dialog
      className="approval-preview-dialog"
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        if (view) void run(() => broker.reject(view.id));
      }}
    >
      {view && (
        <TransactionReview
          view={view}
          onFee={(asset) =>
            void run(() => broker.setFee(view.id, view.revision, asset))
          }
          onConfirm={() =>
            void run(() => broker.confirm(view.id, view.revision))
          }
          onRefresh={() =>
            void run(() => broker.refresh(view.id, view.revision))
          }
          onReject={() => void run(() => broker.reject(view.id))}
        />
      )}
    </dialog>
  );
}
