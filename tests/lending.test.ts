import assert from "node:assert/strict";
import { test } from "node:test";
import { decimalUsdc, planIdleLending, usdcUnits, vaultDeposit, type LiveLending } from "../lib/lending.ts";
import { mainnetWallet } from "../lib/lending-server.ts";
import { managedAmounts } from "../lib/smart-wallet.ts";

test("lending amounts round-trip in exact USDC base units", () => {
  assert.equal(usdcUnits("1.000001"), 1_000_001n);
  assert.equal(usdcUnits("0.000001"), 1n);
  assert.equal(decimalUsdc(1_230_000n), "1.23");
  assert.equal(decimalUsdc(0n), "0");
  for (const amount of ["0", "-1", "1e3", "1.0000001", "2,500", "18446744073709551615"]) {
    assert.equal(usdcUnits(amount), null, amount);
  }
});

test("lending only builds for well-formed Solana signing accounts", () => {
  const wallet = "9a7qBeHBtjKk46YhfPJmBQG5zPmk4TcqpYbdJmJqcMup";
  assert.equal(mainnetWallet(wallet)?.toBase58(), wallet);
  assert.equal(mainnetWallet("https://example.com/wallet"), null);
  assert.equal(mainnetWallet(1), null);
});

test("idle routing preserves the wallet reserve and picks the highest eligible fresh rate", () => {
  const snapshot: LiveLending = { available: "500.000001", rates: {
    jupiter: { baseRate: 0.032, observedAt: 1000 },
    kamino: { baseRate: 0.034, observedAt: 1500 },
  } };
  assert.deepEqual(planIdleLending(snapshot, "125", undefined, 2000),
    { state: "ready", lender: "kamino", amount: "375.000001", reserve: "125", baseRate: 0.034 });
  assert.deepEqual(planIdleLending(snapshot, "125", ["jupiter"], 2000),
    { state: "ready", lender: "jupiter", amount: "375.000001", reserve: "125", baseRate: 0.032 });
  assert.equal(planIdleLending(snapshot, "500", undefined, 2000).state, "ready");
  assert.equal(planIdleLending(snapshot, "500", ["kamino"], 2000).state, "noRoute");
  assert.equal(planIdleLending(snapshot, "500.000001", undefined, 2000).state, "noIdle");
  assert.equal(planIdleLending(snapshot, "125", undefined, 122_000).state, "noRoute");
  assert.equal(planIdleLending(snapshot, "-5", undefined, 2000).state, "invalidReserve");
});

test("a managed plan sizes prediction exposure from the chosen budget and accounts for every remaining unit", () => {
  assert.deepEqual(managedAmounts("500.000001", 25, "300"), { prediction: "75", idle: "425.000001" });
  assert.deepEqual(managedAmounts("500.000001", 25), { prediction: "125", idle: "375.000001" });
  assert.equal(managedAmounts("500", 25, "501"), null);
  assert.equal(managedAmounts("500", 25, "2e1"), null);
});

test("Vault deposits the requested amount independently of an existing position", () => {
  const snapshot: LiveLending = {
    available: "125.123456", positions: { kamino: { usdc: "70" }, jupiter: null },
    rates: { kamino: { baseRate: 0.04, observedAt: 1000 }, jupiter: { baseRate: 0.08, observedAt: 1000 } },
  };
  const { plan } = vaultDeposit(snapshot, "25.123456", 2000);
  assert.deepEqual(plan, { state: "ready", amount: "25.123456", reserve: "100", lender: "kamino", baseRate: 0.04 });
  assert.equal(vaultDeposit(snapshot, "125.123456", 2000).plan?.reserve, "0");
  assert.equal(vaultDeposit(snapshot, "0.1", 2000).plan?.reserve, "125.023456");
  for (const amount of ["0", "-1", "0.099999", "0.1000001", "125.123457"]) {
    assert.ok(vaultDeposit(snapshot, amount, 2000).error);
  }
  assert.ok(vaultDeposit(snapshot, "5", 122000).error);
  assert.ok(vaultDeposit({ ...snapshot, available: null }, "5", 2000).error);
  assert.ok(vaultDeposit({ ...snapshot, rates: { ...snapshot.rates, kamino: null } }, "5", 2000).error);
});
