// tUSD has 6 decimal places. Integer micro-units keep even one-contract rewards exact.
export function postBill(qty: number, price: number, own: boolean) {
  if (!Number.isInteger(qty) || qty < 1 || qty > 1000 || !Number.isInteger(price) || price < 1 || price > 99)
    throw Error("Invalid shared position order");
  const cost = qty * price * 10000;
  const fee = cost / 100;
  const reward = own ? 0 : fee / 5;
  return { cost, fee, reward, remaining: fee - reward, total: cost + fee };
}
