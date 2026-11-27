interface CustomProvider {
  readonly protocolVersion: number;
  focusPendingRequest(): Promise<unknown>;
  cancelPendingRequest(): Promise<unknown>;
  readonly isMyWallet: boolean;
  readonly isBunny: boolean;
  publicKey: string | null;
  request(args: {
    method: string;
    params?: Record<string, unknown>;
  }): Promise<any>;
  connect(): Promise<{ publicKey: string; networkId: string }>;
  disconnect(): Promise<void>;
}
interface Window {
  bunny?: CustomProvider;
}
