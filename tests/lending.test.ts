import assert from "node:assert/strict";
import { test } from "node:test";
import { decimalUsdc, usdcUnits } from "../lib/lending.ts";
import { mainnetWallet } from "../lib/lending-server.ts";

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
