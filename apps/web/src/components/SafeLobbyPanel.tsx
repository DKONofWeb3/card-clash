'use client'

import { useEffect, useState, useCallback } from 'react'
import { useAccount } from 'wagmi'
import ConnectAndStake from '@/components/ConnectAndStake'
import { post, get } from '@/lib/api'

type Props = {
  // if provided, will start with this stake selected
  initialStake?: string
  // callback when matched -> receives matchId
  onMatched?: (matchId: string) => void
}

const SAFE_STAKES = ['1.00', '5.00', '10.00', '20.00', '50.00', '100.00']

export default function SafeLobbyPanel({ initialStake, onMatched }: Props) {
  const { address, isConnected } = useAccount()
  const [stake, setStake] = useState<string>(initialStake ?? SAFE_STAKES[0])
  const [queued, setQueued] = useState<boolean>(false)
  const [position, setPosition] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [matchId, setMatchId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string | null>(null)

  // join queue
  const join = async () => {
    if (!address) return setMsg('Connect your wallet first')
    setBusy(true)
    try {
      const body = {
        stake,
        wallet: address,
        skillsEnabled: true,
      }
      const res = await post('/api/queue/safe', body)
      if (res?.matched) {
        // immediate matched
        setMatchId(res.matchId)
        setQueued(false)
        onMatched?.(res.matchId)
      } else {
        setQueued(true)
        setPosition(res.position ?? null)
        setMsg('Queued — waiting for opponent')
      }
    } catch (err: any) {
      console.error(err)
      setMsg(err?.message ?? 'Queue failed')
    } finally {
      setBusy(false)
    }
  }

  // cancel queue
  const cancel = async () => {
    if (!address) return
    setBusy(true)
    try {
      const res = await post('/api/queue/safe/cancel', { stake, wallet: address })
      setQueued(false)
      setPosition(null)
      setMsg(res?.ok ? 'Cancelled' : 'Not queued')
    } catch (err: any) {
      console.error(err)
      setMsg('Cancel failed')
    } finally {
      setBusy(false)
    }
  }

  // poll one-shot pickup that the server stores for quick discovery
  const checkMatchedStatus = useCallback(async () => {
    if (!address) return
    try {
      const res = await get(`/api/queue/safe/status/${address}`)
      if (res?.matched) {
        setMatchId(res.matchId)
        setQueued(false)
        setPosition(null)
        onMatched?.(res.matchId)
        setMsg('Match found!')
      }
    } catch (err) {
      // swallow
    }
  }, [address, onMatched])

  useEffect(() => {
    if (!queued || !address) return
    // poll every 2s to see if we've been matched (one-shot)
    const t = setInterval(() => {
      checkMatchedStatus()
    }, 2000)
    return () => clearInterval(t)
  }, [queued, address, checkMatchedStatus])

  // Reset any message after a few seconds
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), 4000)
    return () => clearTimeout(t)
  }, [msg])

  // Free mode quick create-match flow (no stake) — uses /api/match/create
  const playFreeMode = async () => {
    if (!address) return setMsg('Connect your wallet first')
    setBusy(true)
    try {
      const players = [{ wallet: address, stake: '0.00' }]
      const res = await post('/api/match/create', { mode: 'SAFE', stake: '0.00', players, skillsEnabled: false })
      const id = res?.id
      if (id) {
        setMatchId(id)
        onMatched?.(id)
        setMsg('Free match created')
      } else {
        setMsg('Could not create free match')
      }
    } catch (err: any) {
      console.error(err)
      setMsg(err?.message ?? 'Free mode failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="glass p-4 space-y-4">
      <h3 className="text-lg font-semibold">Safe Lobby</h3>

      {!isConnected ? (
        <>
          <p className="text-sm opacity-80">Connect a wallet to join Safe matches (fixed stakes).</p>
          <ConnectAndStake defaultAmount={stake} mode="SAFE" />
        </>
      ) : (
        <>
          <p className="text-sm opacity-80">Pick a stake. We'll match you with another player who chose the same amount.</p>

          <div className="grid gap-2 grid-cols-3">
            {SAFE_STAKES.map((s) => (
              <button
                key={s}
                onClick={() => setStake(s)}
                className={`px-3 py-2 rounded-xl text-sm border ${
                  stake === s ? 'bg-emerald-500/20 border-emerald-400/40' : 'bg-white/5 border-white/10'
                }`}
                disabled={queued || busy}
              >
                ${s}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            {!queued ? (
              <button onClick={join} className="btn" disabled={busy}>
                {busy ? 'Joining…' : `Join $${stake}`}
              </button>
            ) : (
              <button onClick={cancel} className="btn-ghost" disabled={busy}>
                {busy ? 'Cancelling…' : 'Cancel'}
              </button>
            )}

            <button onClick={playFreeMode} className="btn-ghost" disabled={busy}>
              {busy ? 'Wait…' : 'Play Free Mode'}
            </button>
          </div>

          {queued && (
            <div className="text-sm opacity-80">
              Queued{position ? ` — position ${position}` : ''}. We’ll notify you when matched.
            </div>
          )}

          {matchId && (
            <div className="text-sm">
              Matched! Match ID:{' '}
              <span className="font-mono text-xs">{matchId}</span>
            </div>
          )}

          {msg && <div className="text-xs opacity-70">{msg}</div>}
        </>
      )}
    </div>
  )
}

