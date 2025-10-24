const KEY = "whot_wallet";
export function getWallet(): string {
  if (typeof window === "undefined") return "";
  const w = localStorage.getItem(KEY);
  if (w) return w;
  const rand = "wallet_" + Math.random().toString(36).slice(2, 8);
  localStorage.setItem(KEY, rand);
  return rand;
}
export function setWallet(v: string) {
  localStorage.setItem(KEY, v);
}
