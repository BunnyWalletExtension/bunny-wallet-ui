"use client";

import { ChevronDown } from "lucide-react";
import { useRouter } from "next/navigation";

export function NetworkPicker({vault=false,mainnet=false,disabled=false,devnetAvailable=true}:
  {vault?:boolean;mainnet?:boolean;disabled?:boolean;devnetAvailable?:boolean}) {
  const router=useRouter();
  return <label className="network-picker">
    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#51e2b6" d="M5 3h18l-4 4H1z"/>
      <path fill="#73abc9" d="M1 10h18l4 4H5z"/>
      <path fill="#a98aff" d="M5 17h18l-4 4H1z"/>
    </svg>
    <select aria-label="Network" value={mainnet?"mainnet":"devnet"} disabled={disabled}
      onChange={e=>{
        if(vault)router.push(e.target.value==="mainnet"?"/vault?network=mainnet":"/vault");
      }}>
      <option value="devnet" disabled={!devnetAvailable}>SolDevnet</option>
      <option value="mainnet" disabled={!vault}>{vault?"SolMainnet":"SolMainnet · Vault only"}</option>
    </select>
    <ChevronDown size={14} aria-hidden="true"/>
  </label>;
}
