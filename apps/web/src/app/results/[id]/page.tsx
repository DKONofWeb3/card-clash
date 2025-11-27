"use client";

import { get, post } from "@/lib/api";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function ResultsPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [winner, setWinner] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const { data } = await get(`/api/match/state/${id}`);
        setWinner(data.match?.winnerWallet ?? null);
      } catch (e: any) {
        setStatus(e?.response?.data?.error || "load failed");
      }
    })();
  }, [id]);

  return (
    <div className="glass p-6 max-w-2xl">
      <h1 className="text-2xl font-semibold">Results</h1>
      <div className="mt-4">
        <div className="opacity-80 text-sm">Match #{id}</div>
        <div className="mt-2 text-xl">Winner: {winner ?? "—"}</div>
      </div>

      <div className="mt-6 flex flex-wrap gap-3">
        <a className="btn-ghost" href={`/api/match/audit/${id}`} target="_blank">Open Audit</a>
        <a className="btn-ghost" href={`/api/match/replay/${id}`} target="_blank">Replay (JSON)</a>
        <button className="btn" onClick={()=>router.push("/lobby")}>Back to Lobby</button>
      </div>

      {status && <p className="opacity-80 mt-4">{status}</p>}
    </div>
  );
}
