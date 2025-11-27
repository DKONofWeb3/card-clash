// apps/web/src/providers/WalletProvider.tsx
// No-op provider: removes all wallet logic for now.
"use client";
import React from "react";

export default function WalletProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

