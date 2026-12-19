import { LendingVault } from "../../../components/lending-vault";
import { LendingDesk } from "../../../components/lending-desk";
import "../lending/lending.css";
import "./vault.css";

export const metadata = { title: "Vault | BunnyWallet" };

export default async function VaultPage({searchParams}:{searchParams:Promise<{network?:string}>}) {
  if((await searchParams).network==="mainnet")return <LendingDesk/>;
  return <LendingVault testEnabled={process.env.NEXT_PUBLIC_TEST_POOL==="1"} />;
}
