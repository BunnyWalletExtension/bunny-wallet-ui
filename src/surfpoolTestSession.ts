import { Keypair } from '@solana/web3.js';
// Disposable development session: no password, seed phrase or browser storage.
export const localTestKey = import.meta.env.DEV
    && ['127.0.0.1', 'localhost'].includes(location.hostname)
    && new URLSearchParams(location.search).get('surfpoolTest') === '1'
    ? Keypair.generate() : null;
