export const BRIDGE_ERROR =
  "Bunny Wallet không phản hồi. Reload BunnyWalletUI trong chrome://extensions, rồi tải lại trang Bank.";
type Reply = { id: string; ok?: boolean; result?: unknown; error?: string };
export class DappTransport {
  private pending = new Map<
    string,
    {
      resolve: (v: any) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  constructor(privatePost: (message: unknown) => void, timeoutMs = 8000) {
    this.post = privatePost;
    this.timeout = timeoutMs;
  }
  private post: (message: unknown) => void;
  private timeout: number;
  send(method: string, params: Record<string, unknown> = {}) {
    const id = crypto.randomUUID();
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(
        () => {
          this.pending.delete(id);
          reject(Error(BRIDGE_ERROR));
        },
        method === "faucet" ? 60000 : this.timeout
      );
      this.pending.set(id, { resolve, reject, timer });
      try {
        this.post({ channel: "bunny-dapp-request", id, method, params });
      } catch (e) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(e instanceof Error ? e : Error(BRIDGE_ERROR));
      }
    });
  }
  accept(reply: Reply) {
    const p = this.pending.get(reply.id);
    if (!p) return;
    this.pending.delete(reply.id);
    clearTimeout(p.timer);
    reply.ok
      ? p.resolve(reply.result)
      : p.reject(Error(reply.error || BRIDGE_ERROR));
  }
}
