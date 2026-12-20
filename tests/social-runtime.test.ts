import assert from "node:assert/strict";
import test from "node:test";
import { socialOrigin, publicAction } from "../lib/social-runtime.ts";
test("Production accepts the matching HTTPS origin only", () => {
  const host = "bunny-wallet-ui.vercel.app";
  assert(socialOrigin(host, "https://" + host, true));
  for (const other of [
    null,
    "http://" + host,
    "https://" + host + ".example.com",
    "https://another.vercel.app",
  ])
    assert(!socialOrigin(host, other, true));
  assert(!socialOrigin(host, "https://" + host, false));
  assert(socialOrigin("127.0.0.1:3219", "http://127.0.0.1:3219", false));
});
test("Local market editing stays disabled on Vercel", () => {
  for (const name of ["quote", "market", "snapshot"]) assert(!publicAction(name));
  for (const name of ["profile", "read", "studioOrder", "studioShare"]) assert(publicAction(name));
});
