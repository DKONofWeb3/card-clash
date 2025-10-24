// apps/web/src/components/TokenBar.tsx
'use client';
import { useEffect, useState } from 'react';
import { ocGetBalance, ocFaucet, ocStake } from '@/lib/onechain';

export default function TokenBar({
  wallet,
  matchId,
  defaultStake = '10',
}: {
  wallet: string;
  matchId: string;
  defaultStake?: string;
}) {
  const [bal, setBal] = useState<string>('-');
  const [loading, setLoading] = useState(false);
  const [stakeAmt, setStakeAmt] = useState(defaultStake);
  const [toast, setToast] = useState<string | null>(null);

  async function refresh() {
    try {
      const r = await ocGetBalance(wallet);
      setBal(r.balance);
    } catch (e: any) {
      setBal('—');
    }
  }

  useEffect(() => {
    if (!wallet) return;
    refresh();
    const id = setInterval(refresh, 6_000);
    return () => clearInterval(id);
  }, [wallet]);

  async function claim() {
    if (!wallet) return;
    setLoading(true);
    try {
      const r = await ocFaucet(wallet, '100');
      if ((r as any)?.ok === false) throw new Error((r as any)?.error || 'faucet failed');
      setToast('✅ Claimed 100 TEST');
      await refresh();
    } catch (e: any) {
      setToast(`❌ ${e?.message || 'Faucet failed'}`);
    } finally {
      setLoading(false);
      setTimeout(() => setToast(null), 1800);
    }
  }

  async function stake() {
    if (!wallet || !matchId) return;
    setLoading(true);
    try {
      const r = await ocStake(matchId, wallet, stakeAmt);
      if ((r as any)?.ok === false) throw new Error((r as any)?.error || 'stake failed');
      setToast(`✅ Staked ${stakeAmt} TEST`);
      await refresh();
    } catch (e: any) {
      setToast(`❌ ${e?.message || 'Stake failed'}`);
    } finally {
      setLoading(false);
      setTimeout(() => setToast(null), 1800);
    }
  }

  return (
    <div className="w-full rounded-2xl border border-white/10 bg-gradient-to-r from-indigo-950/60 via-slate-900/60 to-fuchsia-950/60 backdrop-blur px-3 py-2 flex items-center gap-3">
      <div className="text-xs md:text-sm font-medium text-white/90">
        TEST Balance: <span className="font-bold text-white">{bal}</span>
      </div>

      <div className="ml-auto flex items-center gap-2">
        <button
          onClick={claim}
          disabled={loading}
          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs md:text-sm disabled:opacity-40"
        >
          Claim 100 TEST
        </button>

        <div className="flex items-center gap-2">
          <input
            value={stakeAmt}
            onChange={(e) => setStakeAmt(e.target.value)}
            inputMode="decimal"
            className="w-16 px-2 py-1 rounded-md bg-white/10 border border-white/20 text-white text-xs outline-none"
            placeholder="10"
          />
          <button
            onClick={stake}
            disabled={loading}
            className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs md:text-sm disabled:opacity-40"
          >
            Stake to Play
          </button>
        </div>
      </div>

      {toast && (
        <div className="absolute right-3 top-[-36px] rounded-md bg-black/80 text-white text-xs px-3 py-1 shadow">
          {toast}
        </div>
      )}
    </div>
  );
}
