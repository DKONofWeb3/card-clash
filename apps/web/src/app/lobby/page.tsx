'use client'
import { useEffect, useRef, useState } from 'react'
import { get, post } from '@/lib/api'
import Link from 'next/link'
import SkillSelect from '@/components/SkillSelect'

export default function Lobby() {
  const [wallet, setWallet] = useState('wallet_A')
  const [stake, setStake] = useState('1.00')
  const [matchId, setMatchId] = useState<string | null>(null)
  const [msg, setMsg] = useState<string>('')
  const [queued, setQueued] = useState(false)
  const [busy, setBusy] = useState(false)
  const [skill, setSkill] = useState<string | null>(null)

  const [balance, setBalance] = useState<number | null>(null)
  const pollRef = useRef<NodeJS.Timeout | null>(null)

  async function loadBalance(w = wallet) {
    try {
      const r = await post<{ ok: boolean; balance: number | string }>('/api/escrow/balance', { wallet: w })
      const b = typeof r.balance === 'string' ? parseFloat(r.balance) : r.balance
      setBalance(Number.isFinite(b) ? b : 0)
    } catch (e:any) {
      setBalance(null)
      setMsg(e?.message || 'Balance fetch failed')
    }
  }

  useEffect(() => { loadBalance().catch(()=>{}) }, [])
  useEffect(() => { if (wallet) loadBalance(wallet).catch(()=>{}) }, [wallet])

  async function faucet() {
    if (!wallet) return
    setBusy(true)
    setMsg('Claiming faucet…')
    try {
      await post('/api/escrow/faucet', { wallet, amount: 100 })
      await loadBalance()
      setMsg('Claimed 100 TEST ✅')
    } catch (e:any) {
      setMsg(e?.message || 'Faucet failed')
    } finally {
      setBusy(false)
    }
  }

  async function stakeBeforeQueue() {
    const want = parseFloat(stake || '0')
    if (!wallet || !want || want <= 0) throw new Error('Invalid stake')
    if (balance !== null && balance < want) throw new Error('Insufficient TEST balance')
    await post('/api/escrow/stake', { wallet, amount: stake, mode: 'SAFE' })
    await loadBalance()
  }

  async function queue() {
    try {
      if (!skill) { setMsg('Select a skill first'); return }
      setBusy(true)
      setMsg('Staking…')
      await stakeBeforeQueue()

      setMsg('Queuing…')
      const r = await post<{ matched?: boolean; matchId?: string; queued?: boolean; position?: number }>(
        '/api/queue/safe',
        { wallet, stake, skillsEnabled: true, equippedSkill: skill }
      )

      if (r.matched && r.matchId) {
        setMatchId(r.matchId)
        setMsg('Matched! Starting…')
        await post('/api/dev/autostart', { matchId: r.matchId })
        location.href = `/match/${r.matchId}?w=${encodeURIComponent(wallet)}`
        return
      }

      setQueued(true)
      setMsg(`Waiting for an opponent • position ${r.position}`)
      startPolling()
    } catch (e: any) {
      setMsg(e?.message || 'Queue failed')
    } finally {
      setBusy(false)
    }
  }

  function startPolling() {
    stopPolling()
    pollRef.current = setInterval(async () => {
      try {
        const s = await get<{ ok: boolean; matched: boolean; matchId?: string }>(
          `/api/queue/safe/status/${encodeURIComponent(wallet)}`
        )
        if (s.matched && s.matchId) {
          setMatchId(s.matchId)
          setMsg('Matched! Starting…')
          stopPolling()
          await post('/api/dev/autostart', { matchId: s.matchId })
          location.href = `/match/${s.matchId}?w=${encodeURIComponent(wallet)}`
        }
      } catch {}
    }, 2000)
  }
  function stopPolling() { if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null } }

  async function cancel() {
    try { await post('/api/queue/safe/cancel', { stake, wallet }) } catch {}
    stopPolling()
    setQueued(false)
    setMsg('Queue cancelled')
  }
  useEffect(() => () => stopPolling(), [])

  return (
    <main className="min-h-screen bg-slate-950 text-white px-4 py-8">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">Lobby (SAFE)</h1>
          <Link href="/" className="text-white/70 hover:text-white">Home</Link>
        </div>

        {/* Balance / Faucet */}
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 mb-6">
          <div className="grid gap-3">
            <label className="text-sm text-white/70">Test Wallet ID</label>
            <input value={wallet} onChange={(e) => setWallet(e.target.value)} className="bg-white/5 rounded-xl px-3 py-2 border border-white/10" />
            <div className="flex items-center gap-3 text-sm">
              <div className="opacity-80">Balance: <span className="font-semibold">{balance ?? '—'}</span> TEST</div>
              <button onClick={faucet} disabled={busy} className="px-3 py-1.5 rounded-xl bg-emerald-500/20 ring-1 ring-emerald-400/40 disabled:opacity-50">Claim 100 TEST</button>
              <button onClick={() => loadBalance().catch(()=>{})} className="px-3 py-1.5 rounded-xl bg-white/10 ring-1 ring-white/20">Refresh</button>
            </div>
          </div>
        </div>

        {/* Skill select */}
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 mb-6">
          <div className="text-sm text-white/70 mb-2">Choose your skill</div>
          <SkillSelect value={skill} onChange={setSkill} />
        </div>

        <div className="grid gap-4 rounded-2xl border border-white/10 bg-white/5 p-4">
          <label className="text-sm text-white/70">Stake</label>
          <div className="flex gap-2">
            {['1.00', '5.00', '10.00'].map((s) => (
              <button
                key={s}
                onClick={() => setStake(s)}
                disabled={queued || busy}
                className={`px-3 py-1.5 rounded-xl border ${stake === s ? 'bg-emerald-500/20 border-emerald-400/40' : 'bg-white/5 border-white/10'}`}
              >
                {s} TEST
              </button>
            ))}
          </div>

          <div className="flex gap-3 mt-2">
            {!queued ? (
              <button onClick={queue} disabled={busy} className="px-4 py-2 rounded-xl bg-emerald-500/20 ring-1 ring-emerald-400/40 disabled:opacity-50">
                Stake & Find Opponent
              </button>
            ) : (
              <>
                <button disabled className="px-4 py-2 rounded-xl bg-white/10 ring-1 ring-white/20">Waiting…</button>
                <button onClick={cancel} className="px-4 py-2 rounded-xl bg-red-500/20 ring-1 ring-red-400/40">Cancel</button>
              </>
            )}
          </div>

          <div className="text-white/70 text-sm">{msg}</div>
          {matchId && (
            <div className="text-white/90">Match ID: <code className="text-emerald-300">{matchId}</code></div>
          )}
        </div>
      </div>
    </main>
  )
}
