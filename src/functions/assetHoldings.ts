import type {ChainState,EarnAsset,AssetHolding} from '../component/useSurfpoolWallet';
/** Portfolio value includes Earn; spendable value includes automatic redemption, net of Earn fees. */
export function assetHoldings(state:ChainState|null,asset:EarnAsset):AssetHolding|undefined{
 if(!state)return;
 if(state.holdings?.[asset])return state.holdings[asset];
 const available=state.balances?.[asset]??(asset==='USDC'?state.usdc:0),smartWallet=state.bankBalances?.[asset]??(asset==='USDC'?state.bankUsdc:0);
 const position=state.positions?.[asset],earn=position?.assets??(asset==='USDC'?state.assets:0),principal=position?.principal??(asset==='USDC'?state.principal:0);
 return {available,smartWallet,earn,total:available+smartWallet+earn,principal,unrealizedProfit:earn-principal};
}

export function spendableAsset(state:ChainState|null,asset:EarnAsset):number{
 const h=assetHoldings(state,asset);if(!h)return 0;if(h.spendable!==undefined)return h.spendable;
 const protocol=state?.positions?.[asset]?.protocol,fees=protocol?state?.earn?.fees[protocol]:null,bps=(state?.earn?.mode==='simple'?fees?.simpleBps:fees?.proBps)||0;
 return Math.max(0,h.total-Math.max(0,h.unrealizedProfit)*bps/10000);
}
