import solLogo from '../assets/logos/coins/sol.png';
import usdcLogo from '../assets/logos/coins/usdc.png';
import usdtLogo from '../assets/logos/coins/usdt.svg';
import jupiterLogo from '../assets/logos/protocols/jupiter.png';
import saveLogo from '../assets/logos/protocols/save.png';
import wasabiLogo from '../assets/logos/protocols/wasabi.png';

export type CoinId = 'sol' | 'wsol' | 'usdc' | 'usdt';
export type ProtocolId = 'jupiter' | 'save' | 'wasabi';
export type IntegrationStatus = 'connected' | 'sdk-configured' | 'contract-only';
export interface CoinDefinition {
    id: CoinId;
    symbol: string;
    name: string;
    decimals: number;
    kind: 'native' | 'spl-token';
    /** Native SOL has no SPL mint. wSOL is a distinct asset with its own mint. */
    mint: string | null;
    logo: string;
    logoSource: string;
    status: IntegrationStatus;
    walletEnabled: boolean;
    configuredProtocols: readonly ProtocolId[];
}
export interface ProtocolDefinition {
    id: ProtocolId;
    name: string;
    programId: string;
    logo: string;
    website: string;
    logoSource: string;
    status: IntegrationStatus;
    depositEnabled: boolean;
    sdkAssets: readonly CoinId[];
}

export const COINS = {
    sol: { id:'sol', symbol:'SOL', name:'Solana', decimals:9, kind:'native', mint:null, logo:solLogo, logoSource:'https://github.com/solana-labs/token-list', status:'connected', walletEnabled:true, configuredProtocols:[] },
    wsol: { id:'wsol', symbol:'wSOL', name:'Wrapped SOL', decimals:9, kind:'spl-token', mint:'So11111111111111111111111111111111111111112', logo:solLogo, logoSource:'https://github.com/solana-labs/token-list', status:'connected', walletEnabled:true, configuredProtocols:['jupiter','save','wasabi'] },
    usdc: { id:'usdc', symbol:'USDC', name:'USD Coin', decimals:6, kind:'spl-token', mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', logo:usdcLogo, logoSource:'https://github.com/solana-labs/token-list', status:'connected', walletEnabled:true, configuredProtocols:['jupiter','save','wasabi'] },
    usdt: { id:'usdt', symbol:'USDT', name:'Tether USD', decimals:6, kind:'spl-token', mint:'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB', logo:usdtLogo, logoSource:'https://tether.to/', status:'connected', walletEnabled:true, configuredProtocols:['jupiter','save'] },
} as const satisfies Record<CoinId,CoinDefinition>;

export const PROTOCOL_BY_ID = {
    jupiter: { id:'jupiter', name:'Jupiter', programId:'jup3YeL8QhtSx1e253b2FDvsMNC87fDrgQZivbrndc9', logo:jupiterLogo, website:'https://jup.ag/lend', logoSource:'https://jup.ag/favicon-96x96.png?v=3', status:'connected', depositEnabled:true, sdkAssets:['usdc','usdt','wsol'] },
    save: { id:'save', name:'Save', programId:'So1endDq2YkqhipRh3WViPa8hdiSpxWy6z3Z6tMCpAo', logo:saveLogo, website:'https://save.finance', logoSource:'https://d22m18a7q7pf6d.cloudfront.net/favicon-96x96.png', status:'connected', depositEnabled:true, sdkAssets:['wsol','usdc','usdt'] },
    wasabi: { id:'wasabi', name:'Wasabi', programId:'spicyTHtbmarmUxwFSHYpA8G4uP2nRNq38RReMpoZ9c', logo:wasabiLogo, website:'https://wasabi.xyz', logoSource:'https://wasabi.xyz/favicon-96x96.png', status:'connected', depositEnabled:true, sdkAssets:['usdc','wsol'] },
} as const satisfies Record<ProtocolId,ProtocolDefinition>;

/** These lists describe code coverage; on-chain allowed-token/lock checks still apply. */
export const COIN_CATALOG: readonly CoinDefinition[] = Object.values(COINS);
export const WALLET_COINS = COIN_CATALOG.filter(coin=>coin.walletEnabled);
export const SUPPORTED_PROTOCOLS: readonly ProtocolDefinition[] = Object.values(PROTOCOL_BY_ID);
export const COIN_BY_MINT = new Map(COIN_CATALOG.filter(coin=>coin.mint!==null).map(coin=>[coin.mint!,coin]));
