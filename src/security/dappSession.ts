const ORIGINS = new Set(["http://127.0.0.1:5174", "http://localhost:5174"]);
export function dappIdentity(
  sender: {
    id?: string;
    url?: string;
    frameId?: number;
    tab?: { id?: number; url?: string };
  },
  extensionId: string
) {
  if (
    sender.id !== extensionId ||
    sender.frameId !== 0 ||
    !Number.isInteger(sender.tab?.id) ||
    !sender.url ||
    !sender.tab?.url
  )
    throw Error("Unauthorized dApp sender");
  const u = new URL(sender.url),
    tab = new URL(sender.tab.url);
  if (!ORIGINS.has(u.origin) || tab.origin !== u.origin)
    throw Error("This site is not enabled for the bank demo");
  return { tabId: sender.tab!.id!, origin: u.origin };
}
