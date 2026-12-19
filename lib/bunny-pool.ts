export type BunnyPool = {
  session?:import("./oracle-status").Session|null;
  pool: string;
  owner: string;
  assets: string;
  loans: string;
  liquid: string;
  earnedMicros?:string|null;
  lamports: number;
  balance: string;
  supplied:string;
  idle:string;
  shares:string;
  shareValue:number;
  utilization:number;
  claim: string;
  withdrawable: string;
  history: { day: number; apr: number }[];
};
