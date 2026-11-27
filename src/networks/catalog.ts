export type NetworkId =
  | "surfpool"
  | "solana-devnet"
  | "solana-testnet"
  | "solana-mainnet"
  | "base";
export type WalletAsset = "SOL" | "USDC" | "USDT" | "WSOL";
export type WalletNetwork = {
  id: NetworkId;
  name: string;
  label: string;
  rpc: string;
  family: "solana" | "evm";
  environment: "local" | "test" | "live";
  description: string;
  assets: readonly WalletAsset[];
  enabled: boolean;
  capabilities: {
    send: boolean;
    faucet: boolean;
    earn: boolean;
    swap: boolean;
    paymaster: boolean;
  };
  explorer?: string;
};
const publicCapabilities = {
  send: true,
  faucet: true,
  earn: false,
  swap: false,
  paymaster: false,
};
export const NETWORKS: readonly WalletNetwork[] = [
  {
    id: "solana-mainnet",
    name: "Solana",
    label: "Mainnet",
    rpc: "https://api.mainnet-beta.solana.com",
    family: "solana",
    environment: "live",
    description: "Solana · Read only",
    assets: ["SOL"],
    enabled: true,
    capabilities: { ...publicCapabilities, send: false, faucet: false },
    explorer: "https://explorer.solana.com",
  },
  {
    id: "solana-devnet",
    name: "Solana Devnet",
    label: "Devnet",
    rpc: "https://api.devnet.solana.com",
    family: "solana",
    environment: "test",
    description: "Solana · Public test network",
    assets: ["SOL"],
    enabled: true,
    capabilities: { ...publicCapabilities },
    explorer: "https://explorer.solana.com",
  },
  {
    id: "solana-testnet",
    name: "Solana Testnet",
    label: "Testnet",
    rpc: "https://api.testnet.solana.com",
    family: "solana",
    environment: "test",
    description: "Solana · Validator test network",
    assets: ["SOL"],
    enabled: true,
    capabilities: { ...publicCapabilities },
    explorer: "https://explorer.solana.com",
  },
  {
    id: "surfpool",
    name: "Solana Surfpool",
    label: "Surfpool",
    rpc: "http://127.0.0.1:18999",
    family: "solana",
    environment: "local",
    description: "Solana · Local mainnet fork",
    assets: ["USDC", "USDT", "WSOL", "SOL"],
    enabled: true,
    capabilities: {
      send: true,
      faucet: true,
      earn: true,
      swap: true,
      paymaster: true,
    },
  },
  {
    id: "base",
    name: "Base",
    label: "Base",
    rpc: "https://base.drpc.org",
    family: "evm",
    environment: "live",
    description: "EVM account support is not connected",
    assets: [],
    enabled: false,
    capabilities: {
      send: false,
      faucet: false,
      earn: false,
      swap: false,
      paymaster: false,
    },
  },
];
export function requireNetwork(id: unknown): WalletNetwork {
  const n = NETWORKS.find((n) => n.id === id);
  if (!n?.enabled) throw Error("Unsupported wallet network");
  return n;
}
export function networkFromName(name: string): WalletNetwork {
  return (
    NETWORKS.find((n) => n.name === name && n.enabled) ||
    requireNetwork("solana-devnet")
  );
}
export function initialNetwork(): WalletNetwork {
  try {
    if (
      typeof chrome !== "undefined" &&
      chrome.runtime?.getManifest?.().name === "Bunny Wallet Surfpool Test"
    )
      return requireNetwork("surfpool");
    const saved = globalThis.localStorage?.getItem("bunny.network");
    if (saved) return requireNetwork(saved);
  } catch {}
  return requireNetwork("solana-devnet");
}
export function explorerTransaction(network: WalletNetwork, signature: string) {
  if (!network.explorer) return null;
  const suffix =
    network.id === "solana-devnet"
      ? "?cluster=devnet"
      : network.id === "solana-testnet"
      ? "?cluster=testnet"
      : "";
  return `${network.explorer}/tx/${encodeURIComponent(signature)}${suffix}`;
}
