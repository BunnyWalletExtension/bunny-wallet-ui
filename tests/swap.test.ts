import assert from 'node:assert/strict';
import {swapAmountUnits,assertSwapQuote,validSwapId,type SwapQuote} from '../src/security/swap';
assert.equal(swapAmountUnits('0.000001','USDC'),1n);assert.throws(()=>swapAmountUnits('0.0000001','USDC'));assert.throws(()=>swapAmountUnits('1e3','SOL'));
const quote:SwapQuote={id:'310ac023-ae41-47a0-92be-7a9546a7f764',owner:'owner',inputAsset:'USDC',outputAsset:'SOL',inputAmount:'1.000000',inputUnits:'1000000',outputAmount:'0.010000000',minimumReceived:'0.009950000',slippageBps:50,priceImpactPct:0,provider:'Raydium',expiresAt:Date.now()+30000,network:'local-surfpool',route:['pool']};
assertSwapQuote(quote,'owner','USDC','SOL','1',50);assert(validSwapId(quote.id));assert(!validSwapId('arbitrary'));
for(const patch of [{owner:'other'},{inputUnits:'2000000'},{network:'mainnet'},{expiresAt:Date.now()-1},{minimumReceived:'1.000000000'},{minimumReceived:'0.009000000'},{id:'invalid'}])assert.throws(()=>assertSwapQuote({...quote,...patch},'owner','USDC','SOL','1',50));
console.log('PASS swap signing scope, quote expiry, network/owner binding and token precision');
