import { useEffect, useState } from 'react';
import { COINS, PROTOCOL_BY_ID } from '../data/walletCatalog';
import type { CoinId, ProtocolId } from '../data/walletCatalog';
function Logo({src,label,className}:{src:string;label:string;className:string}){
    const [failed,setFailed]=useState(false);
    useEffect(()=>setFailed(false),[src]);
    return <span className={className} aria-hidden="true">{failed?<span>{label.slice(0,1)}</span>:<img src={src} alt="" width={38} height={38} decoding="async" onError={()=>setFailed(true)}/>}</span>;
}
/** Decorative alongside the visible coin/protocol name. No remote image requests. */
export function CoinLogo({id}:{id:CoinId}){const coin=COINS[id];return <Logo src={coin.logo} label={coin.symbol} className={`bw-token-mark ${id}`}/>;}
export function ProtocolLogo({id}:{id:ProtocolId}){const protocol=PROTOCOL_BY_ID[id];return <Logo src={protocol.logo} label={protocol.name} className={`bw-protocol-mark ${id}`}/>;}
