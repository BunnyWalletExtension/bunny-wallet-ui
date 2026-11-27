import BunnyMascot from './component/BunnyMascot';
import { useState } from 'react';
import { localTestKey } from './surfpoolTestSession';
import { store } from './redux/store';
import { changeWallets, changeIndexWallet } from './redux/slices/walletsSlice';
import { changePage } from './redux/slices/pageSlice';
import App from './App';
import {selectNetwork} from './redux/slices/chainSlice';
import {requireNetwork} from './networks/catalog';
import './App.css';
if (localTestKey) {
    store.dispatch(changeWallets([{id:'temporary-preview',name:'My Bunny wallet',publicKey:localTestKey.publicKey.toBase58()}]));
    store.dispatch(changeIndexWallet(0));
    store.dispatch(changePage('token-page'));
    let network='surfpool';try{network=requireNetwork(new URLSearchParams(location.search).get('network')||localStorage.getItem('bunny.network')||'surfpool').id;}catch{}store.dispatch(selectNetwork(network));
}
export default function LocalSurfpoolTest() {
    const [motion, setMotion] = useState(true);
    return <div className="bunny-playground" data-motion={motion?'on':'off'}>
        <aside className="bunny-story"><a className="bunny-wordmark" href="?surfpoolTest=1"><span className="bunny-logo-mark">b.</span>bunny<span className="bunny-wordmark-light">wallet</span></a>
            <div className="bunny-story-copy"><span className="bunny-kicker">A LITTLE HOP. A SMARTER WALLET.</span><h1>Let your money<br/>find its <em>happy place.</em></h1><p>Your assets, your decisions. A little bunny to help you along the way.</p></div>
            <div className="bunny-orbit"><span className="bunny-orbit-label">Made for your next move</span><BunnyMascot/><span className="bunny-floating-pill"><span/>Your keys. Your world.</span></div>
            <div className="bunny-story-footer"><span className="bunny-local-dot"/>Wallet preview<span>Built to explore.</span></div>
        </aside>
        <div className="bunny-device"><App onMotionChange={setMotion}/><p className="bunny-session-note">Temporary wallet · resets on reload</p></div>
    </div>;
}
