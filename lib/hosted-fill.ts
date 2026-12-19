import type {Depth,Level} from "./poly-fill.ts";

// Devnet charges loan interest, no exchange fee. Verify the best levels
// independently of the UI preview without spawning Python in a Node function.
export function verifyDepth(book:Depth,quantity:number) {
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>10000)throw Error("Invalid quantity");
  function average(rows:Level[],direction:number){
    let remaining=quantity*1e6;
    let total=0n;
    for(const [price,size] of [...rows].sort((a,b)=>direction*(a[0]-b[0]))){
      if(!Number.isSafeInteger(price)||price<=0||price>=1e6||!Number.isSafeInteger(size)||size<=0)
        throw Error("Invalid order book");
      const used=Math.min(remaining,size);
      total+=BigInt(used)*BigInt(price);
      remaining-=used;
      if(!remaining)return Number(total)/1e12/quantity;
    }
    return null;
  }
  const price=average(book.asks,1);
  return price===null?{filled:false as const}:{filled:true as const,price,exitPrice:average(book.bids,-1)};
}
