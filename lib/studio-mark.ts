// Manual exits encode the selected side's execution price, not the YES quote.
export function studioMark(yes: number, isYes: boolean, closed: boolean, exit: number | null) {
  if (closed) return exit !== null && exit >= 10001 ? (exit - 10001) / 100 : null;
  return isYes ? yes : 100 - yes;
}

export type StudioQuote = {
  title: string;
  yes: number;
  copied: boolean;
  feeMicros: string;
  shareMicros: string;
};
