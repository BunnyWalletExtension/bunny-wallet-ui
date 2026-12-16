export const TEST_DEPOSIT = "0.01";
export type DemoFill = { order_id:string; fill_count:string; remaining_count:string };
export function fillState(result:DemoFill, quantity:number) {
  if (!result || typeof result.order_id!=="string" || !result.order_id.trim() ||
    !Number.isSafeInteger(quantity) || quantity<=0 || typeof result.fill_count!=="string" ||
    !/^\d+(\.0+)?$/.test(result.fill_count) || typeof result.remaining_count!=="string" ||
    !/^0(\.0+)?$/.test(result.remaining_count)) return "unknown";
  if (Number(result.fill_count)===0) return "refund";
  return Number(result.fill_count)===quantity ? "filled" : "unknown";
}
export type Hold = {id:string; ticker:string; side:string; state:string; amount:string};
