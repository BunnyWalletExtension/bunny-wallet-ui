import type {FundingSources} from './spend';
export type SwapAsset='SOL'|'USDC'|'USDT'|'WSOL';
export const SWAP_ASSETS:SwapAsset[]=['SOL','USDC','USDT','WSOL'];
export const swapDecimals=(asset:SwapAsset)=>asset==='SOL'||asset==='WSOL'?9:6;
export type SwapQuote={funding?:FundingSources;id:string;owner:string;inputAsset:SwapAsset;outputAsset:SwapAsset;inputAmount:string;inputUnits:string;outputAmount:string;minimumReceived:string;slippageBps:number;priceImpactPct:number|null;provider:string;expiresAt:number;network:string;route:string[]};
export function swapAmountUnits(amount:string,asset:SwapAsset){
 const d=swapDecimals(asset);if(!new RegExp(`^\\d{1,12}(\\.\\d{1,${d}})?$`).test(amount))throw Error(`Use up to ${d} decimal places.`);
 const [w,f='']=amount.split('.'),units=BigInt(w)*10n**BigInt(d)+BigInt(f.padEnd(d,'0'));if(units<=0n||units>18446744073709551615n)throw Error('Enter a positive amount within the token limit.');return units;
}
export function assertSwapQuote(q:SwapQuote,owner:string,input:SwapAsset,output:SwapAsset,amount:string,slippage:number){
 if(q.owner!==owner||q.network!=='local-surfpool'||q.inputAsset!==input||q.outputAsset!==output||q.inputUnits!==String(swapAmountUnits(amount,input))||q.slippageBps!==slippage||!Number.isFinite(q.expiresAt)||q.expiresAt<=Date.now())throw Error('Quote changed or expired. Get a new quote.');
 const minimum=swapAmountUnits(q.minimumReceived,output),received=swapAmountUnits(q.outputAmount,output);
 if(!validSwapId(q.id)||minimum>received||minimum<received*BigInt(10000-slippage)/10000n)throw Error('Invalid quote minimum or ID.');
}
export function validSwapId(value:unknown){return typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);}
