import { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { NETWORKS, networkFromName } from "../networks/catalog";
import { selectNetwork } from "../redux/slices/chainSlice";
import { logo_base } from "../img";
import { CoinLogo } from "./CatalogLogo";
import UiIcon from "./UiIcon";
import "./styles/Chains.css";
export default function Chains() {
  const page = useSelector((s: any) => s.page.value),
    current = useSelector((s: any) => s.chain.curr),
    locked = useSelector((s: any) => Object.keys(s.chain.locks).length > 0),
    network = networkFromName(current),
    dispatch = useDispatch(),
    dialog = useRef<HTMLDialogElement>(null),
    search = useRef<HTMLInputElement>(null),
    [open, setOpen] = useState(false),
    [filter, setFilter] = useState("");
  useEffect(() => {
    try {
      localStorage.setItem("bunny.network", network.id);
      if (
        location.protocol === "http:" &&
        new URLSearchParams(location.search).has("surfpoolTest")
      ) {
        const url = new URL(location.href);
        url.searchParams.set("network", network.id);
        history.replaceState(null, "", url);
      }
    } catch {}
  }, [network.id]);
  useEffect(() => {
    if (open && !locked) {
      dialog.current?.showModal();
      search.current?.focus();
    } else {
      dialog.current?.close();
      setOpen(false);
    }
  }, [open, locked]);
  if (!["token-page", "earn-page", "swap-page", "activity-page"].includes(page))
    return null;
  const rows = NETWORKS.filter((n) =>
    (n.name + " " + n.label + " " + n.description)
      .toLowerCase()
      .includes(filter.toLowerCase())
  );
  return (
    <>
      <button
        className="bw-network-trigger"
        aria-label={`Select network. Current network: ${network.label}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={locked}
        title={
          locked
            ? "Finish or cancel the current action before switching networks"
            : network.description
        }
        onClick={() => {
          setFilter("");
          setOpen(true);
        }}
      >
        <CoinLogo id="sol" />
        <span>{network.label}</span>
        <small>
          {network.environment === "local"
            ? "Local"
            : network.environment === "test"
            ? "Test"
            : !network.capabilities.send
            ? "Read only"
            : "Live"}
        </small>
        <UiIcon name="chevron" />
      </button>
      <dialog
        ref={dialog}
        className="bw-network-dialog"
        aria-labelledby="bw-network-title"
        onCancel={() => setOpen(false)}
        onClose={() => setOpen(false)}
      >
        <div className="bw-network-head">
          <div>
            <span className="bw-network-kicker">Bunny Wallet</span>
            <h2 id="bw-network-title">Choose a network</h2>
          </div>
          <button
            className="bw-icon-button"
            aria-label="Close network chooser"
            onClick={() => setOpen(false)}
          >
            <UiIcon name="close" />
          </button>
        </div>
        <label className="bw-sr-only" htmlFor="bw-network-search">
          Search networks
        </label>
        <input
          ref={search}
          id="bw-network-search"
          className="bw-network-search"
          type="search"
          placeholder="Search networks"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        />
        {(["test", "local", "live"] as const).map((group) => {
          const items = rows.filter((n) => n.environment === group);
          return items.length ? (
            <section
              className="bw-network-group"
              key={group}
              aria-label={
                group === "test"
                  ? "Test networks"
                  : group === "local"
                  ? "Local network"
                  : "Main networks"
              }
            >
              <h3>
                {group === "test"
                  ? "Test networks"
                  : group === "local"
                  ? "Local development"
                  : "Main networks"}
              </h3>
              {items.map((n) => (
                <button
                  key={n.id}
                  className={`bw-network-option ${
                    n.id === network.id ? "selected" : ""
                  }`}
                  disabled={!n.enabled || locked}
                  aria-pressed={n.id === network.id}
                  onClick={() => {
                    dispatch(selectNetwork(n.id));
                    setOpen(false);
                  }}
                >
                  <>
                    {n.family === "evm" ? (
                      <img src={logo_base} alt="" />
                    ) : (
                      <CoinLogo id="sol" />
                    )}
                  </>
                  <span>
                    <strong>
                      {n.label}
                      {!n.enabled && <small>Not connected</small>}
                    </strong>
                    <small>{n.description}</small>
                  </span>
                  {n.id === network.id ? (
                    <UiIcon name="check" />
                  ) : (
                    <UiIcon name="right" />
                  )}
                </button>
              ))}
            </section>
          ) : null;
        })}
        {!rows.length && (
          <p className="bw-network-empty" role="status">
            No networks found.
          </p>
        )}
        <p className="bw-network-note">
          Your address stays the same on Solana. Balances and activity belong to
          each network.
        </p>
      </dialog>
    </>
  );
}
