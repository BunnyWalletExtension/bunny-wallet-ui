import postgres from "postgres";
import { homedir, userInfo } from "node:os";

export const hosted = !!process.env.VERCEL;
export const socialDb = hosted
  ? process.env.VERCEL_ENV === "production" && process.env.DATABASE_URL
    ? postgres(process.env.DATABASE_URL, {
        ssl: "verify-full",
        max: 2,
        prepare: false,
        idle_timeout: 10,
        connect_timeout: 10,
      })
    : null
  : process.env.NODE_ENV !== "development" ? null : postgres({
      host: homedir() + "/.bunny-pg",
      port: 55437,
      user: userInfo().username,
      database: "bunny_wallet_social",
      max: 3,
      idle_timeout: 10,
    });
