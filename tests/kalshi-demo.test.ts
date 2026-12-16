import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPairSync, verify, constants } from "node:crypto";
import { demoOrder } from "../lib/kalshi-demo.ts";
import { demoRequest, importDemoKey } from "../lib/kalshi-client.ts";
import { POST } from "../app/api/kalshi-demo/route.ts";

const order = {ticker:"TEST-01",side:"NO" as const,price:0.325,quantity:5,id:crypto.randomUUID()};
test("V2 limit orders use the YES book with no leverage",()=>{
  assert.equal(demoOrder(order).price,"0.6750");
  assert.equal(demoOrder(order).side,"ask");
  assert.equal(demoOrder({...order,side:"YES"}).price,"0.3250");
  assert.equal(demoOrder({...order,side:"YES"}).side,"bid");
  assert.equal(demoOrder(order).time_in_force,"fill_or_kill");
  for(const price of [0,1,0.00123,NaN])assert.throws(()=>demoOrder({...order,price}));
  assert.throws(()=>demoOrder({...order,quantity:-1}));
});

test("per-tab RSA keys sign demo paths without sending key material",async t=>{
  const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  let calls=0;
  t.mock.method(globalThis,"fetch",async(url:string|URL,init:RequestInit)=>{
    if(url==="/api/kalshi-demo"){
      const headers=new Headers(init.headers);
      headers.set("sec-fetch-site","same-origin");
      assert(!String(init.body).includes("PRIVATE KEY"));
      return POST(new Request("http://localhost/api/kalshi-demo",{...init,headers}));
    }
    const target=new URL(url);
    assert.equal(target.origin,"https://external-api.demo.kalshi.co");
    const headers=new Headers(init.headers);
    const message=headers.get("kalshi-access-timestamp")!+init.method+target.pathname;
    assert(verify("sha256",Buffer.from(message),{key:publicKey,padding:constants.RSA_PKCS1_PSS_PADDING,saltLength:32},
      Buffer.from(headers.get("kalshi-access-signature")!,"base64")));
    if(init.method==="POST"){
      assert.equal(target.pathname,"/trade-api/v2/portfolio/events/orders");
      assert.deepEqual(JSON.parse(String(init.body)),demoOrder(order));
    }
    calls++;
    return Response.json({});
  });
  for(const type of ["pkcs1","pkcs8"] as const){
    const auth=await importDemoKey("test",privateKey.export({type,format:"pem"}).toString());
    assert.equal(auth.key.extractable,false);
    await demoRequest(auth,"balance");
    await demoRequest(auth,"positions",{cursor:"one"});
    await assert.rejects(demoRequest(auth,"order",{order}),/reservation required/);
  }
  assert.equal(calls,4);
});
