import { demoPaths, demoRoot, type DemoAction, type DemoOrder } from "./kalshi-demo.ts";

export type DemoKey = { id: string; key: CryptoKey };

// Web Crypto imports PKCS#8. Wrap an RSA PKCS#1 file in its PKCS#8 envelope.
function wrap(tag: number, bytes: Uint8Array) {
  return new Uint8Array([tag, 0x82, bytes.length >> 8, bytes.length & 255, ...bytes]);
}

export async function importDemoKey(id: string, pem: string): Promise<DemoKey> {
  const match = pem.trim().match(/^-----BEGIN (RSA )?PRIVATE KEY-----([A-Za-z0-9+/=\s]+)-----END (?:RSA )?PRIVATE KEY-----$/);
  if (!id.trim() || !match || pem.length > 16000) throw Error("Use your Demo key ID and RSA PEM file.");
  const raw = Uint8Array.from(atob(match[2]), char => char.charCodeAt(0));
  const bytes = match[1] ? wrap(0x30, new Uint8Array([2,1,0,48,13,6,9,42,134,72,134,247,13,1,1,1,5,0,...wrap(4,raw)])) : raw;
  const key = await crypto.subtle.importKey("pkcs8", bytes, {name:"RSA-PSS",hash:"SHA-256"},false,["sign"]);
  return { id: id.trim(), key };
}

export async function demoRequest<T>(auth: DemoKey, action: DemoAction, options: {order?: DemoOrder; signature?:string; cursor?: string} = {}): Promise<T> {
  const timestamp = String(Date.now());
  const method = action === "order" ? "POST" : "GET";
  const path = new URL(demoRoot + demoPaths[action]).pathname;
  const signature = await crypto.subtle.sign({name:"RSA-PSS",saltLength:32},auth.key,
    new TextEncoder().encode(timestamp + method + path));
  const r = await fetch("/api/kalshi-demo", {
    method: "POST", cache:"no-store", redirect:"error",
    headers: {"Content-Type":"application/json", "KALSHI-ACCESS-KEY":auth.id,
      "KALSHI-ACCESS-TIMESTAMP":timestamp, "KALSHI-ACCESS-SIGNATURE":btoa(String.fromCharCode(...new Uint8Array(signature)))},
    body:JSON.stringify({action,...options}),
  });
  const data = await r.json();
  if (!r.ok) throw Error(data.error ?? "Demo request failed.");
  return data;
}
