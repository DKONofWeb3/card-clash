'use client'
import { useEffect, useState } from 'react'
import { get, post } from '@/lib/api'

type Props = {
  wallet: string
  // optional room code; if not provided, create a room
  code?: string
  onMatched: (matchId: string) => void
  onCode?: (code: string) => void
}

export default function RiskRoomPanel({ wallet, code, onMatched, onCode }: Props) {
  const [balance, setBalance] = useState<number | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [myStake, setMyStake] = useState<string>('5.00')
  const [room, setRoom] = useState<any | null>(null)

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

  async function createRoom() {
    setBusy('create')
    try {
      const r = await post('/api/risk/create', { wallet, stake: myStake })
      setRoom(r.room)
      onCode?.(r.code)
    } catch (e: any) {
      setError(e?.message || 'Create room failed')
      setTimeout(() => setError(null), 1600)
    } finally {
      setBusy(null)
    }
  }

  async function joinRoom() {
    if (!code) return
    setBusy('join')
    try {
      await post('/api/escrow/stake', { wallet, amount: myStake }) // lock my stake FIRST
      await refresh()
      const r = await post('/api/risk/join', { code, wallet, stake: myStake })
      setRoom(r.room)
    } catch (e: any) {
      setError(e?.message || 'Join room failed')
      setTimeout(() => setError(null), 1600)
    } finally {
      setBusy(null)
    }
  }

  async function acceptAndMatch() {
    if (!code) return
    setBusy('accept')
    try {
      // ensure stake is locked (idempotent on your escrow API)
      await post('/api/escrow/stake', { wallet, amount: myStake })
      await refresh()

      const r = await post('/api/risk/accept', { code, wallet })
      if (r.matched && r.matchId) {
        onMatched(String(r.matchId))
      } else {
        // poll room until matched
        const poll = async () => {
          const s = await get<{ ok: boolean; matched: boolean; matchId?: string }>(`/api/risk/status/${code}`)
          if (s.matched && s.matchId) onMatched(String(s.matchId))
          else setTimeout(poll, 1200)
        }
        poll()
      }
    } catch (e: any) {
      setError(e?.message || 'Accept failed')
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
        <div className="text-sm">Your stake:</div>
        <input
          value={myStake}
          onChange={(e) => setMyStake(e.target.value)}
          className="px-3 py-1.5 rounded-xl bg-white/[0.06] border border-white/20 w-28"
          placeholder="5.00"
        />
        {!code ? (
          <button
            onClick={createRoom}
            disabled={busy !== null}
            className="ml-auto px-4 py-2 rounded-xl bg-indigo-600 text-white disabled:opacity-40"
          >
            {busy === 'create' ? 'Creating…' : 'Create Room'}
          </button>
        ) : (
          <>
            <button
              onClick={joinRoom}
              disabled={busy !== null}
              className="px-4 py-2 rounded-xl bg-white/[0.08] border border-white/20 hover:bg-white/[0.12]"
            >
              {busy === 'join' ? 'Joining…' : 'Join Room'}
            </button>
            <button
              onClick={acceptAndMatch}
              disabled={busy !== null}
              className="px-4 py-2 rounded-xl bg-emerald-600 text-white disabled:opacity-40"
            >
              {busy === 'accept' ? 'Accepting…' : 'Accept & Start'}
            </button>
          </>
        )}
      </div>

      {code && <div className="text-xs text-white/70">Room code: <span className="font-mono">{code}</span></div>}
      {error && <div className="mt-2 text-xs text-red-300">{error}</div>}
    </div>
  )
}
