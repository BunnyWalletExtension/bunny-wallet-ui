import { emptyLedger, type Ledger } from "./strategies";

const storageKey = "bunnywallet.managed-web.v1";
const ledgerChange = "bunnywallet:ledger-change";

export function readPaperLedger(): Ledger {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return emptyLedger();
  const ledger = JSON.parse(raw) as Ledger;
  if (ledger.version !== 1 || !Number.isSafeInteger(ledger.cash) ||
      !Array.isArray(ledger.allocations) || !ledger.outcomes) throw new Error("The saved portfolio could not be read.");
  return ledger;
}

export function subscribePaperLedger(sync: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key === storageKey || event.key === null) sync();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(ledgerChange, sync);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(ledgerChange, sync);
  };
}

export async function savePaperLedger(change: (current: Ledger) => Ledger) {
  const commit = () => {
    const updated = change(readPaperLedger());
    localStorage.setItem(storageKey, JSON.stringify(updated));
    window.dispatchEvent(new Event(ledgerChange));
  };
  if (navigator.locks) await navigator.locks.request(storageKey, commit);
  else commit();
}
