export type BunnyPool = {
  pool: string;
  owner: string;
  assets: string;
  loans: string;
  liquid: string;
  balance: string;
  claim: string;
  withdrawable: string;
  history: { day: number; apr: number }[];
};
