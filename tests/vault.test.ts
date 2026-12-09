import assert from "node:assert/strict";
import { test } from "node:test";
import { tierCapital } from "../lib/products.ts";
import { emptyLedger } from "../lib/strategies.ts";
import { deployVault, paperTransfer, quoteVault, settleVault, vaultFor, vaultProfiles, type VaultProfile } from "../lib/vault.ts";

function funded(amount = 100_000) {
  return paperTransfer(emptyLedger(), "deposit", amount, "deposit");
}

test("each objective gives a distinct tranche mix and holds the unallocated demo USDC", () => {
  const objectives = Object.keys(vaultProfiles) as VaultProfile[];
  const quotes = objectives.map((objective) => quoteVault(funded(), objective, "medium"));
  assert.deepEqual(quotes.map((quote) => quote.lines.map(({ tier, amount }) => [tier, amount])), [
    [["senior", 10_000]],
    [["senior", 15_000], ["mezzanine", 10_000]],
    [["senior", 7_500], ["mezzanine", 15_000], ["junior", 27_500]],
  ]);
  for (const quote of quotes) {
    assert.equal(quote.lines.reduce((total, line) => total + line.amount, 0), quote.prediction);
    assert.equal(quote.lending + quote.prediction, quote.budget);
    assert.equal(quote.basketId, "technology-calendar");
    assert.equal(quote.interest, 0);
  }
});

test("horizon, minimum funding and tier capacity constrain the quote", () => {
  const short = quoteVault(funded(), "speculation", "short");
  assert.equal(short.basketId, "macro-signals");
  assert.equal(quoteVault(funded(), "speculation", "long").basketId, "technology-calendar");

  const small = quoteVault(funded(2_500), "income", "medium");
  assert.equal(small.basketId, undefined);
  assert.deepEqual(small.lines, []);
  assert.equal(small.lending, 2_500);
  assert.throws(() => quoteVault(funded(2_499), "income", "short"), /25 paper USDC/);

  const topup = paperTransfer(emptyLedger(), "topup", 5_000_000, "topup");
  const large = quoteVault(paperTransfer(topup, "deposit", 5_000_000, "large"), "speculation", "medium");
  assert.ok(large.lines.every(({ tier, amount }) => amount <= tierCapital(tier)));
  assert.ok(large.prediction < large.budget / 2);
  assert.equal(large.lending + large.prediction, large.budget);
});

test("wallet and vault lifecycle conserves funds and repeated actions credit once", () => {
  const wallet = paperTransfer(emptyLedger(), "topup", 20_000, "topup");
  assert.equal(paperTransfer(wallet, "topup", 20_000, "topup"), wallet);
  const deposit = paperTransfer(wallet, "deposit", 50_000, "fund");
  assert.equal(deposit.cash, 70_000);
  const quote = quoteVault(deposit, "balanced", "medium");
  const updated = paperTransfer(deposit, "deposit", 10_000, "pending");
  assert.throws(() => deployVault(updated, quote, "cycle", 101), /balances changed/);

  const active = deployVault(deposit, quote, "cycle", 101);
  assert.equal(vaultFor(active).available, 0);
  assert.equal(deployVault(active, quote, "cycle", 102), active);
  assert.throws(() => paperTransfer(active, "withdraw", 100, "early"), /liquid balance/);
  const activeWithDeposit = paperTransfer(active, "deposit", 10_000, "pending");
  const settled = settleVault(activeWithDeposit, "cycle", "mixed");
  assert.equal(settleVault(settled, "cycle", "best"), settled);
  const receipt = vaultFor(settled).receipts[0];
  assert.equal(receipt.total, quote.predictionProceeds.mixed + quote.lending + quote.interest);
  assert.equal(receipt.pnl, receipt.total - 50_000);
  assert.equal(vaultFor(settled).available, 10_000 + receipt.total);
  const withdrawn = paperTransfer(settled, "withdraw", 10_000 + receipt.total, "withdraw");
  assert.equal(vaultFor(withdrawn).available, 0);
  assert.equal(withdrawn.cash, wallet.cash + receipt.pnl);
});
