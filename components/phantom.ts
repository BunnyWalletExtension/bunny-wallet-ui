import { getWallets } from "@wallet-standard/app";
import { SolanaSignAndSendTransaction, type SolanaSignAndSendTransactionFeature } from "@solana/wallet-standard-features";

type Key = { toString(): string };
type Listener = (key?: Key | null) => void;
type Phantom = {
  isPhantom: boolean;
  publicKey: Key | null;
  connect(options?: { onlyIfTrusted: true }): Promise<{ publicKey: Key }>;
  disconnect(): Promise<void>;
  signMessage(message: Uint8Array, encoding: "utf8"): Promise<{ signature: Uint8Array }>;
  on(event: "accountChanged" | "disconnect", listener: Listener): void;
  removeListener(event: "accountChanged" | "disconnect", listener: Listener): void;
};
export type Connected = { provider: Phantom; address: string };

export function phantom() {
  const provider = (window as Window & { phantom?: { solana?: Phantom } }).phantom?.solana;
  return provider?.isPhantom ? provider : undefined;
}

function phantomWallet() {
  return getWallets().get().find((item) => item.name === "Phantom");
}

export function watchPhantomVersions(update: (versions: readonly ("legacy" | number)[]) => void) {
  const registry = getWallets();
  const refresh = () => {
    const features = phantomWallet()?.features as Partial<SolanaSignAndSendTransactionFeature> | undefined;
    update(features?.[SolanaSignAndSendTransaction]?.supportedTransactionVersions ?? []);
  };
  const registered = registry.on("register", refresh);
  const removed = registry.on("unregister", refresh);
  refresh();
  return () => { registered(); removed(); };
}

// Use Phantom's Wallet Standard transaction feature to specify Mainnet or Devnet
// explicitly. It must expose the very same account as the injected provider.
export function transactionSigner({ provider, address }: Connected, chain: "solana:mainnet" | "solana:devnet") {
  if (provider !== phantom() || provider.publicKey?.toString() !== address) throw Error("Phantom account changed.");
  const wallet = phantomWallet();
  const account = wallet?.accounts.find((item) => item.address === address && item.chains.includes(chain));
  const signer = (wallet?.features as Partial<SolanaSignAndSendTransactionFeature> | undefined)?.[SolanaSignAndSendTransaction];
  if (!account || !signer) throw Error("Check the selected account and network in Phantom.");
  return { account, signer };
}
