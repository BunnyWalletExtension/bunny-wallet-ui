import { acquireNetworkLock } from "./networks/operationLock";
import { vaultRequest } from "./security/client";
import { applyVaultStatus, clearVaultUI } from "./security/uiSession";
import BunnyMascot from "./component/BunnyMascot";
import "./App.css";
import WalletWorkspace from "./component/WalletWorkspace";
import { networkFromName } from "./networks/catalog";
import { localTestKey } from "./surfpoolTestSession";
import UiIcon from "./component/UiIcon";
import LoginPage from "./component/LoginPage";
import Chains from "./component/Chains";
import SwitchPage from "./component/SwitchPage";
import AddWalletPage from "./component/AddWalletPage";
import Accounts from "./component/Accounts";
import { useSelector } from "react-redux";
import { useEffect, useState } from "react";

function App({
  onMotionChange,
}: { onMotionChange?: (value: boolean) => void } = {}) {
  const currentNetwork = useSelector((state: any) => state.chain.curr);
  const network = networkFromName(currentNetwork);
  const pageCurrent = useSelector((state: any) => state.page.value);
  const [motion, setMotion] = useState(true);

  useEffect(() => {
    if (!localTestKey)
      void vaultRequest("network.select", { networkId: network.id }).catch(
        () => {}
      );
  }, [network.id]);
  useEffect(() => {
    if (localTestKey) return;
    let live = true,
      release: (() => void) | undefined;
    const sync = async () => {
      try {
        const v = (await vaultRequest("transaction.active")) as unknown;
        if (!live) return;
        if (v && !release) release = acquireNetworkLock();
        if (!v && release) {
          release();
          release = undefined;
        }
      } catch {}
    };
    void sync();
    const timer = setInterval(sync, 750);
    return () => {
      live = false;
      clearInterval(timer);
      release?.();
    };
  }, []);
  useEffect(() => {
    let active = true;
    const sync = () =>
      vaultRequest()
        .then((s) => {
          if (active) applyVaultStatus(s);
        })
        .catch(() => {
          if (active) clearVaultUI();
        });
    const listener = (message: { channel?: string; type?: string }) => {
      if (message.channel === "bunny-vault-event" && message.type === "locked")
        clearVaultUI();
    };
    if (localTestKey || typeof chrome === "undefined") return;
    chrome.runtime?.onMessage?.addListener(listener);
    sync();
    const timer = setInterval(sync, 5000);
    return () => {
      active = false;
      clearInterval(timer);
      chrome.runtime?.onMessage?.removeListener(listener);
    };
  }, []);

  return (
    <div className="App bunny-extension" data-motion={motion ? "on" : "off"}>
      <Chains />
      {localTestKey ? (
        <button
          className="wrap-user-logo"
          disabled
          aria-label="Temporary wallet"
        >
          <UiIcon name="user" />
        </button>
      ) : (
        <Accounts />
      )}
      {["token-page", "earn-page", "swap-page", "activity-page"].includes(
        pageCurrent
      ) && (
        <button
          type="button"
          className="bunny-extension-motion"
          aria-label={motion ? "Pause bunny motion" : "Enable bunny motion"}
          aria-pressed={!motion}
          onClick={() => {
            setMotion(!motion);
            onMotionChange?.(!motion);
          }}
        >
          <BunnyMascot />
        </button>
      )}
      {pageCurrent === "login-page" && <LoginPage />}
      {pageCurrent === "add-wallet-page" && <AddWalletPage />}
      {["token-page", "earn-page", "swap-page", "activity-page"].includes(
        pageCurrent
      ) && (
        <WalletWorkspace
          key={network.id}
          mode={
            pageCurrent === "earn-page"
              ? "earn"
              : pageCurrent === "swap-page"
              ? "swap"
              : pageCurrent === "activity-page"
              ? "activity"
              : "assets"
          }
        />
      )}
      <SwitchPage />
    </div>
  );
}

export default App;
