import { runTrader } from "../../../lib/pm-trader-server";

export const runtime="nodejs";
let running=0;

export async function POST(request:Request){
  if(process.env.VERCEL || request.headers.get("sec-fetch-site")!=="same-origin")
    return Response.json({error:"Local simulation only"},{status:403});
  const size=Number(request.headers.get("content-length"));
  if(!(size>0 && size<=131072))return Response.json({error:"Invalid snapshot size"},{status:413});
  const body=await request.json().catch(()=>null);
  if(!Array.isArray(body?.asks)||!Array.isArray(body?.bids)||!Number.isInteger(body.quantity) ||
    body.quantity<1||body.quantity>10000||typeof body.rate!=="number"||body.rate<0||body.rate>1)
    return Response.json({error:"Invalid order"},{status:400});
  if(running>=4)return Response.json({error:"Simulator busy"},{status:429});
  running++;
  try{
    return Response.json(await runTrader({asks:body.asks,bids:body.bids},body.quantity,body.rate),
      {headers:{"Cache-Control":"no-store"}});
  }catch{
    return Response.json({error:"Simulation unavailable"},{status:503});
  }finally{running--}
}
