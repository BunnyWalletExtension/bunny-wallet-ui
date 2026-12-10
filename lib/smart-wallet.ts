import { decimalUsdc, reserveUnits, usdcUnits } from "./lending.ts";

export type SmartWalletSnapshot = {
  owner: string;
  address: string;
  initialized: boolean;
  usdc: string;
  fundingUsdc: string;
  setupFee: string;
};

export type SmartAction = "create" | "fund" | "withdraw";

export function managedAmounts(balance: string, predictionPercent: number, budget = "") {
  const available = reserveUnits(balance);
  const allocated = budget.trim() === "" ? available : usdcUnits(budget);
  if (available === null || allocated === null || allocated > available) return null;
  const prediction = allocated * BigInt(predictionPercent) / 100n;
  return { prediction: decimalUsdc(prediction), idle: decimalUsdc(available - prediction) };
}
