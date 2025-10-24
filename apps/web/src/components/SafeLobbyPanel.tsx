'use client'
import { useEffect, useState } from 'react'
import { get, post } from '@/lib/api'

type Props = {
  wallet: string
  onMatched: (matchId: string) => void
}

const SAFE_STAKES = ['1.00', '5.00', '10.00'] // must match server

export default function SafeLobbyPanel({ wallet, onMatched }: Props) {
  const [balance, setBalance] = useState<number | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [stake, setStake] = useState<string>(SAFE_STAKES[0])
  const [queued, setQueued] = useState(false)

  async function refresh() {
    try {
      const r = await get<{ ok: boolean; balance: string }>(`/api/escrow/balance/${wallet}`)
      setBalance(Number(r.balance || '0'))
    } catch {
      setBalance(null)
    }
  }
  useEffect(() => { refresh() }, [wallet])

  async function faucet() {
    setBusy('faucet')
    try {
      await post('/api/escrow/faucet', { wallet })
      await refresh()
    } catch (e: any) {
      setError(e?.message || 'Faucet failed')
      setTimeout(() => setError(null), 1200)
    } finally {
      setBusy(null)
    }
  }

  async function stakeAndQueue() {
    setBusy('stake')
    try {
      // lock stake into escrow
      await post('/api/escrow/stake', { wallet, amount: stake })
      await refresh()

      // join SAFE queue with same stake; skills can be toggled later if needed
      const q = await post('/api/queue/safe', { wallet, stake, skillsEnabled: true })
      if (q.matched && q.matchId) {
        onMatched(String(q.matchId))
        return
      }
      setQueued(true)

      // poll one-shot status
      const poll = async () => {
        const s = await get<{ ok: boolean; matched: boolean; matchId?: string }>(`/api/queue/safe/status/${wallet}`)
        if (s.matched && s.matchId) onMatched(String(s.matchId))
        else setTimeout(poll, 1200)
      }
      poll()
    } catch (e: any) {
      setError(e?.message || 'Stake/Queue failed')
      setTimeout(() => setError(null), 1600)
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.06] p-4 text-white">
      <div className="text-sm opacity-80 mb-2">Wallet</div>
      <div className="font-mono text-xs mb-4 break-all">{wallet}</div>

      <div className="flex items-center gap-3 mb-4">
        <div className="text-sm">Balance:</div>
        <div className="text-lg font-semibold">{balance === null ? '—' : balance.toFixed(2)} TEST</div>
        <button
          onClick={faucet}
          disabled={busy !== null}
          className="ml-auto px-3 py-1.5 rounded-xl bg-white/[0.08] border border-white/20 hover:bg-white/[0.12]"
        >
          {busy === 'faucet' ? 'Minting…' : 'Claim 100 TEST'}
        </button>
      </div>

      <div className="flex items-center gap-4 mb-4">
        <div className="text-sm">Stake to play:</div>
        <div className="flex gap-2">
          {SAFE_STAKES.map(s => (
            <button
              key={s}
              onClick={() => setStake(s)}
              className={`px-3 py-1.5 rounded-xl border ${stake===s?'bg-white/[0.14] border-white/30':'bg-white/[0.06] border-white/15 hover:bg-white/[0.1]'}`}
            >
              {s} TEST
            </button>
          ))}
        </div>
        <button
          onClick={stakeAndQueue}
          disabled={busy !== null}
          className="ml-auto px-4 py-2 rounded-xl bg-indigo-600 text-white disabled:opacity-40"
        >
          {busy === 'stake' ? 'Queuing…' : 'Stake & Find Opponent'}
        </button>
      </div>

      {queued && <div className="text-xs text-white/70">Searching for opponent… you can leave this open.</div>}
      {error && <div className="mt-2 text-xs text-red-300">{error}</div>}
    </div>
  )
}
