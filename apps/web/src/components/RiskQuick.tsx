'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || '';

export default function RiskQuick() {
  const router = useRouter();
  const [wallet, setWallet] = useState('');
  const [stake, setStake] = useState('0'); // 0 => friendly
  const [code, setCode] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  async function createRoom() {
    if (!wallet.trim()) return setMsg('Enter a nickname first.');
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/risk/create`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ wallet, stake }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'create failed');
      setCode(j.code);
      setMsg(`Room ${j.code} created. Share the code. When both accept, the match will start.`);
    } catch (e: any) {
      setMsg(e?.message || 'Create failed');
    } finally {
      setBusy(false);
    }
  }

  async function joinRoom() {
    if (!wallet.trim() || !code.trim()) return setMsg('Enter nickname and code.');
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/risk/join`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ code, wallet, stake }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'join failed');
      setMsg('Joined! Click Accept on both sides.');
    } catch (e: any) {
      setMsg(e?.message || 'Join failed');
    } finally {
      setBusy(false);
    }
  }

  async function accept() {
    if (!wallet.trim() || !code.trim()) return setMsg('Enter nickname and code.');
    setBusy(true);
    setMsg('');
    try {
      const r = await fetch(`${API_BASE}/api/risk/accept`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ code, wallet }),
      });
      const j = await r.json();
      if (j.matched && j.matchId) {
        router.push(`/game/${j.matchId}?mode=risk&stake=${stake}&wallet=${encodeURIComponent(wallet)}`);
        return;
      }
      // not yet — start polling status
      pollRef.current = setInterval(async () => {
        try {
          const rr = await fetch(`${API_BASE}/api/risk/accept`, {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({ code, wallet }),
          });
          const jj = await rr.json();
          if (jj.matched && jj.matchId) {
            if (pollRef.current) clearInterval(pollRef.current);
            router.push(`/game/${jj.matchId}?mode=risk&stake=${stake}&wallet=${encodeURIComponent(wallet)}`);
          }
        } catch {}
      }, 1500);
      setMsg('Waiting for opponent to accept…');
    } catch (e: any) {
      setMsg(e?.message || 'Accept failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="max-w-md mx-auto space-y-4">
      <h2 className="text-xl font-bold">Risk / Friendly</h2>

      <input
        value={wallet}
        onChange={(e) => setWallet(e.target.value)}
        placeholder="Nickname (temporary wallet id)"
        className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/20"
      />

      <label className="block text-sm opacity-80">Stake (0 = friendly)</label>
      <input
        value={stake}
        onChange={(e) => setStake(e.target.value)}
        inputMode="decimal"
        className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/20"
        placeholder="e.g. 5"
      />

      <div className="flex gap-2">
        <button onClick={createRoom} disabled={busy} className="px-4 py-2 rounded-xl bg-emerald-600 text-white disabled:opacity-50">
          Create room
        </button>
        <input
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="Room code"
          className="flex-1 px-3 py-2 rounded-lg bg-white/10 border border-white/20"
        />
        <button onClick={joinRoom} disabled={busy} className="px-4 py-2 rounded-xl bg-indigo-600 text-white disabled:opacity-50">
          Join
        </button>
      </div>

      <button onClick={accept} disabled={busy || !code} className="w-full px-4 py-2 rounded-xl bg-pink-600 text-white disabled:opacity-50">
        Accept & start
      </button>

      {msg && <div className="text-sm opacity-80">{msg}</div>}
    </div>
  );
}
