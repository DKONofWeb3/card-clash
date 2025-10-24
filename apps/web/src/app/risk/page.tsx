'use client'
import { useEffect, useState } from 'react'
import { get, post } from '@/lib/api'
import Link from 'next/link'
import SkillSelect from '@/components/SkillSelect'

export default function Risk() {
  const [wallet, setWallet] = useState('wallet_A')
  const [stake, setStake] = useState('3.25')
  const [code, setCode]   = useState('')
  const [room, setRoom]   = useState<any>(null)
  const [matchId, setMatchId] = useState<string| null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [skill, setSkill] = useState<string | null>(null)

  const [balance, setBalance] = useState<number | null>(null)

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

  async function stakeForRisk() {
    const want = parseFloat(stake || '0')
    if (!wallet || !want || want <= 0) throw new Error('Invalid stake')
    if (balance !== null && balance < want) throw new Error('Insufficient TEST balance')
    await post('/api/escrow/stake', { wallet, amount: stake, mode: 'RISK' })
    await loadBalance()
  }

  async function createRoom() {
    try {
      if (!skill) { setMsg('Select a skill first'); return }
      setBusy(true)
      await stakeForRisk()
      const r = await post<{ ok:boolean; code:string; room:any }>('/api/risk/create', { wallet, stake, equippedSkill: skill })
      setCode(r.code); setRoom(r.room); setMsg('Room created')
    } catch (e:any) { setMsg(e.message) } finally { setBusy(false) }
  }
  async function joinRoom() {
    try {
      if (!skill) { setMsg('Select a skill first'); return }
      setBusy(true)
      await stakeForRisk()
      const r = await post<{ ok:boolean; room:any }>('/api/risk/join', { code, wallet, stake, equippedSkill: skill })
      setRoom(r.room); setMsg('Joined')
    } catch (e:any) { setMsg(e.message) } finally { setBusy(false) }
  }
  async function accept() {
    try {
      const r = await post<{ ok:boolean; matched?:boolean; matchId?:string; room?:any; fromCache?:boolean }>(
        '/api/risk/accept', { code, wallet }
      )
      if (r.matched && r.matchId) { setMatchId(r.matchId); setMsg('Matched!') }
      else { setRoom(r.room); setMsg(r.fromCache ? 'Matched (cached)' : 'Accepted') }
    } catch (e:any) { setMsg(e.message) }
  }
  async function refresh() {
    try {
      if (!code) return
      const r = await get<{ ok:boolean; exists?:boolean; matched?:boolean; matchId?:string; room?:any }>(
        `/api/risk/status/${code}`
      )
      if (r.matched && r.matchId) { setMatchId(r.matchId); setMsg('Matched!') }
      else if (r.exists === false) { setRoom(null); setMsg('Room not found') }
      else { setRoom(r.room ?? null); setMsg('Refreshed') }
    } catch (e:any) { setMsg(e.message) }
  }
  async function start() {
    try {
      if (!matchId) return
      await post('/api/dev/autostart', { matchId })
      location.href = `/match/${matchId}?w=${wallet}`
    } catch (e:any) { setMsg(e.message) }
  }

  return (
    <main className="min-h-screen bg-slate-950 text-white px-4 py-8">
      <div className="max-w-3xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold">Risk Room</h1>
          <Link href="/" className="text-white/70 hover:text-white">Home</Link>
        </div>

        {/* Balance / Faucet */}
        <div className="rounded-2xl border border-white/10 bg-white/5 p-4 mb-6">
          <div className="grid gap-3">
            <label className="text-sm text-white/70">Test Wallet ID</label>
            <input value={wallet} onChange={(e)=>setWallet(e.target.value)} className="bg-white/5 rounded-xl px-3 py-2 border border-white/10" />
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
          <label className="text-sm text-white/70 mt-2">Stake (for room)</label>
          <input value={stake} onChange={e=>setStake(e.target.value)} className="bg-white/5 rounded-xl px-3 py-2 border border-white/10 w-40" />

          <div className="flex gap-3 flex-wrap">
            <button onClick={createRoom} disabled={busy} className="px-4 py-2 rounded-xl bg-emerald-500/20 ring-1 ring-emerald-400/40 disabled:opacity-50">Create</button>
            <input placeholder="Enter code" value={code} onChange={e=>setCode(e.target.value.toUpperCase())}
              className="bg-white/5 rounded-xl px-3 py-2 border border-white/10 w-40" />
            <button onClick={joinRoom} disabled={busy} className="px-4 py-2 rounded-xl bg-white/10 ring-1 ring-white/20 disabled:opacity-50">Join</button>
            <button onClick={accept} className="px-4 py-2 rounded-xl bg-white/10 ring-1 ring-white/20">Accept</button>
            <button onClick={refresh} className="px-4 py-2 rounded-xl bg-white/10 ring-1 ring-white/20">Refresh</button>
          </div>

          {code && <div className="text-white/80 text-sm">Code: <code className="text-emerald-300">{code}</code></div>}
          <div className="text-white/70 text-sm">{msg}</div>

          {room && (
            <div className="mt-2 text-sm text-white/80">
              <div>Players:</div>
              <ul className="list-disc ml-5">
                {room.players?.map((p:any)=>(
                  <li key={p.wallet}>{p.wallet} — {p.stake} TEST — {p.accepted ? '✅ accepted' : '⏳ waiting'}</li>
                ))}
              </ul>
            </div>
          )}

          {matchId && (
            <div className="flex gap-3">
              <div className="text-white/90">Match: <code className="text-emerald-300">{matchId}</code></div>
              <button onClick={start} className="px-3 py-1.5 rounded-lg bg-emerald-500/20 ring-1 ring-emerald-400/40">Start (DEV)</button>
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
