import type { PublicWallet } from "./vault";
export type VaultStatus = {
  credentialState: "new" | "ready" | "damaged";
  unlocked: boolean;
  wallets: PublicWallet[];
  indexWallet: number;
  expiresAt: number;
};
const RELOAD_SIGNING_MESSAGE =
  "Bunny Wallet needs an update. Open chrome://extensions, click Reload for BunnyWalletUI, then reopen and unlock your wallet.";
export function vaultRequest<T = VaultStatus>(
  method: string = "status",
  params: Record<string, unknown> = {}
): Promise<T> {
  if (typeof chrome === "undefined" || !chrome.runtime?.sendMessage)
    return Promise.reject(
      Error("Open Bunny Wallet from the Chrome extension icon.")
    );
  return new Promise((resolve, reject) =>
    chrome.runtime.sendMessage(
      { channel: "bunny-vault", method, params },
      (response) => {
        const error = chrome.runtime.lastError;
        if (error)
          return reject(
            Error(error.message || "Background service unavailable")
          );
        if (!response?.ok) {
          const message = response?.error || "Vault request failed";
          return reject(
            Error(
              method.startsWith("transaction.") &&
                message === "Unsupported vault method"
                ? RELOAD_SIGNING_MESSAGE
                : message
            )
          );
        }
        resolve(response.result as T);
      }
    )
  );
}

export async function requestTransaction(params: Record<string, unknown>) {
  const capabilities = await vaultRequest<{
    version: number;
    confirmationWindow: boolean;
  }>("transaction.capabilities");
  if (capabilities?.version !== 1 || capabilities.confirmationWindow !== true)
    throw Error(RELOAD_SIGNING_MESSAGE);
  const { id } = await vaultRequest<{ id: string }>(
    "transaction.request",
    params
  );
  for (;;) {
    await new Promise((resolve) => setTimeout(resolve, 750));
    const v = await vaultRequest<import("../approval/types").ApprovalView>(
      "transaction.status",
      { id }
    );
    if (v.status === "COMPLETE") return v.result || {};
    if (["REJECTED", "FAILED", "UNKNOWN"].includes(v.status))
      throw Error(v.error || "Transaction did not complete");
  }
}
