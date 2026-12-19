import { decimalUsdc } from "./lending.ts";

// Anchor burns shares for open(), whereas withdraw() consumes idle vault tokens first.
export function poolBalances(assets:bigint,loans:bigint,shares:bigint,owned:bigint,idle:bigint){
  if(loans>assets || owned>shares || [assets,loans,shares,owned,idle].some(n=>n<0n))
    throw Error("Inconsistent pool balances");
  const free=assets-loans;
  const supplied=shares?owned*assets/shares:0n;
  return {
    supplied:decimalUsdc(supplied),idle:decimalUsdc(idle),claim:decimalUsdc(supplied+idle),
    withdrawable:decimalUsdc(idle+(supplied<free?supplied:free)),
    liquid:decimalUsdc(free),shares:decimalUsdc(owned),
    shareValue:shares?Number(assets)/Number(shares):1,
    utilization:assets?Number(loans)/Number(assets):0,
  };
}
