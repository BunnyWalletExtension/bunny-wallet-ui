import {store} from '../redux/store';
import {setUnlocked} from '../redux/slices/sessionSlice';
import {changeWallets,changeIndexWallet} from '../redux/slices/walletsSlice';
import {changePage} from '../redux/slices/pageSlice';
import type {VaultStatus} from './client';
export function clearVaultUI(){store.dispatch(setUnlocked(false));store.dispatch(changeWallets([]));store.dispatch(changeIndexWallet(-1));store.dispatch(changePage('login-page'));}
export function applyVaultStatus(s:VaultStatus){
    if(!s.unlocked){clearVaultUI();return;}
    const state=store.getState();
    if(JSON.stringify(state.wallets.value)!==JSON.stringify(s.wallets))store.dispatch(changeWallets(s.wallets));
    if(state.wallets.indexWallet!==s.indexWallet)store.dispatch(changeIndexWallet(s.indexWallet));
    store.dispatch(setUnlocked(true));
    if(!s.wallets.length)store.dispatch(changePage('add-wallet-page'));
    else if(['login-page','add-wallet-page'].includes(state.page.value))store.dispatch(changePage('token-page'));
}
