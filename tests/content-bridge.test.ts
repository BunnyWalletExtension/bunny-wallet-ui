import assert from "node:assert/strict";
const saved = Object.fromEntries(
  ["window", "location", "document", "chrome"].map((k) => [
    k,
    (globalThis as any)[k],
  ])
);
let receive: any;
const replies: any[] = [];
const w: any = {
  top: null,
  addEventListener(_name: string, fn: any) {
    receive = fn;
  },
  postMessage(value: any) {
    replies.push(value);
  },
};
w.top = w;
Object.assign(globalThis, {
  window: w,
  location: { origin: "http://127.0.0.1:5174" },
  document: { createElement: () => ({}), head: { appendChild() {} } },
  chrome: {
    runtime: {
      getURL: (p: string) => p,
      sendMessage() {
        throw Error("Extension context invalidated");
      },
    },
  },
});
try {
  await import("../src/content-script/index");
  receive({
    source: w,
    origin: "http://127.0.0.1:5174",
    data: { channel: "bunny-dapp-request", id: "request", method: "connect" },
  });
  assert.equal(replies.length, 1);
  assert.equal(replies[0].ok, false);
  assert.match(replies[0].error, /Tải lại trang/);
  console.log(
    "PASS invalidated content script immediately returns a reload error instead of silently hanging"
  );
} finally {
  for (const [k, v] of Object.entries(saved))
    if (v === undefined) delete (globalThis as any)[k];
    else (globalThis as any)[k] = v;
}
