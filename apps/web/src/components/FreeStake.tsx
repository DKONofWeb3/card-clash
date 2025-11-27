// apps/web/src/components/FreeStake.tsx
"use client";
import React, { useState } from "react";
import { useRouter } from "next/navigation";

type Props = {
  mode: "safe" | "risk";
  defaultStake?: string | number;
};

export default function FreeStake({ mode, defaultStake = "" }: Props) {
  const [stake, setStake] = useState(String(defaultStake ?? ""));
  const router = useRouter();

  const onPlay = () => {
    const amount = (stake || "").trim();
    // allow empty or any number string; you can add validation later if you want
    const matchId =
      (globalThis.crypto && "randomUUID" in crypto)
        ? (crypto as any).randomUUID()
        : `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
    router.push(`/game/${matchId}?mode=${encodeURIComponent(mode)}&stake=${encodeURIComponent(amount)}`);
  };

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-black/30 p-4 backdrop-blur">
      <div className="text-center mb-3 text-sm uppercase tracking-wider opacity-80">
        {mode === "safe" ? "Safe Mode" : "Risk Mode"}
      </div>
      <label className="block text-sm mb-2 opacity-80">Enter any stake (free mode):</label>
      <input
        value={stake}
        onChange={(e) => setStake(e.target.value)}
        placeholder="e.g. 50"
        className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 outline-none focus:ring-2 focus:ring-cyan-400"
      />
      <button
        onClick={onPlay}
        className="mt-4 w-full rounded-xl px-4 py-2 font-semibold uppercase tracking-wide border border-white/10 bg-cyan-600/80 hover:bg-cyan-500/90 transition"
      >
        Play
      </button>
    </div>
  );
}
