import { createHash } from "node:crypto";
export const condition = (market: string) =>
  "0x" +
  createHash("sha256")
    .update("bunny-studio-devnet-v1:" + market)
    .digest("hex");
