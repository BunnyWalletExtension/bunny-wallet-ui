import { execFile } from "node:child_process";
import { join } from "node:path";
import type { Depth } from "./poly-fill.ts";

export type Execution={filled:false}|{
  filled:true; shares:number; price:number; costCents:number; fee:number; feeCents:number;
  slippageBps:number; levels:number; exitPrice:number|null; exitFee:number|null;
};

// One isolated process per confirmation. Never pass application secrets to the simulator.
export function runTrader(book:Depth,quantity:number,rate:number):Promise<Execution>{
  const input=JSON.stringify({...book,quantity,rate});
  if(input.length>131072)throw Error("Order book too large");
  return new Promise((resolve,reject)=>{
    const runner=execFile("python3",["-ISB",join(process.cwd(),"api/pm_fill.py")],{
      encoding:"utf8",env:{PATH:process.env.PATH,NODE_ENV:process.env.NODE_ENV},timeout:4000,maxBuffer:16384
    },(err,out)=>{
      if(err)return reject(Error("Paper engine unavailable"));
      try{resolve(JSON.parse(out))}catch{reject(Error("Invalid paper fill"))}
    });
    runner.stdin?.on("error",reject);
    runner.stdin?.end(input);
  });
}
