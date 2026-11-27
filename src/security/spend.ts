export type FundingSources={fromWallet:string;fromSmartWallet:string;fromEarn:string;estimatedEarnFee:string;earnFeeBps:number;asset:string;protocol:string|null};
export type SpendPreview=FundingSources&{id:string;expiresAt:number;networkFee?:string};
