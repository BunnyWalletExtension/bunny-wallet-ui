import {studioMark,type StudioQuote} from "./studio-mark.ts";
import {markStatus,vaultHealth,type VaultPosition} from "./vault-health.ts";
import type {PortfolioPosition} from "./portfolio.ts";
import type {PaperMarketPosition} from "./strategies.ts";
import {midpoint} from "./poly-fill.ts";

export type ChainTrade=VaultPosition & {
  margin:string; fee:string; now:number; result:number; settled:boolean; liquidationBps:number|null;
  studio?:StudioQuote; settledAt?:number; title?:string; ticker?:string; conditionId:string;
};
export type Indicative={conditionId:string;observed:number;yes:number;yesBid:number};
export function portfolioTrade(p:ChainTrade,now:number,reference?:Indicative):PortfolioPosition {
  const studio=p.studio;
  const debt=BigInt(p.debt),face=BigInt(p.face),margin=BigInt(p.margin);
  const fee=BigInt(p.fee)+BigInt(studio?.feeMicros??0);
  const share=p.settled?BigInt(studio?.shareMicros??0):0n;
  const studioPrice=studio ? studioMark(studio.yes,p.yes,p.settled,p.liquidationBps) : null;
  const status=markStatus(p,now);
  const indicative=status && !p.settled && !p.resolved && now<p.close && reference?.conditionId===p.conditionId &&
    reference.observed<=now*1000 && reference.observed>(now-30)*1000 && reference.observed>p.observed*1000
    ? midpoint(reference.yesBid,reference.yes,"YES"):null;
  const exited=p.settled && p.liquidationBps!=null && p.liquidationBps>10000;
  const held=exited?p.liquidationBps!-10001:null;
  const mark=studioPrice!==null ? Math.round((p.yes?studioPrice:100-studioPrice)*100) : held!=null?(p.yes?held:10000-held):p.liquidationBps ?? (indicative!==null?Math.round(indicative*10000):p.yesBps);
  const priced=studioPrice!==null || p.liquidationBps!=null || indicative!==null || (p.observed>p.opened && p.observed<=now);
  const health=vaultHealth(face,debt,p.yes,mark);
  const sideBps=p.yes?mark:10000-mark;
  const bid=priced ? sideBps/10000 : null;
  const marked=face*BigInt(sideBps)/10000n;
  const equity=marked>debt ? marked-debt : 0n;
  const capital=margin+fee;
  const title=studio?.title || p.title || p.market.slice(0,6)+"…"+p.market.slice(-4);
  const order:PaperMarketPosition={
    id:p.id,conditionId:p.conditionId,ticker:p.ticker??p.market,title,side:p.yes?"YES":"NO",quantity:Number(face)/1e6,
    costCents:Number(margin+debt)/10000,fee:Number(fee)/10000,leverage:Math.round(Number(margin+debt)/Number(margin)),
    closeAt:new Date(p.close*1000).toISOString(),openedAt:p.opened*1000
  };
  const source=studio ? (studio.copied?"Copy Trade · Copied":"Copy Trade · Direct") : indicative!==null?"Indicative":status ?? "Oracle";
  const base={id:"devnet:"+p.id,title,order,capital:Number(capital)/10000,bid,detail:studio ? source : "Devnet · "+(p.ticker??p.market.slice(0,8)),
    chain:{id:p.id,source,studio,health:!status && !p.settled ? health:null,trigger:health?.trigger,debt:p.debt,fee:p.fee,margin:p.margin}};
  if(!p.settled)return {...base,closed:false,pnl:bid==null?null:Number(equity-capital)/10000};
  const liquidated=p.liquidationBps!=null;
  const outcome=exited?"Closed":liquidated?"Liquidated":p.result===1?"YES":p.result===2?"NO":"Refund";
  const payout=liquidated?equity:!p.result?margin:outcome===order.side?face-debt:0n;
  if(liquidated)order.exit=bid??undefined;
  if(outcome==="YES" || outcome==="NO")order.result=outcome;
  return {...base,closed:true,settledAt:p.settledAt,pnl:Number(payout-capital-share)/10000,outcome};
}
