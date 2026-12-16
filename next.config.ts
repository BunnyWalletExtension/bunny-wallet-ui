import type { NextConfig } from "next";

const config: NextConfig = {
  devIndicators: false,
  // A Vercel instance cannot retain the SQLite journal and per-order refund keys.
  env: { NEXT_PUBLIC_HOSTED_PREVIEW: process.env.VERCEL ? "1" : "0" },
};

export default config;
