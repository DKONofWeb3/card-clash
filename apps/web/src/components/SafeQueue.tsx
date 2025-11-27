'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || '';

const SAFE_STAKES = ['1.00', '5.00', '10.00'];

export default function SafeQueue() {
  const router = useRouter();
  const [wallet, setWallet] = useState<string>('');
  const [stake, setStake] = useState<string>('5.00');
  const [queuing, setQueuing] = useState(false);
  const [msg, setMsg] = useState<string>('');
  const pollRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current); }, []);

  async function queueNow() {
    if (!wallet.trim()) return setMsg('Enter a nickname first.');
    if (!SAFE_STAKES.includes(stake)) return setMsg('Pick a valid stake.');
    setMsg('');
    setQueuing(true);

    try {
      // hit queue
      const r = await fetch(`${API_BASE}/api/queue/safe`, {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({ wallet, stake, skillsEnabled: true }),
      });
      const j = await r.json();
      if (j.matched && j.matchId) {
        router.push(`/game/${j.matchId}?mode=safe&stake=${stake}&wallet=${encodeURIComponent(wallet)}`);
        return;
      }
      if (!j.queued) throw new Error(j.error || 'Failed to queue');

      // poll for match
      pollRef.current = setInterval(async () => {
        try {
          const rr = await fetch(`${API_BASE}/api/queue/safe/status/${encodeURIComponent(wallet)}`);
          const jj = await rr.json();
          if (jj.matched && jj.matchId) {
            if (pollRef.current) clearInterval(pollRef.current);
            router.push(`/game/${jj.matchId}?mode=safe&stake=${stake}&wallet=${encodeURIComponent(wallet)}`);
          }
        } catch {}
      }, 1500);
      setMsg('Waiting for opponent…');
    } catch (e: any) {
      setMsg(e?.message || 'Queue failed');
      setQueuing(false);
    }
  }

  return (
    <div className="max-w-md mx-auto space-y-4">
      <h2 className="text-xl font-bold">Safe Mode</h2>
      <input
        value={wallet}
        onChange={(e) => setWallet(e.target.value)}
        placeholder="Nickname (temporary wallet id)"
        className="w-full px-3 py-2 rounded-lg bg-white/10 border border-white/20"
      />
      <div className="flex gap-2">
        {SAFE_STAKES.map(s => (
          <button
            key={s}
            onClick={() => setStake(s)}
            className={`px-3 py-1.5 rounded-xl border ${stake===s ? 'bg-emerald-500/20 border-emerald-400/40' : 'bg-white/5 border-white/10'}`}
          >
            ${s}
          </button>
        ))}
      </div>
      <button
        onClick={queueNow}
        disabled={queuing}
        className="w-full px-4 py-2 rounded-xl bg-indigo-600 text-white disabled:opacity-50"
      >
        {queuing ? 'Queuing…' : `Play for $${stake}`}
      </button>
      {msg && <div className="text-sm opacity-80">{msg}</div>}
    </div>
  );
}
