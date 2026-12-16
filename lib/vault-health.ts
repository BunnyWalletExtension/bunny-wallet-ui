// USDC base units and integer oracle ticks. Mirror Health::new in bunny-vault.
const SCALE = 10_000n;
const MAINTENANCE = 11_500n;
export const MAX_AGE = 30;

export function vaultHealth(face: bigint, debt: bigint, yes: boolean, yesBps: number) {
  if (face <= debt || debt < 0n || !Number.isInteger(yesBps) || yesBps < 0 || yesBps > 10000)
    throw new Error("Invalid position or mark");
  if (!debt) return null;
  const price = yes ? yesBps : 10000 - yesBps;
  const value = face * BigInt(price);
  const required = debt * MAINTENANCE;
  const trigger = Number(required / face);
  return {
    price, trigger, yesTrigger: yes ? trigger : 10000 - trigger,
    liquidatable: value <= required,
    hf: Number(value) / Number(required),
    ltv: value ? Number(debt * SCALE) / Number(value) : Infinity,
    buffer: value ? Number(value - required) / Number(value) : null,
    marked: value / SCALE,
    maintenance: (required + SCALE - 1n) / SCALE,
  };
}

export type VaultPosition = {
  id: string; market: string; yes: boolean; face: string; debt: string;
  yesBps: number; opened: number; observed: number; close: number; resolved: boolean;
};

export function markStatus(p: VaultPosition, now: number) {
  if (p.resolved || now >= p.close) return "Awaiting settlement";
  if (p.observed <= p.opened || p.observed > now) return "Waiting for a valid oracle price";
  if (now - p.observed > MAX_AGE) return "Stale oracle price";
  return null;
}
