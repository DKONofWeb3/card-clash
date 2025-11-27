'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || ''

type Mode = 'SAFE' | 'RISK' | 'FREE'

// stable guest id per browser
function getGuestId() {
  if (typeof window === 'undefined') return `guest-${Math.random().toString(36).slice(2,8)}`
  const k = 'cc_guest_id'
  let v = localStorage.getItem(k)
  if (!v) {
    v = `guest-${Math.random().toString(36).slice(2,8)}`
    localStorage.setItem(k, v)
  }
  return v
}

export default function ConnectAndStake({
  defaultAmount = '5.00',
  mode = 'SAFE',
}: {
  defaultAmount?: string
  mode?: Mode
}) {
  const router = useRouter()
  const qs = useSearchParams()
  const [amount, setAmount] = useState(defaultAmount)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)
  const [waiting, setWaiting] = useState(false)
  const myId = useMemo(getGuestId, [])
  const pollRef = useRef<NodeJS.Timeout | null>(null)

  useEffect(() => () => { if (pollRef.current) clearInterval(pollRef.current) }, [])

  async function queueNow() {
    setMsg(null)
    if (!amount && mode !== 'FREE') return setMsg('Enter an amount')
    setBusy(true)

    try {
      const r = await fetch(`${API_BASE}/api/queue`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, amount, wallet: myId }),
      })
      const j = await r.json()
      if (!j.ok && j.matched === undefined && !j.matchId && !j.queued) {
        throw new Error(j.error || 'queue failed')
      }

      if (j.matched && j.matchId) {
        // go straight to game
        router.push(`/game/${j.matchId}?wallet=${encodeURIComponent(myId)}`)
        return
      }

      // queued → start polling
      setWaiting(true)
      pollRef.current = setInterval(async () => {
        try {
          const rs = await fetch(`${API_BASE}/api/queue/status/${encodeURIComponent(myId)}`)
          const s = await rs.json()
          if (s.matched && s.matchId) {
            if (pollRef.current) clearInterval(pollRef.current)
            router.push(`/game/${s.matchId}?wallet=${encodeURIComponent(myId)}`)
          }
        } catch {}
      }, 1200)
    } catch (e: any) {
      setMsg(e?.message || 'Queue failed')
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    const w = qs.get('waiting')
    if (w) setWaiting(true)
  }, [qs])

  return (
    <div className="glass p-5 space-y-4">
      <div className="text-sm opacity-70">You are: <b>{myId}</b></div>

      {mode !== 'FREE' && (
        <>
          <label className="block text-sm opacity-80">Amount</label>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            className="input"
            placeholder={mode === 'SAFE' ? 'e.g. 5.00 (SAFE pairs same amount)' : 'any amount'}
          />
        </>
      )}

      {mode === 'FREE' && (
        <div className="text-sm opacity-80">
          <b>Free Mode:</b> no stake — quick match with anyone.
        </div>
      )}

      <button
        onClick={queueNow}
        disabled={busy || waiting}
        className="btn w-full disabled:opacity-50"
      >
        {waiting ? 'Waiting for opponent…' : busy ? 'Processing…' : `Enter ${mode} Queue`}
      </button>

      {msg && <div className="text-xs mt-1 text-red-600">{msg}</div>}
    </div>
  )
}
