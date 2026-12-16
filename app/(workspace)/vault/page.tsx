import { LendingVault } from "../../../components/lending-vault";
import "./vault.css";

export const metadata = { title: "Vault | BunnyWallet" };

export default function VaultPage() {
  return <LendingVault testEnabled={!!(process.env.BUNNY_TEST_MINT && process.env.BUNNY_FAUCET_KEY_FILE)} />;
}
