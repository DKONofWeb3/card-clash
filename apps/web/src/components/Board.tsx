'use client'
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import { io, Socket } from 'socket.io-client'
import Image from 'next/image'
import { motion, AnimatePresence } from 'framer-motion'
import { PublicCard, get, post } from '@/lib/api'
import Hand from './Hand'
import OpponentHand from './OpponentHand'
import NeonArena from '@/components/NeonArena'
import TokenBar from '@/components/TokenBar'

type AnyCard = PublicCard
const SERVER = process.env.NEXT_PUBLIC_SERVER_URL ?? 'http://localhost:4000'

type SkillKey = 'PEEK' | 'AMPLIFY' | 'SHIELD' | 'TIME_THIEF'

export default function Board({
  matchId,
  wallet,
}: {
  matchId: string
  wallet: string
}) {
  const [state, setState] = useState<any | null>(null)
  const [hand, setHand] = useState<AnyCard[]>([])
  const [legal, setLegal] = useState<AnyCard[]>([])
  const [canDraw, setCanDraw] = useState<boolean>(false)
  const [deadline, setDeadline] = useState<number | null>(null)
  const [matchDeadline, setMatchDeadline] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [toast, setToast] = useState<string | null>(null)
  const [animationsOn] = useState(true)

  // Skills (client FX hints)
  const [skillBusy, setSkillBusy] = useState<SkillKey | null>(null)
  const [xrayUntil, setXrayUntil] = useState<number | null>(null)

  // FX
  const [fx, setFx] =
    useState<null | { from: DOMRect; to: DOMRect; card: AnyCard; last: boolean }>(null)
  const [recycleFan, setRecycleFan] = useState<{ count: number; at: number } | null>(null)
  const [deckFlashAt, setDeckFlashAt] = useState<number | null>(null)
  const shuffleSfxRef = useRef<HTMLAudioElement | null>(null)

  // Match meta (pot + mode + equipped)
  const [pot, setPot] = useState<string | null>(null)
  const [mode, setMode] = useState<'SAFE' | 'RISK' | null>(null)
  const [equippedSkill, setEquippedSkill] = useState<SkillKey | null>(null)

  const winner =
    state?.status === 'COMPLETE'
      ? (state.winner ??
          state.players.find(
            (p: string) =>
              (Array.isArray(state.hands[p]) ? state.hands[p].length : 0) === 0,
          ) ??
          null)
      : null
  const [showWinnerNow, setShowWinnerNow] = useState(false)

  const pileRef = useRef<HTMLDivElement | null>(null)
  const deckRef = useRef<HTMLDivElement | null>(null)
  const sockRef = useRef<Socket | null>(null)
  const payoutOnce = useRef(false)

  /* ---------------- utils ---------------- */
  const extractMyHandArray = (s: any, me: string): AnyCard[] | null => {
    if (s?.hands && Array.isArray(s.hands[me])) return s.hands[me]
    if (Array.isArray(s?.youHand)) return s.youHand
    if (Array.isArray(s?.hand)) return s.hand
    if (Array.isArray(s?.myHand)) return s.myHand
    return null
  }

  /* ---------------- data fetch ---------------- */
  const fetchPersonal = async () => {
    const r = await get<{
      ok: boolean
      state: any
      deadline?: number | null
      matchDeadline?: number | null
    }>(`/api/game/state/${matchId}?wallet=${encodeURIComponent(wallet)}`)
    const s = r.state
    setState(s)
    setDeadline(r.deadline ?? null)
    setMatchDeadline(r.matchDeadline ?? null)

    const arr = extractMyHandArray(s, wallet)
    if (Array.isArray(arr)) setHand(arr)

    // Peek window hint
    const peekUntil = s?.ephemeral?.revealWindows?.[wallet]
    if (typeof peekUntil === 'number') setXrayUntil(peekUntil)

    // read equipped (server exposes on state.equipped)
    const eq = s?.equipped?.[wallet] ?? null
    if (eq) setEquippedSkill(eq as SkillKey)

    // reshuffle FX
    if (s?.reshuffleEvent?.count) {
      setRecycleFan({ count: s.reshuffleEvent.count, at: Date.now() })
      setDeckFlashAt(Date.now())
      tryPlayShuffle()
      setTimeout(() => setRecycleFan(null), 750)
    }
  }

  const fetchMatchMeta = async () => {
    try {
      const r = await get<{ ok: boolean; match: any }>(`/api/match/state/${matchId}`)
      if (r?.ok && r?.match) {
        if (r.match.mode) setMode(r.match.mode)
        if (r.match.stake != null) {
          const val = Number(r.match.stake)
          if (!Number.isNaN(val)) setPot(val.toFixed(2))
        }
        // fallback: resolve equipped from playersJson if not in runtime state yet
        if (!equippedSkill && Array.isArray(r.match.playersJson)) {
          const me = r.match.playersJson.find((p: any) => p.wallet === wallet)
          if (me?.equippedSkill) setEquippedSkill(me.equippedSkill as SkillKey)
        }
      }
    } catch {}
  }

  /* ---------------- sfx ---------------- */
  useEffect(() => {
    shuffleSfxRef.current = new Audio('/sfx/shuffle-soft.mp3')
    shuffleSfxRef.current.preload = 'auto'
  }, [])

  function tryPlayShuffle() {
    const a = shuffleSfxRef.current
    if (!a) return
    try {
      a.currentTime = 0
      a.play().catch(() => {})
    } catch {}
  }

  /* ---------------- sockets + initial loads ---------------- */
  useEffect(() => {
    fetchPersonal().catch(() => {})
    fetchMatchMeta().catch(() => {})

    const socket = io(SERVER, { transports: ['websocket'] })
    sockRef.current = socket
    socket.emit('match:join', { matchId, wallet })

    const onUpdate = async (payload: any) => {
      const { state: s, deadline: d, matchDeadline: md, event } = payload || {}
      if (s) {
        setState(s)
        const arr = extractMyHandArray(s, wallet)
        if (Array.isArray(arr)) setHand(arr)

        const peekUntil = s?.ephemeral?.revealWindows?.[wallet]
        if (typeof peekUntil === 'number') setXrayUntil(peekUntil)

        if (s?.equipped?.[wallet]) setEquippedSkill(s.equipped[wallet] as SkillKey)
      }
      if (typeof d === 'number' || d === null) setDeadline(d ?? null)
      if (typeof md === 'number' || md === null) setMatchDeadline(md ?? null)

      if (event?.type === 'recycle') {
        setRecycleFan({ count: event.count ?? 6, at: Date.now() })
        setDeckFlashAt(Date.now())
        if (event?.fx?.sfx === 'shuffle-soft') tryPlayShuffle()
        setTimeout(() => setRecycleFan(null), 750)
      }
      if (event?.type === 'skill') {
        if (event.skill === 'PEEK' && event.by === wallet) {
          const ms =
            event?.ms ??
            (event?.data?.until
              ? Math.max(0, (event.data.until as number) - Date.now())
              : 5000)
          setXrayUntil(Date.now() + (ms || 5000))
          setToast('Peek active (x-ray 5s)')
          setTimeout(() => setToast(null), 1000)
        } else if (event.skill === 'AMPLIFY' && event.by === wallet) {
          setToast('Amplify primed')
          setTimeout(() => setToast(null), 900)
        } else if (event.skill === 'SHIELD' && event.by === wallet) {
          setToast('Shield primed')
          setTimeout(() => setToast(null), 900)
        } else if (event.skill === 'TIME_THIEF' && event.by === wallet) {
          setToast('Time adjusted')
          setTimeout(() => setToast(null), 900)
        }
      }
    }

    socket.on('game:update', onUpdate)
    return () => {
      socket.emit('match:leave', { matchId, wallet })
      socket.off('game:update', onUpdate)
      socket.disconnect()
    }
  }, [matchId, wallet])

  /* ---------------- recompute legal moves ---------------- */
  useEffect(() => {
    if (!state) return
    const yourTurn = state.turn === wallet
    setCanDraw(yourTurn)

    if (!yourTurn) {
      setLegal([])
      return
    }
    const l: AnyCard[] = []
    for (const c of hand) {
      if (!state.top || c.shape === state.top.shape || c.value === state.top.value) {
        l.push(c)
      }
    }
    setLegal(l)
  }, [state, hand, wallet])

  // ✅ Hand expects a predicate, not an array.
  const isLegal = useCallback(
    (c: AnyCard) =>
      legal.some(
        (x) =>
          String(x.shape) === String(c.shape) && String(x.value) === String(c.value),
      ),
    [legal],
  )

  /* ---------------- winner modal timing ---------------- */
  useEffect(() => {
    if (winner && fx?.last) {
      const id = setTimeout(() => setShowWinnerNow(true), 500)
      return () => clearTimeout(id)
    }
    if (winner && !fx?.last) setShowWinnerNow(true)
    if (!winner) setShowWinnerNow(false)
  }, [winner, fx?.last])

  /* ---------------- auto payout when you win ---------------- */
  useEffect(() => {
    if (!state || payoutOnce.current) return
    if (state.status === 'COMPLETE' && state.winner && state.winner === wallet) {
      payoutOnce.current = true
      try {
        /* await ocPayout(matchId, wallet) */
      } catch {}
    }
  }, [state?.status, state?.winner, wallet, matchId, state])

  const youCount = Array.isArray(state?.hands?.[wallet])
    ? state.hands[wallet].length
    : hand.length
  const oppWallet = useMemo(
    () => state?.players?.find((w: string) => w !== wallet) ?? 'opponent',
    [state, wallet],
  )
  const oppCount =
    typeof state?.hands?.[oppWallet] === 'number'
      ? state.hands[oppWallet]
      : Array.isArray(state?.hands?.[oppWallet])
        ? state.hands[oppWallet].length
        : 0

  async function sendMove(move: { type: 'draw' } | { type: 'play'; card: AnyCard }) {
    try {
      const r = await post('/api/game/move', { matchId, wallet, move })
      if (!r?.ok) throw new Error(r?.error || 'move failed')
      await fetchPersonal()
    } catch (e: any) {
      setError(e?.message || 'Move failed')
      setTimeout(() => setError(null), 2000)
    }
  }

  // 🔧 Make extra args optional so Hand can just call onPlay(card)
  const handlePlay = async (card: AnyCard, fromRect?: DOMRect, isLast?: boolean) => {
    const toRect = pileRef.current?.getBoundingClientRect()

    // If we don’t have a source rect (Hand didn’t send it), just perform the move.
    if (!animationsOn || !toRect || !fromRect) {
      await sendMove({ type: 'play', card })
      return
    }

    setFx({ from: fromRect, to: toRect, card, last: !!isLast })
    await sendMove({ type: 'play', card })
  }

  const handleDraw = async () => {
    try {
      await post('/api/game/move', { matchId, wallet, move: { type: 'draw' } })
      await fetchPersonal()
    } catch (e: any) {
      setError(e?.message || 'Draw failed')
      setTimeout(() => setError(null), 2000)
    }
  }

  /* ---------------- skills ---------------- */
  const yourTurn = state?.turn === wallet
  const skillsEnabled = Boolean(state?.skillsEnabled)

  async function activateSkill(skill: SkillKey) {
    if (!skillsEnabled) {
      setToast('Skills disabled for this match')
      setTimeout(() => setToast(null), 900)
      return
    }
    if (!skill || skillBusy) return
    setSkillBusy(skill)
    try {
      const r = await post('/api/skill/activate', { matchId, wallet, skill })
      if (!r?.ok && r?.error) throw new Error(r.error)

      if (skill === 'PEEK') {
        setXrayUntil(Date.now() + 5000)
        setToast('Peek active (x-ray 5s)')
        setTimeout(() => setToast(null), 1000)
      } else if (skill === 'AMPLIFY') {
        setToast('Amplify primed')
        setTimeout(() => setToast(null), 900)
      } else if (skill === 'SHIELD') {
        setToast('Shield primed')
        setTimeout(() => setToast(null), 900)
      } else if (skill === 'TIME_THIEF') {
        setToast('Time adjusted')
        setTimeout(() => setToast(null), 900)
      }
    } catch (e: any) {
      setError(e?.message || 'Skill failed')
      setTimeout(() => setError(null), 1500)
    } finally {
      setSkillBusy(null)
    }
  }

  // minimal HUD flags (server-sent)
  const hud = state?.skillHud?.[wallet] || {}
  const amplifyPrimed = Boolean(hud?.amplifyPrimed)
  const shieldPrimed = Boolean(hud?.shieldPrimed)

  // hotkeys: map Q/W/E/R to your single equipped skill
  useEffect(() => {
    if (!equippedSkill) return
    const onKey = (e: KeyboardEvent) => {
      if (!yourTurn) return
      const key = e.key.toLowerCase()
      if (key === 'q' || key === 'w' || key === 'e' || key === 'r') {
        e.preventDefault()
        activateSkill(equippedSkill)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [equippedSkill, yourTurn])

  /* ---------------- UI ---------------- */
  const now = Date.now()
  const moveSeconds = deadline ? Math.max(Math.ceil((deadline - now) / 1000), 0) : 0
  const matchSeconds = matchDeadline ? Math.max(Math.ceil((matchDeadline - now) / 1000), 0) : 0
  const showXray = typeof xrayUntil === 'number' && xrayUntil > now

  return (
    <div className="min-h-[100dvh] grid grid-rows-[auto_auto_1fr_auto]">
      {/* TOP: Token bar + HUD */}
      <div className="sticky top-0 z-30 bg-slate-950/70 backdrop-blur border-b border-white/10">
        <div className="px-3 py-2">
          <TokenBar wallet={wallet} matchId={matchId} defaultStake="10" />
        </div>

        <div className="flex items-center justify-between px-3 py-2 text-sm">
          <div className="font-medium">
            Turn: <span className="font-bold">{yourTurn ? 'You' : 'Opponent'}</span>
          </div>
          <div className="opacity-80">
            Top: {state?.top ? `${state.top.value} ${state.top.shape}` : '—'}
          </div>
          <div
            ref={deckRef}
            className={`opacity-80 transition ring-1 ring-transparent rounded-md px-1 ${
              deckFlashAt && Date.now() - (deckFlashAt ?? 0) < 300
                ? 'bg-white/10 ring-white/30'
                : ''
            }`}
          >
            Deck: {state?.deckCount ?? state?.deck?.length ?? '—'}
          </div>
          <div className="opacity-80">
            Pot: {pot ? `${pot} TEST` : '—'}
            {mode ? ` • ${mode}` : ''}
          </div>
          <div className="opacity-70">{deadline ? `Move: ${moveSeconds}s` : ''}</div>
          <div className="opacity-70">
            {matchDeadline ? `Match: ${matchSeconds}s` : ''}
          </div>
        </div>

        {/* Opponent covered hand + optional x-ray veil */}
        <div className="py-2">
          <div className="flex gap-2 justify-center relative">
            {showXray && (
              <div className="absolute inset-0 pointer-events-none">
                <div className="w-full h-full rounded-2xl bg-[radial-gradient(ellipse_at_center,rgba(0,255,255,0.18),rgba(0,0,0,0.0))] mix-blend-screen animate-pulse"></div>
              </div>
            )}
            <OpponentHand count={oppCount} name={oppWallet.slice(0, 10)} />
          </div>
          {showXray && (
            <div className="mt-1 text-center text-[11px] text-cyan-300/90">
              👁 X-ray vision (Peek) —{' '}
              {Math.max(Math.ceil(((xrayUntil as number) - Date.now()) / 1000), 1)}s
            </div>
          )}
        </div>
      </div>

      {/* Skills HUD — only show the equipped one */}
      <div className="px-3 py-2">
        <div className="max-w-5xl mx-auto">
          <div className="flex flex-wrap gap-8 items-center justify-center">
            {equippedSkill === 'PEEK' && (
              <SkillChip
                label="Peek"
                subtitle="x-ray 5s"
                hotkey="Q"
                glow="cyan"
                disabled={!skillsEnabled || !yourTurn || skillBusy !== null}
                busy={skillBusy === 'PEEK'}
                active={showXray}
                onClick={() => activateSkill('PEEK')}
              />
            )}
            {equippedSkill === 'AMPLIFY' && (
              <SkillChip
                label="Amplify"
                subtitle="next action x2"
                hotkey="W"
                glow="violet"
                disabled={!skillsEnabled || !yourTurn || amplifyPrimed || skillBusy !== null}
                busy={skillBusy === 'AMPLIFY'}
                active={amplifyPrimed}
                onClick={() => activateSkill('AMPLIFY')}
              />
            )}
            {equippedSkill === 'SHIELD' && (
              <SkillChip
                label="Shield"
                subtitle="negate next"
                hotkey="E"
                glow="emerald"
                disabled={!skillsEnabled || !yourTurn || shieldPrimed || skillBusy !== null}
                busy={skillBusy === 'SHIELD'}
                active={shieldPrimed}
                onClick={() => activateSkill('SHIELD')}
              />
            )}
            {equippedSkill === 'TIME_THIEF' && (
              <SkillChip
                label="Time Thief"
                subtitle="+5s / −5s"
                hotkey="R"
                glow="amber"
                disabled={!skillsEnabled || !yourTurn || skillBusy !== null}
                busy={skillBusy === 'TIME_THIEF'}
                onClick={() => activateSkill('TIME_THIEF')}
              />
            )}
          </div>
        </div>
      </div>

      {/* Center arena */}
      <div className="flex-1 grid place-items-center px-3 py-2">
        <NeonArena className="w-full max-w-4xl h-[42vh] md:h-[46vh] p-6">
          <div className="h-full w-full flex items-center justify-center gap-8">
            {/* Deck */}
            <div className="flex items-center gap-3">
              <div
                className={`rounded-2xl border w-16 h-24 grid place-items-center text-white/80
                            bg-white/[0.06] border-white/20 ring-1 ring-white/10 ${
                              deckFlashAt && Date.now() - (deckFlashAt ?? 0) < 300
                                ? 'animate-pulse bg-white/10'
                                : ''
                            }`}
              >
                {state?.deckCount ?? state?.deck?.length ?? '—'}
              </div>
              <div className="text-sm opacity-70">Deck</div>
            </div>

            {/* Top card pile */}
            <div
              ref={pileRef}
              className="relative rounded-2xl border border-white/30 w-20 h-28 grid place-items-center bg-white/5 shadow
                         overflow-hidden backdrop-blur-sm ring-1 ring-white/20"
            >
              {state?.top ? (
                <>
                  <Image
                    src={`/cards/${state.top.shape}.svg`}
                    alt="top"
                    fill
                    sizes="80px"
                    className="object-cover"
                  />
                  <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-black/60 text-white">
                    {state.top.value}
                  </div>
                </>
              ) : (
                <div className="text-center text-xs opacity-60">—</div>
              )}

              {/* Recycle fan animation (pile ➜ deck) */}
              <AnimatePresence>
                {recycleFan && pileRef.current && deckRef.current && (
                  <RecycleFan
                    key={recycleFan.at}
                    fromEl={pileRef.current}
                    toEl={deckRef.current}
                    count={Math.min(12, recycleFan.count)}
                    onDone={() => {}}
                  />
                )}
              </AnimatePresence>
            </div>
          </div>
        </NeonArena>
      </div>

      {/* My hand + actions */}
      <div className="sticky bottom-0 z-30 bg-gradient-to-t from-slate-950 to-slate-950/70 border-t border-white/10 px-3 pt-2 pb-3">
        <div className="flex items-center justify-between mb-2">
          <div className="text-white/80 text-sm">
            You: {wallet.slice(0, 10)} — Cards: {youCount}
          </div>
          <div className={`text-sm ${yourTurn ? 'text-emerald-400' : 'text-white/60'}`}>
            {yourTurn ? 'Your turn' : 'Opponent turn'}
          </div>
        </div>

        <Hand
          cards={hand}
          legal={isLegal}
          canDraw={state?.status === 'ACTIVE' && state?.turn === wallet}
          onPlay={(card) => handlePlay(card)}   // ✅ matches Hand’s type
          onDraw={handleDraw}
        />
      </div>

      {/* Flying card FX */}
      <AnimatePresence>
        {fx && (
          <FlyingCard
            key={`${fx.card.shape}-${fx.card.value}-${fx.last ? 'last' : 'norm'}`}
            fx={fx}
            onDone={() => setFx(null)}
          />
        )}
      </AnimatePresence>

      {/* Winner modal */}
      {showWinnerNow && state?.status === 'COMPLETE' && (
        <div className="fixed inset-0 bg-black/60 grid place-items-center z-40">
          <div className="bg-white rounded-2xl p-6 w-80 text-center">
            <div className="text-2xl font-bold mb-2">
              {winner === wallet ? 'You Win! 🎉' : winner ? 'You Lost' : 'Draw'}
            </div>
            {state?.timeoutResult?.sums && (
              <div className="text-sm text-slate-600 mb-2">
                Timeout sums — You: {state.timeoutResult.sums[wallet] ?? '—'}, Opp:{' '}
                {(() => {
                  const opp = (state.players || []).find((p: string) => p !== wallet)
                  return opp ? state.timeoutResult.sums[opp] ?? '—' : '—'
                })()}
              </div>
            )}
            <button
              onClick={() => location.reload()}
              className="mt-2 inline-block px-4 py-2 rounded-xl bg-slate-900 text-white"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Toast / Error */}
      {toast && (
        <div className="fixed bottom-3 left-1/2 -translate-x-1/2 rounded-lg bg-white/90 text-slate-900 px-3 py-2 text-sm shadow z-50">
          {toast}
        </div>
      )}
      {error && (
        <div className="fixed bottom-3 right-3 rounded-lg bg-red-600 text-white px-3 py-2 text-sm shadow z-50">
          {error}
        </div>
      )}
    </div>
  )
}

/* ------------- Skill Chip ------------- */
function SkillChip({
  label,
  subtitle,
  hotkey,
  glow,
  disabled,
  busy,
  active,
  onClick,
}: {
  label: string
  subtitle?: string
  hotkey?: string
  glow?: 'cyan' | 'violet' | 'emerald' | 'amber'
  disabled?: boolean
  busy?: boolean
  active?: boolean
  onClick?: () => void
}) {
  const glowRing =
    glow === 'cyan'
      ? 'ring-cyan-300/50 shadow-[0_0_20px_rgba(34,211,238,0.25)]'
      : glow === 'violet'
        ? 'ring-violet-300/50 shadow-[0_0_20px_rgba(196,181,253,0.25)]'
        : glow === 'emerald'
          ? 'ring-emerald-300/50 shadow-[0_0_20px_rgba(52,211,153,0.25)]'
          : glow === 'amber'
            ? 'ring-amber-300/50 shadow-[0_0_20px_rgba(252,211,77,0.25)]'
            : 'ring-white/20'

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`relative px-4 py-2 rounded-2xl text-left
                  bg-white/[0.06] backdrop-blur border border-white/10 ring-1 ${glowRing}
                  hover:bg-white/[0.1] disabled:opacity-40
                  ${active ? 'outline outline-2 outline-white/40' : ''}`}
    >
      <div className="text-sm font-semibold text-white flex items-center gap-2">
        <span>{label}</span>
        {hotkey && (
          <kbd className="text-[10px] px-1.5 py-0.5 rounded bg-black/40 border border-white/20">
            {hotkey}
          </kbd>
        )}
        {busy && <span className="text-[10px] opacity-80">…</span>}
      </div>
      {subtitle && <div className="text-[11px] text-white/70">{subtitle}</div>}
    </button>
  )
}

/* ------------- Flying card overlay ------------- */
function FlyingCard({
  fx,
  onDone,
}: {
  fx: { from: DOMRect; to: DOMRect; card: AnyCard; last: boolean }
  onDone: () => void
}) {
  const start = {
    x: fx.from.left,
    y: fx.from.top,
    w: fx.from.width,
    h: fx.from.height,
  }
  const end = { x: fx.to.left, y: fx.to.top, w: fx.to.width, h: fx.to.height }

  const base = {
    initial: {
      x: start.x,
      y: start.y,
      width: start.w,
      height: start.h,
      rotate: 0,
      scale: 1,
      opacity: 1,
    },
    animate: {
      x: end.x,
      y: end.y,
      width: end.w,
      height: end.h,
      rotate: 0,
      scale: 1,
      opacity: 1,
    },
    transition: { duration: 0.45, ease: [0.22, 0.61, 0.36, 1] as any },
  }

  const lastKeyframes = fx.last
    ? {
        initial: {
          x: start.x,
          y: start.y,
          width: start.w,
          height: start.h,
          rotate: 0,
          scale: 1,
          opacity: 1,
        },
        animate: {
          x: [start.x, (start.x + end.x) / 2, end.x],
          y: [start.y, Math.min(start.y, end.y) - 60, end.y],
          width: [start.w, end.w * 1.2, end.w],
          height: [start.h, end.h * 1.2, end.h],
          rotate: [0, 360, 405],
          scale: [1, 1.08, 1],
          opacity: [1, 1, 1],
        },
        transition: { duration: 0.6, times: [0, 0.6, 1], ease: 'easeOut' as const },
      }
    : null

  return (
    <motion.div
      className="fixed z-40 pointer-events-none"
      {...(lastKeyframes ?? base)}
      onAnimationComplete={onDone}
    >
      <div
        className="relative rounded-2xl overflow-hidden ring-2 ring-white/20 shadow-xl"
        style={{ width: '100%', height: '100%' }}
      >
        <Image
          src={`/cards/${fx.card.shape}.svg`}
          alt={`${fx.card.shape} ${fx.card.value}`}
          fill
          sizes="100px"
          className="object-cover"
        />
        <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-black/60 text-white">
          {fx.card.value}
        </div>
      </div>
    </motion.div>
  )
}

/* ------------- Recycle Fan (pile ➜ deck) ------------- */
function RecycleFan({
  fromEl,
  toEl,
  count,
  onDone,
}: {
  fromEl: HTMLElement
  toEl: HTMLElement
  count: number
  onDone: () => void
}) {
  const from = fromEl.getBoundingClientRect()
  const to = toEl.getBoundingClientRect()
  const start = { x: from.left + from.width / 2, y: from.top + from.height / 2 }
  const end = { x: to.left + to.width / 2, y: to.top + to.height / 2 }

  const items = Array.from({ length: count }).map((_, i) => {
    const delay = i * 0.03
    const wobble = ((i % 5) - 2) * 3
    const angle = ((i * 17) % 40) - 20
    return { key: i, delay, wobble, angle }
  })

  return (
    <>
      {items.map((it) => (
        <motion.div
          key={it.key}
          className="fixed pointer-events-none z-40"
          initial={{
            x: start.x + it.wobble,
            y: start.y + it.wobble,
            rotate: it.angle,
            opacity: 0.0,
            scale: 0.9,
          }}
          animate={{
            x: end.x,
            y: end.y,
            rotate: it.angle + 10,
            opacity: 0.9,
            scale: 1.0,
          }}
          exit={{ opacity: 0 }}
          transition={{
            duration: 0.45,
            delay: it.delay,
            ease: [0.22, 0.61, 0.36, 1],
          }}
          onAnimationComplete={
            it.key === items[items.length - 1].key ? onDone : undefined
          }
        >
          <div className="w-6 h-9 rounded-md bg-gradient-to-b from-slate-200 to-slate-400 shadow-lg ring-1 ring-white/30" />
        </motion.div>
      ))}
    </>
  )
}
