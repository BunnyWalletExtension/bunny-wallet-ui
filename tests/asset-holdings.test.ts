import assert from 'node:assert/strict';
import {assetHoldings,spendableAsset} from '../src/functions/assetHoldings';
import type {ChainState} from '../src/component/useSurfpoolWallet';
const state={usdc:0,bankUsdc:0,assets:100,principal:100,balances:{USDC:0,USDT:20,WSOL:.5},bankBalances:{USDC:0,USDT:3,WSOL:.1},positions:{USDC:{assets:100,principal:100,shares:'500'},USDT:{assets:27,principal:25,shares:'900'},WSOL:{assets:1.4,principal:1.2,shares:'10'}}} as unknown as ChainState;
assert.equal(assetHoldings(state,'USDC')?.total,100); // Deposit stays owned, even with zero liquid tokens.
const grown=structuredClone(state);grown.positions!.USDC.assets=107;
assert.equal(assetHoldings(grown,'USDC')?.total,107);assert.equal(assetHoldings(grown,'USDC')?.unrealizedProfit,7);assert.equal(assetHoldings(grown,'USDC')?.available,0);
assert.equal(assetHoldings(state,'USDT')?.total,50);assert.equal(assetHoldings(state,'USDT')?.unrealizedProfit,2);
assert.equal(assetHoldings(state,'WSOL')?.total,2); // Native SOL is separate; shares/principal are not added twice.
const pending=structuredClone(state);pending.positions!.USDC.assets=0;pending.positions!.USDC.principal=0;pending.bankBalances!.USDC=100;
assert.equal(assetHoldings(pending,'USDC')?.total,100);
const redeemed=structuredClone(state);redeemed.balances!.USDC=100;redeemed.positions!.USDC.assets=0;redeemed.positions!.USDC.principal=0;
assert.equal(assetHoldings(redeemed,'USDC')?.total,100);
assert.equal(assetHoldings(null,'USDC'),undefined);
console.log('PASS owned assets: deposits stay in Assets, accrued returns, pending bank funds, withdrawal and no double counting');

const feesState=structuredClone(grown);feesState.earn={mode:'pro',fees:{jupiter:{simpleBps:500,proBps:1000}}} as any;feesState.positions!.USDC.protocol='jupiter';
assert.equal(spendableAsset(feesState,'USDC'),106.3);assert.equal(assetHoldings(feesState,'USDC')?.total,107);
console.log('PASS Earn remains spendable after exit fees without changing gross ownership');
