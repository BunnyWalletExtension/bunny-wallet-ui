type Position = {
  owner: string;
  leader: string | null;
  copied: string | null;
  closed: boolean;
};

export function copyTabs<T extends Position>(rows: T[], address: string, isLead: boolean) {
  const mine = rows.filter((p) => p.owner === address);
  const active = mine.filter((p) => !p.closed);
  const direct = active.filter((p) => !p.copied);
  const copied = active.filter((p) => p.copied);
  const copies = rows.filter((p) => p.leader === address && p.owner !== address && p.copied);
  const tabs: Record<string, T[]> = {};
  if (isLead) {
    tabs.Positions = direct;
    tabs["Copier positions"] = copies.filter((p) => !p.closed);
  }
  if (!isLead || copied.length) tabs["Copied positions"] = copied;
  // Keep independent orders and positions left open after leaving the lead role accessible.
  if (!isLead && direct.length) tabs["Direct orders"] = direct;
  tabs.History = mine.filter((p) => p.closed);
  return { mine, active, copies, tabs };
}
