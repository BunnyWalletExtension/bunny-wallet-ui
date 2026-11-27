export type ManagedAction='register'|'revoke'|'fund';
export type ManagedStatus={owner:string;active:boolean;status:string;policy?:{mode?:string};reason?:string;error?:string|null;scannedAt?:number;lastSignature?:string};
export type ManagedConfig={agent:string;programId:string;network:string};
type Api=(route:string,body?:object)=>Promise<any>;
export function validateManagedRequest(p:Record<string,unknown>){
 if(!['register','revoke','fund'].includes(String(p.action)))throw Error('Unsupported Pro action');
 if(Object.keys(p).some(k=>!['walletId','action','confirmed'].includes(k)))throw Error('Pro manages all supported balances; no custom limits');
 if(p.confirmed!==true)throw Error('Review and confirm Pro permissions first');
 return p.action as ManagedAction;
}
export async function authorizeManaged({owner,action,api,execute,sign}:{owner:string;action:'register'|'revoke';api:Api;execute:(kind:'delegate'|'reclaim')=>Promise<unknown>;sign:(message:string)=>Promise<string>}){
 const config:ManagedConfig=await api('config');if(config.network!=='local-surfpool')throw Error('Only local Surfpool is supported');
 const policy=action==='register'?{mode:'full'}:undefined;
 const challenge=await api('challenge',{owner,action,policy});
 if(challenge.owner!==owner||challenge.agent!==config.agent||challenge.programId!==config.programId||challenge.network!==config.network||challenge.action!==action||!Number.isFinite(challenge.expiresAt)||Date.now()>challenge.expiresAt)throw Error('Bot challenge mismatch');
 const prefix='BunnyWallet managed smart wallet authorization\n';
 if(typeof challenge.message!=='string'||!challenge.message.startsWith(prefix))throw Error('Unrecognized authorization message');
 const signed=JSON.parse(challenge.message.slice(prefix.length));
 if(['id','owner','action','agent','programId','network','expiresAt'].some(k=>signed[k]!==challenge[k])||JSON.stringify(signed.policy)!==JSON.stringify(challenge.policy))throw Error('Authorization message does not match challenge');
 if(action==='register'&&(!challenge.policy||challenge.policy.mode!=='full'||Object.keys(challenge.policy).length!==1))throw Error('Bot changed full-balance authorization');
 if(action==='revoke'&&challenge.policy!==null)throw Error('Unexpected revocation policy');
 await execute(action==='register'?'delegate':'reclaim');
 const signature=await sign(challenge.message);
 return api('approve',{challengeId:challenge.id,signature}) as Promise<ManagedStatus>;
}
