import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  async redirects() {
    return [{ source: "/trader-studio", destination: "/copy-trade", permanent: true }];
  },
  // A Vercel instance cannot retain the SQLite journal and per-order refund keys.
  env: {
    NEXT_PUBLIC_STUDIO: process.env.NODE_ENV === "development" ||
      (process.env.VERCEL_ENV === "production" && !!process.env.DATABASE_URL) ? "1" : "0",
    NEXT_PUBLIC_TEST_POOL: process.env.BUNNY_TEST_MINT ? "1":"0",
    NEXT_PUBLIC_POOL_TRADING: (process.env.VERCEL ?
      process.env.VERCEL_ENV==="production" && !!process.env.BUNNY_FAUCET_DEVNET_JSON :
      !!process.env.BUNNY_FAUCET_KEY_FILE) ? "1":"0",
    NEXT_PUBLIC_HOSTED_PREVIEW: process.env.VERCEL ? "1" : "0" },
};

export default config;
