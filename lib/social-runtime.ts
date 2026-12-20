export function socialOrigin(host: string | null, origin: string | null, hosted: boolean) {
  if (!host || !origin) return false;
  if (hosted) return /^[a-z0-9.-]+$/i.test(host) && origin === "https://" + host;
  return /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host) && origin === "http://" + host;
}
export function publicAction(action: unknown) {
  return typeof action === "string" && !["quote", "market", "snapshot"].includes(action);
}
