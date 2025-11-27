// apps/web/src/providers/Web3Provider.tsx
// Wallet-free stub so the app builds & runs in "free mode".
// If some parts still import hooks, we export harmless stubs.

"use client";
import React from "react";

export default function Web3Provider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

/* Optional stub hooks in case any component still imports them.
   They won’t do anything but will satisfy the compiler. */

export function useAccount() {
  return { address: undefined as string | undefined, isConnected: false };
}
export function useBalance(_: any = {}) {
  return { data: undefined, refetch: async () => ({}) };
}
export function useConnect() {
  return { connect: async () => {}, connectors: [], isPending: false };
}
export function useDisconnect() {
  return { disconnect: async () => {} };
}
export function useSwitchChain() {
  return { switchChain: async (_: any) => {} };
}
export function useReadContract(_: any = {}) {
  return { data: undefined, refetch: async () => ({}) };
}
export function useWriteContract() {
  return { writeContractAsync: async (_: any) => ({}) };
}

