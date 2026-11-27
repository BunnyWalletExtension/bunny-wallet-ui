import { useSelector } from "react-redux";
import { networkFromName } from "../networks/catalog";
import { useSurfpoolWallet, surfpoolApi } from "./useSurfpoolWallet";
import { usePublicWallet } from "./usePublicWallet";
import type { SpendPreview } from "../security/spend";
export function useWalletWorkspace(activityView: boolean) {
  const current = useSelector((s: any) => s.chain.curr) as string,
    network = networkFromName(current),
    local = network.id === "surfpool";
  const surfpool = useSurfpoolWallet(activityView, local),
    publicWallet = usePublicWallet(network, activityView, !local),
    active = local ? surfpool : publicWallet;
  async function prepareSend(
    to: string,
    amount: string,
    asset: string
  ): Promise<SpendPreview> {
    if (!local) {
      if (asset !== "SOL") throw Error("Choose SOL on this network");
      return publicWallet.prepareSend(to, amount);
    }
    if (!surfpool.state) throw Error("Wait for wallet balance");
    return surfpoolApi("/spend/preview", {
      owner: surfpool.state.owner,
      to,
      amount,
      asset,
    });
  }
  return {
    ...active,
    network,
    prepareSend,
  };
}
