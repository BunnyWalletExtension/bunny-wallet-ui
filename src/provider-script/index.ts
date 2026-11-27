import { DappTransport } from "../security/dappTransport";
// Only closed Bank intents are exposed; every connection/action needs approval.
class BunnyProvider {
  readonly protocolVersion = 2;
  readonly isBunny = true;
  readonly isMyWallet = true;
  publicKey: string | null = null;
  private transport = new DappTransport((message) =>
    window.postMessage(message, location.origin)
  );
  private operations = new Map<string, string>();
  constructor() {
    window.addEventListener("message", (event) => {
      if (
        event.source === window &&
        event.origin === location.origin &&
        event.data?.channel === "bunny-dapp-response"
      )
        this.transport.accept(event.data);
    });
  }
  private progress(method: string, stage: string, operationId?: string) {
    window.dispatchEvent(
      new CustomEvent("bunny#request-state", {
        detail: { method, stage, operationId },
      })
    );
  }
  async request(args: { method: string; params?: Record<string, unknown> }) {
    const result = await this.transport.send(args.method, args.params || {});
    if (!result?.operationId) return result;
    const id = result.operationId as string;
    this.operations.set(id, args.method);
    this.progress(args.method, "opening", id);
    try {
      for (;;) {
        await new Promise((r) => setTimeout(r, 750));
        const v = await this.transport.send("operation.status", { id });
        if (v.status === "COMPLETE") return v.result;
        if (["REJECTED", "FAILED", "UNKNOWN"].includes(v.status))
          throw Error(v.error || "Request did not complete");
        this.progress(
          args.method,
          v.needsUnlock
            ? "unlock"
            : v.awaitingApproval
            ? "approval"
            : v.status === "SUBMITTING"
            ? "submitting"
            : "preparing",
          id
        );
      }
    } finally {
      this.operations.delete(id);
      this.progress(args.method, "finished");
    }
  }
  async connect() {
    this.progress("connect", "opening");
    const info = await this.transport.send("bridge.ping");
    if (info?.protocolVersion !== 2)
      throw Error("Reload BunnyWalletUI và trang Bank để cập nhật kết nối.");
    const r = await this.request({ method: "connect" });
    this.publicKey = r.publicKey;
    return r;
  }
  private connectionId() {
    const id = [...this.operations].find(
      ([, method]) => method === "connect"
    )?.[0];
    if (!id) throw Error("Chưa có cửa sổ kết nối để mở.");
    return id;
  }
  focusPendingRequest() {
    return this.transport.send("operation.focus", { id: this.connectionId() });
  }
  cancelPendingRequest() {
    return this.transport.send("operation.cancel", { id: this.connectionId() });
  }
  async disconnect() {
    await this.transport.send("disconnect");
    this.publicKey = null;
  }
}
window.bunny = new BunnyProvider();
window.dispatchEvent(new Event("bunny#initialized"));
