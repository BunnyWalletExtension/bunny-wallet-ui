export const LIMIT=20_000_000;
export const DURATION=3600_000;
export const TEST_POOL="8AwNnybS36WTquqJxRhb9QgRzvrFgd6ZJLxRoE684XtW";

export function reserveOracleCost(pool:string,started:number,now:number,reserved:number,fee:number|null,rent:number){
  if(pool!==TEST_POOL || !Number.isSafeInteger(started) || !Number.isSafeInteger(now) ||
     now<started || now>=started+DURATION)throw Error("Oracle outside session");
  if(fee===null || fee<=0 || ![fee,rent,reserved].every(v=>Number.isSafeInteger(v)&&v>=0) ||
    fee+rent+reserved>LIMIT)throw Error("Oracle cost limit");
  return fee+rent+reserved;
}
