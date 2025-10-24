"use client";

import { API } from "@/lib/api";
import { getWallet } from "@/lib/wallet";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

type RoomSnap = { code: string; createdAt: number; players: { wallet: string; stake: string; accepted: boolean }[] };

export default function RoomPage() {
  const { code } = useParams<{ code: string }>();
  const router = useRouter();
  const [room, setRoom] = useState<RoomSnap | null>(null);
  const [msg, setMsg] = useState("");

  // restore last snapshot (from create/join)
  useEffect(() => {
    const raw = sessionStorage.getItem(`room:${code}`);
    if (raw) setRoom(JSON.parse(raw));
  }, [code]);

  async function accept() {
    setMsg("Accepting…");
    try {
      const { data } = await API.post("/api/risk/accept", { code, wallet: getWallet() });
      if (data.matched) {
        router.push(`/match/${data.matchId}`);
      } else {
        sessionStorage.setItem(`room:${code}`, JSON.stringify(data.room));
        setRoom(data.room);
        setMsg("Waiting for others to accept…");
      }
    } catch (e: any) {
      setMsg(e?.response?.data?.error || "accept failed");
    }
  }

  async function decline() {
    setMsg("Closing…");
    try {
      await API.post("/api/risk/decline", { code });
      router.push("/lobby?tab=risk");
    } catch (e: any) {
      setMsg(e?.response?.data?.error || "decline failed");
    }
  }

  return (
    <div className="glass p-6">
      <h1 className="text-2xl font-semibold mb-4">Room {code}</h1>
      <div className="grid md:grid-cols-2 gap-4">
        {(room?.players || []).map((p) => (
          <div key={p.wallet} className="p-4 rounded-2xl border" style={{borderColor:"var(--border)"}}>
            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold">{p.wallet}</div>
                <div className="opacity-75 text-sm">{p.stake} TON</div>
              </div>
              <span className={`badge ${p.accepted ? "" : ""}`}>{p.accepted ? "Accepted" : "Pending"}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex gap-3">
        <button className="btn" onClick={accept}>Accept Stakes</button>
        <button className="btn-ghost" onClick={decline}>Decline / Close</button>
      </div>

      {msg && <p className="opacity-80 mt-4">{msg}</p>}
      <p className="opacity-60 mt-2 text-sm">Tip: open another browser window with a different wallet to test multi-user.</p>
    </div>
  );
}
