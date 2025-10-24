// apps/server/src/index.ts
import 'dotenv/config'
import express from 'express'
import cors from 'cors'
import { createServer } from 'http'
import { Server } from 'socket.io'
import { prisma } from './prisma'
import crypto from 'crypto'
import escrow from './routes/escrow'
import onechainRoutes from './routes/onechain'
import {
  initGame,
  applyMove,
  legalMoves,
  publicize,
  type RulesConfig,
} from './engineLocal'

/* -------------------- utils -------------------- */
const sha256Hex = (s: string) =>
  crypto.createHash('sha256').update(s, 'utf8').digest('hex')

// normalize any input we store/compare (prevents “not in room” bugs)
const norm = (s: any) => String(s ?? '').trim()

function playerIndexByWallet(match: any, wallet: string) {
  const players: any[] = Array.isArray(match.playersJson) ? match.playersJson : []
  const i = players.findIndex((p) => p?.wallet === wallet)
  if (i === -1) throw new Error('wallet not in match')
  if (i > 1) throw new Error('MVP supports 2 players only')
  return i // 0 or 1
}

/** Safely serialize Prisma rows that contain BigInt fields */
const serialize = (obj: any) =>
  JSON.parse(
    JSON.stringify(obj, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)),
  )

  const asDbId = (x: string | number | bigint): number => Number(x)

/** Canonical JSON stringify (stable key order) */
function canonical(obj: any): string {
  const seen = new WeakSet()
  const sort = (x: any): any => {
    if (x && typeof x === 'object') {
      if (seen.has(x)) return null
      seen.add(x)
      if (Array.isArray(x)) return x.map(sort)
      return Object.keys(x)
        .sort()
        .reduce((acc, k) => {
          acc[k] = sort((x as any)[k])
          return acc
        }, {} as any)
    }
    return x
  }
  return JSON.stringify(sort(obj))
}

/** Persist a move with seq + hash chain (tamper-evident) */
async function persistMove(matchId: bigint, playerWallet: string, move: any) {
  const last = await prisma.matchMove.findFirst({
    where: { matchId },
    orderBy: { seq: 'desc' },
  })
  const prevHash = last?.hash ?? null
  const nextSeq = (last?.seq ?? 0) + 1

  const payload = canonical({ matchId: matchId.toString(), playerWallet, move })
  const hashInput = (prevHash ?? '') + payload
  const hash = sha256Hex(hashInput)

  return prisma.matchMove.create({
    data: { matchId, playerWallet, moveJson: move, seq: nextSeq, prevHash, hash },
  })
}

/* -------------------- in-memory stores -------------------- */
const games = new Map<string, any>() // matchId -> FullState

/* ---------- SAFE MODE MATCHMAKING (in-memory) ---------- */
const SAFE_STAKES = new Set(['1.00', '5.00', '10.00'])
const safeQueues = new Map<string, string[]>() // stake -> [wallets]
function q(stake: string) {
  if (!safeQueues.has(stake)) safeQueues.set(stake, [])
  return safeQueues.get(stake)!
}

/* ---------- resolved-room cache (prevents "room not found" race) ---------- */
const matchedByCode = new Map<string, { matchId: string; at: number }>()
const MATCH_CACHE_MS = 60_000 // 1 minute
function rememberMatched(code: string, matchId: string) {
  matchedByCode.set(code, { matchId, at: Date.now() })
}
function lookupRecentMatch(code: string): string | null {
  const hit = matchedByCode.get(code)
  if (!hit) return null
  if (Date.now() - hit.at > MATCH_CACHE_MS) {
    matchedByCode.delete(code)
    return null
  }
  return hit.matchId
}

/** Generate a bigint ID (time-based + random) */
function newMatchId(): bigint {
  const t = BigInt(Date.now()) // ms timestamp
  const r = BigInt(Math.floor(Math.random() * 1_000_000)) // 0..999,999
  return t * 1_000_000n + r
}

function newMatchIdInt(): number {
  // stays well under 2_147_483_647
  const t = Date.now() % 1_000_000_000;     // 0..999,999,999
  const r = Math.floor(Math.random() * 1000) // 0..999
  return t * 1000 + r                        // max ~ 999,999,999,000
}
/**
 * Create a Match robustly across schemas:
 * 1) Try without id (works if schema has @default(autoincrement()) or @default(uuid()))
 * 2) If P2011 (null constraint on id), retry with a generated BigInt id.
 */
async function createMatchSafe(data: Omit<Parameters<typeof prisma.match.create>[0]['data'], 'id'> & { id?: any }) {
  try {
    // first attempt: no id supplied
    const created = await prisma.match.create({
  data: { ...(data as any), id: newMatchIdInt() },
})
return created
  } catch (err: any) {
    // if it's not a null constraint on id, rethrow
    const code = err?.code || err?.meta?.code
    const msg: string = err?.message || ''
    const looksLikeIdNull =
      code === 'P2011' ||
      /Null constraint violation .*?\(id\)/i.test(msg) ||
      /Argument id.+Missing required value/i.test(msg)

    if (!looksLikeIdNull) throw err

    // fallback: explicit BigInt id
    const created = await prisma.match.create({
      data: { ...(data as any), id: newMatchId() },
    })
    return created
  }
}

/* ---------- SAFE QUEUE: matched cache so first player can discover match ---------- */
const matchedByWallet = new Map<string, { matchId: string; at: number }>()
const SAFE_MATCH_CACHE_MS = 60_000 // 1 minute
function rememberMatchedForWallet(wallet: string, matchId: string) {
  matchedByWallet.set(wallet, { matchId, at: Date.now() })
}
function pickupMatchedForWallet(wallet: string): string | null {
  const hit = matchedByWallet.get(wallet)
  if (!hit) return null
  if (Date.now() - hit.at > SAFE_MATCH_CACHE_MS) {
    matchedByWallet.delete(wallet)
    return null
  }
  matchedByWallet.delete(wallet) // one-shot read
  return hit.matchId
}

/* ---------- RISK MODE ROOMS (in-memory) ---------- */
type RiskPlayer = { wallet: string; stake: string; accepted: boolean }
type RiskRoom = { code: string; createdAt: number; players: Map<string, RiskPlayer> }
const riskRooms = new Map<string, RiskRoom>()
function randCode(len = 6) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  let s = ''
  for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)]
  return s
}
function snapshotRoom(room?: RiskRoom) {
  if (!room) return null
  return {
    code: room.code,
    players: [...room.players.values()].map((p) => ({
      wallet: p.wallet,
      stake: p.stake,
      accepted: p.accepted,
    })),
    createdAt: room.createdAt,
  }
}

/* ---------- turn + match timers ---------- */
const TURN_MS = Number(process.env.TURN_MS || 15_000)
const MATCH_MS = Number(process.env.MATCH_MS || 5 * 60_000)

const turnTimers = new Map<string, NodeJS.Timeout>() // matchId -> timeout
const turnDeadlines = new Map<string, number>() // matchId -> epoch ms
const matchTimers = new Map<string, NodeJS.Timeout>() // matchId -> timeout
const matchDeadlines = new Map<string, number>() // matchId -> epoch ms

// One-time penalty (ms) to apply to a player's NEXT turn (used by Time Thief)
const nextTurnPenalty = new Map<string, Record<string, number>>() // matchId -> { wallet: ms }

/* ---------------- skills scaffolding ---------------- */
type Skill = 'PEEK' | 'AMPLIFY' | 'SHIELD' | 'TIME_THIEF'

type SkillBuffs = {
  [wallet: string]: {
    charges: Record<Skill, number>
    amplifyPrimed?: boolean
    shieldPrimed?: boolean
    lastUsedAt?: number
  }
}

type Ephemeral = {
  revealWindows?: { [viewerWallet: string]: number } // epoch ms
}

function ensureSkillState(g: any) {
  if (!g.buffs) g.buffs = {} as SkillBuffs
  if (!g.ephemeral) g.ephemeral = {} as Ephemeral
  if (!g.ephemeral.revealWindows) g.ephemeral.revealWindows = {}
  for (const w of g.players as string[]) {
    if (!g.buffs[w]) {
      g.buffs[w] = {
        charges: { PEEK: 1, AMPLIFY: 1, SHIELD: 1, TIME_THIEF: 1 },
      }
    } else if (!g.buffs[w].charges) {
      g.buffs[w].charges = { PEEK: 1, AMPLIFY: 1, SHIELD: 1, TIME_THIEF: 1 }
    }
  }
}

function otherOf(matchPlayers: string[], wallet: string) {
  return matchPlayers[0] === wallet ? matchPlayers[1] : matchPlayers[0]
}

async function forfeitMatch(matchIdStr: string, loserWallet: string) {
  const id = BigInt(matchIdStr)
  await persistMove(id, loserWallet, { type: 'forfeit' })

  const m = await prisma.match.findUnique({ where: { id } })
  const players = ((m?.playersJson as any[]) || []).map((p) => p.wallet)
  const winner = otherOf(players, loserWallet)

  await prisma.match.update({
    where: { id },
    data: { status: 'COMPLETE', winnerWallet: winner },
  })

  clearAllTimers(matchIdStr)
  games.delete(matchIdStr)

  io.to(`m:${id}`).emit('game:forfeit', { loser: loserWallet, winner, at: Date.now() })
}

function clearTurn(matchIdStr: string) {
  const t = turnTimers.get(matchIdStr)
  if (t) clearTimeout(t)
  turnTimers.delete(matchIdStr)
  turnDeadlines.delete(matchIdStr)
}
function clearMatch(matchIdStr: string) {
  const t = matchTimers.get(matchIdStr)
  if (t) clearTimeout(t)
  matchTimers.delete(matchIdStr)
  matchDeadlines.delete(matchIdStr)
}
function clearAllTimers(matchIdStr: string) {
  clearTurn(matchIdStr)
  clearMatch(matchIdStr)
}

/** Start per-turn timer, honoring any one-time penalty for this wallet (floor 5s). */
function startTurnTimer(matchIdStr: string, currentTurnWallet: string) {
  clearTurn(matchIdStr)

  // apply one-time penalty if present
  const penalties = nextTurnPenalty.get(matchIdStr) || {}
  const penaltyMs = Math.max(0, Number(penalties[currentTurnWallet] || 0))
  if (penaltyMs) {
    delete penalties[currentTurnWallet]
    nextTurnPenalty.set(matchIdStr, penalties)
  }

  const duration = Math.max(5_000, TURN_MS - penaltyMs)
  const deadline = Date.now() + duration
  turnDeadlines.set(matchIdStr, deadline)

  const t = setTimeout(() => {
    const g = games.get(matchIdStr)
    if (g && g.turn === currentTurnWallet && g.status !== 'COMPLETE') {
      forfeitMatch(matchIdStr, currentTurnWallet).catch(console.error)
    }
  }, duration)

  turnTimers.set(matchIdStr, t)
}

function computeHandSum(g: any, wallet: string): number {
  const cards = g?.hands?.[wallet] ?? []
  let sum = 0
  for (const c of cards) sum += Number(c?.value || 0)
  return sum
}

async function concludeMatchBySum(matchIdStr: string) {
  const g = games.get(matchIdStr)
  if (!g || g.status === 'COMPLETE') return

  const [p1, p2] = g.players as string[]
  const s1 = computeHandSum(g, p1)
  const s2 = computeHandSum(g, p2)

  let winner: string | null = null
  if (s1 < s2) winner = p1
  else if (s2 < s1) winner = p2
  else winner = null // tie

  g.status = 'COMPLETE'
  g.winner = winner

  const id = BigInt(matchIdStr)
  await prisma.match.update({
    where: { id },
    data: { status: 'COMPLETE', winnerWallet: winner },
  })

  clearAllTimers(matchIdStr)

  const room = `m:${id}`
  const sockets = await io.in(room).fetchSockets()
  for (const s of sockets) {
    const viewer = s.data?.wallet as string | undefined
    const personalized = viewer ? personalizeState(g, viewer) : publicize(g)
    s.emit('game:update', {
      state: {
        ...personalized,
        status: 'COMPLETE',
        winner,
        timeoutResult: { sums: { [p1]: s1, [p2]: s2 } },
      },
      deadline: null,
      matchDeadline: null,
    })
  }
}

function startMatchTimer(matchIdStr: string) {
  clearMatch(matchIdStr)
  const deadline = Date.now() + MATCH_MS
  matchDeadlines.set(matchIdStr, deadline)

  const t = setTimeout(() => {
    concludeMatchBySum(matchIdStr).catch(console.error)
  }, MATCH_MS)

  matchTimers.set(matchIdStr, t)
}

/* ---------- personalized state for a given viewer ---------- */
function personalizeState(full: any, wallet: string) {
  // uses engine publicize(), then swaps in the caller’s real hand
  const pub = publicize(full)

  // reveal own hand
  if (pub?.hands && full?.hands && full.hands[wallet]) {
    ;(pub as any).hands[wallet] = full.hands[wallet] // reveal only the caller’s hand
  }

  // PEEK: temporarily show opponent's real hand to the viewer only
  const until = full?.ephemeral?.revealWindows?.[wallet]
  if (until && Date.now() < until) {
    const opp = otherOf(full.players, wallet)
    if (full?.hands?.[opp]) {
      ;(pub as any).hands[opp] = full.hands[opp]
      ;(pub as any).peek = { until }
    }
  }

  // expose minimal skill HUD info
  if (full?.buffs) {
    const hud: Record<string, any> = {}
    for (const w of full.players) {
      const b = full.buffs[w]
      hud[w] = {
        charges: b?.charges ?? { PEEK: 0, AMPLIFY: 0, SHIELD: 0, TIME_THIEF: 0 },
        amplifyPrimed: !!b?.amplifyPrimed,
        shieldPrimed: !!b?.shieldPrimed,
      }
    }
    ;(pub as any).skillHud = hud
  }

  ;(pub as any).skillsEnabled = !!full?.skillsEnabled
  return pub
}

/* -------------------- express -------------------- */
const app = express()
app.use(cors())
app.use(express.json())

app.use('/api/escrow', escrow)
app.use('/api/onechain', onechainRoutes)
app.get('/', (_req, res) =>
  res.send(
    `<html><body style="font-family:system-ui;padding:16px">
       <h1>WHOT server</h1>
       <ul>
         <li><a href="/health">/health</a></li>
         <li><a href="/db/ping">/db/ping</a></li>
       </ul>
     </body></html>`,
  ),
)

/* ---------- QUICK TEST-TOKEN FALLBACK ROUTES (UI expects these) ---------- */
const testBalances = new Map<string, number>();

app.post('/api/escrow/balance', (req, res) => {
  const wallet = norm(req.body?.wallet)
  if (!wallet) return res.status(400).json({ ok:false, error:'wallet required' })
  const bal = testBalances.get(wallet) ?? 0
  return res.json({ ok: true, balance: bal })
})

app.post('/api/escrow/faucet', (req, res) => {
  const wallet = norm(req.body?.wallet)
  const amount = Number(req.body?.amount ?? 0)
  if (!wallet) return res.status(400).json({ ok:false, error:'wallet required' })
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ ok:false, error:'amount invalid' })
  const prev = testBalances.get(wallet) ?? 0
  const next = prev + amount
  testBalances.set(wallet, next)
  return res.json({ ok: true, balance: next })
})

app.post('/api/escrow/stake', (req, res) => {
  const wallet = norm(req.body?.wallet)
  const amount = Number(req.body?.amount ?? 0)
  const mode = String(req.body?.mode ?? 'SAFE')
  if (!wallet) return res.status(400).json({ ok:false, error:'wallet required' })
  if (!Number.isFinite(amount) || amount <= 0) return res.status(400).json({ ok:false, error:'amount invalid' })
  const prev = testBalances.get(wallet) ?? 0
  if (prev < amount) return res.status(400).json({ ok:false, error:'insufficient TEST balance' })
  testBalances.set(wallet, prev - amount)
  return res.json({ ok: true, staked: amount, mode, remaining: testBalances.get(wallet) ?? 0 })
})

app.get('/health', (_req, res) => res.json({ ok: true }))

app.get('/db/ping', async (_req, res) => {
  try {
    const count = await prisma.user.count()
    res.json({ ok: true, userCount: count })
  } catch (err: any) {
    console.error(err)
    res.status(500).json({ ok: false, error: err?.message || 'DB error' })
  }
})

/** Create a match */
app.post('/api/match/create', async (req, res) => {
  try {
    const mode = norm(req.body?.mode)
    const stake = norm(req.body?.stake)
    const players = Array.isArray(req.body?.players) ? req.body.players : []
    const skillsEnabled = !!req.body?.skillsEnabled
    if (!mode || !stake) return res.status(400).json({ ok: false, error: 'mode & stake required' })
    const feeBps =
      mode === 'SAFE'
        ? Number(process.env.SAFE_FEE_BPS || 500)
        : Number(process.env.RISK_FEE_BPS || 1000)

    const created = await createMatchSafe({
      mode,
      stake,
      feeBps,
      status: 'PENDING',
      skillsEnabled: !!skillsEnabled,
      playersJson: Array.isArray(players) ? players : [],
    } as any)

    return res.json({ id: created.id.toString() })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'create failed' })
  }
})

/** Join a match */
app.post('/api/match/join', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    const player = req.body?.player
    if (!matchId || !player)
      return res.status(400).json({ ok: false, error: 'matchId & player required' })
    const id = asDbId(matchId)
    const existing = await prisma.match.findUnique({ where: { id } })
    if (!existing) return res.status(404).json({ ok: false, error: 'match not found' })
    const players = Array.isArray(existing.playersJson) ? (existing.playersJson as any[]) : []
    if (players.length >= 2)
      return res.status(400).json({ ok: false, error: 'match already full' })
    players.push(player)
    const updated = await prisma.match.update({
      where: { id },
      data: { playersJson: players },
    })
    return res.json({ ok: true, match: serialize(updated) })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'join failed' })
  }
})

/** Get match state */
app.get('/api/match/state/:id', async (req, res) => {
  try {
    const id = BigInt(req.params.id)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'not found' })
    return res.json({ ok: true, match: serialize(m) })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'fetch failed' })
  }
})

/* ----------------- sockets ----------------- */
const http = createServer(app)
const io = new Server(http, { cors: { origin: '*' } })

io.on('connection', (socket) => {
  console.log('socket connected', socket.id)

  socket.on(
    'match:join',
    async ({ matchId, wallet }: { matchId: string | number; wallet: string }) => {
      try {
        const id = asDbId(matchId)
        const room = `m:${id}`
        socket.join(room)
        socket.data.wallet = wallet
        socket.data.matchId = id.toString()

        io.to(room).emit('match:presence', { type: 'join', wallet, at: Date.now() })
        console.log(`[room ${room}] ${wallet} joined`)
      } catch (e) {
        console.error('join error', e)
        socket.emit('error', { error: 'join_failed' })
      }
    },
  )

  socket.on(
    'match:leave',
    ({ matchId, wallet }: { matchId: string | number; wallet: string }) => {
      const room = `m:${asDbId(matchId)}`
      socket.leave(room)
      io.to(room).emit('match:presence', { type: 'leave', wallet, at: Date.now() })
      console.log(`[room ${room}] ${wallet} left`)
    },
  )

  socket.on(
    'match:move',
    async ({
      matchId,
      wallet,
      move,
    }: {
      matchId: string | number
      wallet: string
      move: any
    }) => {
      try {
        const id = BigInt(matchId)
        const row = await persistMove(id, wallet, move)
        io.to(`m:${id}`).emit('match:move', {
          wallet,
          move,
          seq: row.seq,
          hash: row.hash,
          at: Date.now(),
        })
      } catch (e) {
        console.error('move error', e)
        socket.emit('error', { error: 'move_failed' })
      }
    },
  )

  socket.on('disconnect', () => console.log('socket disconnected', socket.id))
})


// Equip (pre-game or mid-game HUD) — does NOT start/stop the game
app.post('/api/skill/equip', async (req, res) => {
  try {
    const code = String(req.body?.code ?? '').trim().toUpperCase() || null
    const matchId = req.body?.matchId ? String(req.body.matchId) : null
    const wallet = String(req.body?.wallet ?? '').trim()
    const skill = (req.body?.skill ?? null) as string | null
    if (!wallet || !skill) return res.status(400).json({ ok:false, error:'wallet & skill required' })

    // 1) If a live game exists, just stash on runtime HUD and broadcast — never error
    if (matchId) {
      const g = games.get(matchId)
      if (g) {
        ;(g as any).equipped ||= {}
        ;(g as any).equipped[wallet] = skill
        // push a lightweight HUD update
        const room = `m:${BigInt(matchId)}`
        const sockets = await io.in(room).fetchSockets()
        for (const s of sockets) {
          const viewer = s.data?.wallet as string | undefined
          const personalized = viewer ? personalizeState(g, viewer) : publicize(g)
          s.emit('game:update', {
            state: personalized,
            // no timers changed
            deadline: turnDeadlines.get(matchId) ?? null,
            matchDeadline: matchDeadlines.get(matchId) ?? null,
            event: { type:'equip', by: wallet, skill }
          })
        }
        return res.json({ ok:true, scope:'game' })
      }

      // not live yet → persist on the match row so autostart/start will pick it up
      const id = BigInt(matchId)
      const m = await prisma.match.findUnique({ where: { id } })
      if (m) {
        const players = Array.isArray(m.playersJson) ? (m.playersJson as any[]) : []
        const idx = players.findIndex(p => p?.wallet === wallet)
        if (idx >= 0) {
          players[idx] = { ...players[idx], equippedSkill: skill }
          await prisma.match.update({ where:{ id }, data:{ playersJson: players } })
          return res.json({ ok:true, scope:'match' })
        }
      }
    }

    // 2) If we have a risk-room code, stash it there
    if (code) {
      const room = riskRooms.get(code)
      if (!room) return res.status(404).json({ ok:false, error:'room not found' })
      ;((room as any).equippedBy ||= {})[wallet] = skill
      return res.json({ ok:true, scope:'room' })
    }

    // If neither matchId nor code, still succeed so the UI never “kills” the game flow
    return res.json({ ok:true, scope:'noop' })
  } catch (e:any) {
    console.error(e)
    return res.status(500).json({ ok:false, error: e?.message || 'equip failed' })
  }
})

/* ----------------- Safe queue ----------------- */
app.post('/api/queue/safe', async (req, res) => {
  try {
    const stake = norm(req.body?.stake)
    const wallet = norm(req.body?.wallet)
    const skillsEnabled = !!req.body?.skillsEnabled
    const characterId = req.body?.characterId ?? null
    const equippedSkill = req.body?.equippedSkill ?? null

    if (!stake || !wallet)
      return res.status(400).json({ ok: false, error: 'stake & wallet required' })
    if (!SAFE_STAKES.has(stake))
      return res.status(400).json({ ok: false, error: 'invalid stake (SAFE)' })

    const queue = q(stake)
    if (queue.length > 0) {
      const opponentWallet = queue.shift()!
      const feeBps = Number(process.env.SAFE_FEE_BPS || 500)

      const created = await createMatchSafe({
        mode: 'SAFE',
        stake,
        feeBps,
        status: 'PENDING',
        skillsEnabled: !!skillsEnabled || true,
        playersJson: [
          { wallet: opponentWallet },
          { wallet, characterId: characterId ?? null, equippedSkill: equippedSkill ?? null },
        ],
      } as any)

      rememberMatchedForWallet(opponentWallet, created.id.toString())
      rememberMatchedForWallet(wallet, created.id.toString())
      return res.json({ matched: true, matchId: created.id.toString() })
    }
    queue.push(wallet)
    return res.json({ matched: false, queued: true, position: queue.length })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'queue failed' })
  }
})

app.post('/api/queue/safe/cancel', (req, res) => {
  const stake = norm(req.body?.stake)
  const wallet = norm(req.body?.wallet)
  if (!stake || !wallet || !SAFE_STAKES.has(stake))
    return res.status(400).json({ ok: false, error: 'stake & wallet required' })
  const queue = q(stake)
  const i = queue.indexOf(wallet)
  if (i >= 0) queue.splice(i, 1)
  return res.json({ ok: true, cancelled: i >= 0 })
})

/** SAFE queue: check if I’ve been matched (one-shot) */
app.get('/api/queue/safe/status/:wallet', (req, res) => {
  const wallet = norm(req.params.wallet)
  if (!wallet) return res.status(400).json({ ok: false, error: 'wallet required' })
  const matchId = pickupMatchedForWallet(wallet)
  if (matchId) return res.json({ ok: true, matched: true, matchId })
  return res.json({ ok: true, matched: false })
})

/* ----------------- Risk rooms ----------------- */
app.post('/api/risk/create', (req, res) => {
  const wallet = norm(req.body?.wallet)
  const stake = norm(req.body?.stake)
  const equippedSkill = req.body?.equippedSkill ?? null
  if (!wallet || !stake)
    return res.status(400).json({ ok: false, error: 'wallet & stake required' })
  const code = randCode()
  const room: RiskRoom = {
    code,
    createdAt: Date.now(),
    players: new Map<string, RiskPlayer>([
      [wallet, { wallet, stake, accepted: false }],
    ]),
  }
  ;(room as any).equippedBy = { [wallet]: equippedSkill ?? null }
  riskRooms.set(code, room)
  return res.json({ ok: true, code, room: snapshotRoom(room) })
})

app.post('/api/risk/join', (req, res) => {
  const code = norm(req.body?.code).toUpperCase()
  const wallet = norm(req.body?.wallet)
  const stake = norm(req.body?.stake)
  const equippedSkill = (req.body?.equippedSkill ?? null) as string | null
  if (!code || !wallet || !stake)
    return res.status(400).json({ ok: false, error: 'code, wallet, stake required' })

  const room = riskRooms.get(code)
  if (!room) return res.status(404).json({ ok: false, error: 'room not found' })
  if (room.players.has(wallet))
    return res.status(400).json({ ok: false, error: 'already joined' })
  // MVP → 2 players
  if (room.players.size >= 2)
    return res.status(400).json({ ok: false, error: 'room full' })

  room.players.set(wallet, { wallet, stake, accepted: false })
  ;((room as any).equippedBy ||= {})[wallet] = equippedSkill
  return res.json({ ok: true, room: snapshotRoom(room) })
})

/** Idempotent accept (fixes "room not found" race) */
app.post('/api/risk/accept', async (req, res) => {
  try {
    const code = norm(req.body?.code).toUpperCase()
    const wallet = norm(req.body?.wallet)
    if (!code || !wallet)
      return res.status(400).json({ ok: false, error: 'code & wallet required' })

    const recent = lookupRecentMatch(code)
    if (recent) return res.json({ ok: true, matched: true, matchId: recent, fromCache: true })

    const room = riskRooms.get(code)
    if (!room) {
      const again = lookupRecentMatch(code)
      if (again) return res.json({ ok: true, matched: true, matchId: again, fromCache: true })
      return res.status(404).json({ ok: false, error: 'room not found' })
    }

    const p = room.players.get(wallet)
    if (!p) return res.status(400).json({ ok: false, error: 'not in room' })
    p.accepted = true

    const players = [...room.players.values()]
    const everyoneAccepted = players.length >= 2 && players.every((x) => x.accepted)
    if (!everyoneAccepted) return res.json({ ok: true, room: snapshotRoom(room) })

    const feeBps = Number(process.env.RISK_FEE_BPS || 1000)
    const total = players.reduce((acc, x) => acc + Number(x.stake), 0).toFixed(2)

    const created = await createMatchSafe({
      mode: 'RISK',
      stake: total,
      feeBps,
      status: 'PENDING',
      skillsEnabled: true,
      playersJson: players.map((p) => ({
        wallet: p.wallet,
        stake: p.stake,
        equippedSkill: ((riskRooms.get(code) as any)?.equippedBy || {})[p.wallet] ?? null
      })),
    })

    rememberMatched(code, created.id.toString())
    riskRooms.delete(code)

    return res.json({ ok: true, matched: true, matchId: created.id.toString() })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'accept failed' })
  }
})

/** Optional: quick status check for UIs */
app.get('/api/risk/status/:code', (req, res) => {
  const code = norm(req.params.code).toUpperCase()

  const recent = lookupRecentMatch(code)
  if (recent) return res.json({ ok: true, matched: true, matchId: recent })

  const room = riskRooms.get(code)
  if (!room) return res.json({ ok: true, exists: false, matched: false })

  return res.json({ ok: true, exists: true, matched: false, room: snapshotRoom(room) })
})

app.post('/api/risk/decline', (req, res) => {
  const code = norm(req.body?.code).toUpperCase()
  if (!code) return res.status(400).json({ ok: false, error: 'code required' })
  const ok = riskRooms.delete(code)
  return res.json({ ok, closed: ok })
})

/* ----------------- Commit / Reveal / Verify ----------------- */
app.post('/api/commit/player', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    const wallet = norm(req.body?.wallet)
    const commit = norm(req.body?.commit)
    if (!matchId || !wallet || !commit)
      return res.status(400).json({ ok: false, error: 'matchId, wallet, commit required' })
    const id = BigInt(matchId)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })
    const idx = playerIndexByWallet(m, wallet)
    const data: any = {}
    if (idx === 0) {
      if (m.seedCommitP1) return res.status(400).json({ ok: false, error: 'already committed' })
      data.seedCommitP1 = commit
    } else {
      if (m.seedCommitP2) return res.status(400).json({ ok: false, error: 'already committed' })
      data.seedCommitP2 = commit
    }
    const updated = await prisma.match.update({ where: { id }, data })
    const ready = Boolean(updated.seedCommitP1 && updated.seedCommitP2 && updated.serverCommit)
    if (ready && updated.status !== 'ACTIVE')
      await prisma.match.update({ where: { id }, data: { status: 'ACTIVE' } })
    return res.json({ ok: true, ready })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'commit failed' })
  }
})

app.post('/api/commit/server', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    if (!matchId)
      return res.status(400).json({ ok: false, error: 'matchId required' })
    const id = BigInt(matchId)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })
    if (m.serverCommit)
      return res.status(400).json({ ok: false, error: 'server already committed' })
    const salt = crypto.randomBytes(32).toString('hex')
    const commit = sha256Hex(salt)
    const updated = await prisma.match.update({
      where: { id },
      data: { serverCommit: commit, serverSalt: salt },
    })
    const ready = Boolean(updated.seedCommitP1 && updated.seedCommitP2 && updated.serverCommit)
    if (ready && updated.status !== 'ACTIVE')
      await prisma.match.update({ where: { id }, data: { status: 'ACTIVE' } })
    return res.json({ ok: true, committed: true })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'server commit failed' })
  }
})

app.post('/api/reveal/player', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    const wallet = norm(req.body?.wallet)
    const seed = norm(req.body?.seed)
    if (!matchId || !wallet || !seed)
      return res.status(400).json({ ok: false, error: 'matchId, wallet, seed required' })
    const id = BigInt(matchId)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })
    const idx = playerIndexByWallet(m, wallet)
    const commitExpected = idx === 0 ? m.seedCommitP1 : m.seedCommitP2
    if (!commitExpected) return res.status(400).json({ ok: false, error: 'no prior commit' })
    const commitActual = sha256Hex(seed)
    if (commitActual !== commitExpected)
      return res.status(400).json({ ok: false, error: 'seed does not match commit' })
    const data: any = {}
    if (idx === 0) {
      if (m.seedRevealP1)
        return res.status(400).json({ ok: false, error: 'already revealed' })
      data.seedRevealP1 = seed
    } else {
      if (m.seedRevealP2)
        return res.status(400).json({ ok: false, error: 'already revealed' })
      data.seedRevealP2 = seed
    }
    const updated = await prisma.match.update({ where: { id }, data })
    const bothRevealed = Boolean(updated.seedRevealP1 && updated.seedRevealP2 && updated.serverSalt)
    if (bothRevealed && updated.status !== 'REVEAL')
      await prisma.match.update({ where: { id }, data: { status: 'REVEAL' } })
    return res.json({ ok: true, bothRevealed })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'reveal failed' })
  }
})

app.get('/api/verify/:id', async (req, res) => {
  try {
    const id = BigInt(req.params.id)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'not found' })
    const issues: string[] = []

    if (m.seedCommitP1 && m.seedRevealP1) {
      if (sha256Hex(m.seedRevealP1) !== m.seedCommitP1)
        issues.push('P1 reveal does not match commit')
    } else {
      issues.push('P1 missing commit or reveal')
    }

    if (m.seedCommitP2 && m.seedRevealP2) {
      if (sha256Hex(m.seedRevealP2) !== m.seedCommitP2)
        issues.push('P2 reveal does not match commit')
    } else {
      issues.push('P2 missing commit or reveal')
    }

    if (m.serverCommit && m.serverSalt) {
      if (sha256Hex(m.serverSalt) !== m.serverCommit)
        issues.push('Server salt does not match commit')
    } else {
      issues.push('Server missing commit or salt')
    }

    let combined: string | null = null
    if (issues.length === 0)
      combined = sha256Hex(`${m.seedRevealP1}:${m.seedRevealP2}:${m.serverSalt}`)

    return res.json({
      ok: issues.length === 0,
      issues,
      commits: {
        p1: m.seedCommitP1 ?? null,
        p2: m.seedCommitP2 ?? null,
        server: m.serverCommit ?? null,
      },
      reveals: {
        p1: m.seedRevealP1 ? '[REVEALED]' : null,
        p2: m.seedRevealP2 ? '[REVEALED]' : null,
        serverSalt: m.serverSalt ? '[REVEALED]' : null,
      },
      combinedSeed: combined,
    })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'verify failed' })
  }
})

/* ----------------- DEV: autostart (seed commits + reveals + salt) ----------------- */
app.post('/api/dev/autostart', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    if (!matchId) return res.status(400).json({ ok: false, error: 'matchId required' })

    const id = BigInt(matchId)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })

    const players = (Array.isArray(m.playersJson) ? (m.playersJson as any[]) : []).map(
      (p) => p.wallet,
    )
    if (players.length < 2) return res.status(400).json({ ok: false, error: 'need 2 players' })

    const data: any = {}
    const ensure = (hasCommit?: string | null, hasReveal?: string | null) => {
      if (hasCommit && hasReveal) return null
      const seed = crypto.randomBytes(32).toString('hex')
      const commit = sha256Hex(seed)
      return { seed, commit }
    }

    const p1 = ensure(m.seedCommitP1, m.seedRevealP1)
    if (p1) {
      data.seedCommitP1 = p1.commit
      data.seedRevealP1 = p1.seed
    }

    const p2 = ensure(m.seedCommitP2, m.seedRevealP2)
    if (p2) {
      data.seedCommitP2 = p2.commit
      data.seedRevealP2 = p2.seed
    }

    if (!m.serverCommit || !m.serverSalt) {
      const salt = crypto.randomBytes(32).toString('hex')
      data.serverSalt = salt
      data.serverCommit = sha256Hex(salt)
    }

    const updated = Object.keys(data).length
      ? await prisma.match.update({ where: { id }, data })
      : m

    const combined = sha256Hex(
      `${updated.seedRevealP1}:${updated.seedRevealP2}:${updated.serverSalt}`,
    )
    const cfg: RulesConfig = { players, handSize: 5 }
    const full = initGame(combined, cfg)

    // skills
    ;(full as any).skillsEnabled = !!(updated as any).skillsEnabled
    ensureSkillState(full)

    // attach equipped skills map from match row to runtime state
    const equippedMap: Record<string, string | null> = {}
    for (const w of players) {
      const row = (updated.playersJson as any[]).find((pp: any) => pp.wallet === w)
      equippedMap[w] = row?.equippedSkill ?? null
    }
    ;(full as any).equipped = equippedMap

    games.set(id.toString(), full)
    startTurnTimer(id.toString(), full.turn)
    startMatchTimer(id.toString())

    const room = `m:${id}`
    const sockets = await io.in(room).fetchSockets()
    for (const s of sockets) {
      const viewer = s.data?.wallet as string | undefined
      const personalized = viewer ? personalizeState(full, viewer) : publicize(full)
      s.emit('game:update', {
        state: personalized,
        deadline: turnDeadlines.get(id.toString()) ?? null,
        matchDeadline: matchDeadlines.get(id.toString()) ?? null,
        animation: { deal: true, at: Date.now() },
      })
    }

    return res.json({
      ok: true,
      state: publicize(full),
      deadline: turnDeadlines.get(id.toString()) ?? null,
      matchDeadline: matchDeadlines.get(id.toString()) ?? null,
    })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'autostart failed' })
  }
})

// alias: keep older clients working
app.post('/api/dev/fast-start', async (req, res) => {
  req.url = '/api/dev/autostart'
  // @ts-ignore
  app._router.handle(req, res, () => {})
})

/* ----------------- Skill activation ----------------- */
app.post('/api/skill/activate', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    const wallet = norm(req.body?.wallet)
    const skill = String(req.body?.skill)
    if (!matchId || !wallet || !skill)
      return res.status(400).json({ ok: false, error: 'matchId, wallet, skill required' })

    const key = String(matchId)
    const g = games.get(key)
    if (!g) return res.status(404).json({ ok: false, error: 'game not started' })
    if (g.status === 'COMPLETE') return res.status(400).json({ ok: false, error: 'game complete' })
    if (!g.skillsEnabled) return res.status(400).json({ ok: false, error: 'skills disabled' })
    if (!(g.players as string[]).includes(wallet))
      return res.status(403).json({ ok: false, error: 'not in match' })

    ensureSkillState(g)

    const buffs = g.buffs[wallet]
    const charges = buffs.charges as Record<Skill, number>
    if ((charges[skill as Skill] ?? 0) <= 0)
      return res.status(400).json({ ok: false, error: 'no charges left' })

    const yourTurn = g.turn === wallet
    const opp = otherOf(g.players, wallet)

    if ((skill === 'PEEK' || skill === 'AMPLIFY' || skill === 'TIME_THIEF') && !yourTurn) {
      return res.status(400).json({ ok: false, error: 'must be your turn' })
    }
    if (skill === 'SHIELD' && !yourTurn) {
      return res.status(400).json({ ok: false, error: 'shield can be primed on your turn only' })
    }

    let payload: any = {}
    let event: any = undefined

    switch (skill as Skill) {
      case 'PEEK': {
        const until = Date.now() + 5000
        g.ephemeral.revealWindows![wallet] = until
        buffs.lastUsedAt = Date.now()
        event = { type: 'skill', skill: 'PEEK', by: wallet, data: { until } }
        payload = { until }
        break
      }
      case 'AMPLIFY': {
        buffs.amplifyPrimed = true
        buffs.lastUsedAt = Date.now()
        event = { type: 'skill', skill: 'AMPLIFY', by: wallet }
        break
      }
      case 'SHIELD': {
        buffs.shieldPrimed = true
        buffs.lastUsedAt = Date.now()
        event = { type: 'skill', skill: 'SHIELD', by: wallet }
        break
      }
      case 'TIME_THIEF': {
        const addMs = 5_000
        const penalties = nextTurnPenalty.get(key) || {}
        penalties[opp] = Math.max(Number(penalties[opp] || 0), addMs)
        nextTurnPenalty.set(key, penalties)

        const currentDeadline = turnDeadlines.get(key)
        if (yourTurn && currentDeadline && currentDeadline > Date.now()) {
          const remaining = currentDeadline - Date.now() + addMs
          clearTurn(key)
          const newDeadline = Date.now() + remaining
          turnDeadlines.set(key, newDeadline)
          const t = setTimeout(() => {
            const gg = games.get(key)
            if (gg && gg.turn === wallet && gg.status !== 'COMPLETE') {
              forfeitMatch(key, wallet).catch(console.error)
            }
          }, remaining)
          turnTimers.set(key, t)
        }

        buffs.lastUsedAt = Date.now()
        event = { type: 'skill', skill: 'TIME_THIEF', by: wallet, data: { addMs, oppPenaltyMs: addMs } }
        payload = { addMs, opp: opp }
        break
      }
      default:
        return res.status(400).json({ ok: false, error: 'unknown skill' })
    }

    charges[skill as Skill] = Math.max(0, (charges[skill as Skill] ?? 0) - 1)

    const row = await persistMove(BigInt(matchId), wallet, { type: 'skill', skill, payload })

    const room = `m:${BigInt(matchId)}`
    const sockets = await io.in(room).fetchSockets()
    for (const s of sockets) {
      const viewer = s.data?.wallet as string | undefined
      const personalized = viewer ? personalizeState(g, viewer) : publicize(g)
      s.emit('game:update', {
        state: personalized,
        last: { seq: row.seq, hash: row.hash },
        deadline: turnDeadlines.get(key) ?? null,
        matchDeadline: matchDeadlines.get(key) ?? null,
        event,
      })
    }

    return res.json({
      ok: true,
      state: publicize(g),
      deadline: turnDeadlines.get(key) ?? null,
      matchDeadline: matchDeadlines.get(key) ?? null,
      event,
    })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'skill activate failed' })
  }
})

/* ----------------- Game: start / move / state ----------------- */
app.post('/api/game/start', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    const id = BigInt(matchId)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })
    if (!m.seedRevealP1 || !m.seedRevealP2 || !m.serverSalt)
      return res.status(400).json({ ok: false, error: 'reveals incomplete' })

    const combined = sha256Hex(`${m.seedRevealP1}:${m.seedRevealP2}:${m.serverSalt}`)
    const players = (m.playersJson as any[]).map((p) => p.wallet)
    const cfg: RulesConfig = { players, handSize: 5 }
    const full = initGame(combined, cfg)

    ;(full as any).skillsEnabled = !!(m as any).skillsEnabled
    ensureSkillState(full)

    games.set(m.id.toString(), full)
    startTurnTimer(m.id.toString(), full.turn)
    startMatchTimer(m.id.toString())

    const room = `m:${m.id}`
    const sockets = await io.in(room).fetchSockets()
    for (const s of sockets) {
      const viewer = s.data?.wallet as string | undefined
      const personalized = viewer ? personalizeState(full, viewer) : publicize(full)
      s.emit('game:update', {
        state: personalized,
        deadline: turnDeadlines.get(m.id.toString()) ?? null,
        matchDeadline: matchDeadlines.get(m.id.toString()) ?? null,
        animation: { deal: true, at: Date.now() },
      })
    }

    return res.json({
      ok: true,
      state: publicize(full),
      deadline: turnDeadlines.get(m.id.toString()) ?? null,
      matchDeadline: matchDeadlines.get(m.id.toString()) ?? null,
    })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'start failed' })
  }
})

app.post('/api/game/move', async (req, res) => {
  try {
    const matchId = norm(req.body?.matchId)
    const wallet = norm(req.body?.wallet)
    const move = req.body?.move
    const key = String(matchId)
    const g = games.get(key)
    if (!g) return res.status(404).json({ ok: false, error: 'game not started' })
    if (g.status === 'COMPLETE')
      return res.status(400).json({ ok: false, error: 'game complete' })

    ensureSkillState(g)

    const legals = legalMoves(g, wallet)
    const isLegal =
      move?.type === 'draw' ||
      legals.some(
        (lm: any) =>
          lm.type === 'play' &&
          lm.card.shape === move?.card?.shape &&
          lm.card.value === move?.card?.value,
      )
    if (!isLegal) return res.status(400).json({ ok: false, error: 'illegal move' })

    const beforeRecycleCount = g.recycleCount ?? 0

    const next = applyMove(g, wallet, move)

    if (move.type === 'play') {
      g.buffs[wallet].amplifyPrimed = g.buffs[wallet].amplifyPrimed && g.buffs[wallet].amplifyPrimed
    }

    games.set(key, next)

    const row = await persistMove(BigInt(matchId), wallet, move)

    startTurnTimer(key, next.turn)
    const deadline = turnDeadlines.get(key) ?? null
    const mdeadline = matchDeadlines.get(key) ?? null

    const event =
      next.lastEvent?.type === 'recycle' && next.recycleCount > beforeRecycleCount
        ? {
            type: 'recycle' as const,
            count: next.lastEvent.count,
            fx: { flash: true, sfx: 'shuffle-soft' as const },
          }
        : undefined

    const room = `m:${BigInt(matchId)}`
    const sockets = await io.in(room).fetchSockets()
    for (const s of sockets) {
      const viewer = s.data?.wallet as string | undefined
      const personalized = viewer ? personalizeState(next, viewer) : publicize(next)
      s.emit('game:update', {
        state: personalized,
        last: { seq: row.seq, hash: row.hash },
        deadline,
        matchDeadline: mdeadline,
        ...(event ? { event } : {}),
      })
    }

    return res.json({
      ok: true,
      state: publicize(next),
      deadline,
      matchDeadline: mdeadline,
      ...(event ? { event } : {}),
    })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'move failed' })
  }
})

app.get('/api/game/state/:id', (req, res) => {
  const key = String(req.params.id)
  const g = games.get(key)
  if (!g) return res.status(404).json({ ok: false, error: 'game not started' })

  const wallet = String(req.query.wallet ?? '')
  const state = wallet ? personalizeState(g, wallet) : publicize(g)

  return res.json({
    ok: true,
    state,
    deadline: turnDeadlines.get(key) ?? null,
    matchDeadline: matchDeadlines.get(key) ?? null,
  })
})

/** Return current deadlines for countdowns */
app.get('/api/game/deadline/:id', (req, res) => {
  const key = String(req.params.id)
  const deadline = turnDeadlines.get(key) ?? null
  const mdeadline = matchDeadlines.get(key) ?? null
  res.json({ ok: true, deadline, matchDeadline: mdeadline, turnMs: TURN_MS, matchMs: MATCH_MS })
})

/* ----------------- Move log: list / replay / audit ----------------- */
app.get('/api/match/moves/:id', async (req, res) => {
  try {
    const id = BigInt(req.params.id)
    const from = Math.max(parseInt(String(req.query.from ?? '1'), 10) || 1, 1)
    const limit = Math.min(parseInt(String(req.query.limit ?? '200'), 10) || 200, 1000)
    const moves = await prisma.matchMove.findMany({
      where: { matchId: id, seq: { gte: from } },
      orderBy: { seq: 'asc' },
      take: limit,
    })
    return res.json({ ok: true, moves })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'fetch moves failed' })
  }
})

app.get('/api/match/replay/:id', async (req, res) => {
  try {
    const id = BigInt(req.params.id)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })
    if (!m.seedRevealP1 || !m.seedRevealP2 || !m.serverSalt)
      return res.status(400).json({ ok: false, error: 'reveals incomplete' })

    const combined = sha256Hex(`${m.seedRevealP1}:${m.seedRevealP2}:${m.serverSalt}`)
    const players = (m.playersJson as any[]).map((p) => p.wallet)
    const cfg: RulesConfig = { players, handSize: 5 }
    let g = initGame(combined, cfg)

    const moves = await prisma.matchMove.findMany({
      where: { matchId: id },
      orderBy: { seq: 'asc' },
    })
    for (const mv of moves) g = applyMove(g, mv.playerWallet, mv.moveJson as any)

    return res.json({ ok: true, state: publicize(g), count: moves.length })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'replay failed' })
  }
})

app.get('/api/match/audit/:id', async (req, res) => {
  try {
    const id = BigInt(req.params.id)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })

    const moves = await prisma.matchMove.findMany({
      where: { matchId: id },
      orderBy: { seq: 'asc' },
    })
    const issues: string[] = []

    let prev: string | null = null
    for (const mv of moves) {
      if (mv.prevHash !== prev) issues.push(`seq ${mv.seq}: prevHash mismatch`)
      const payload = canonical({
        matchId: id.toString(),
        playerWallet: mv.playerWallet,
        move: mv.moveJson as any,
      })
      const expect = sha256Hex((prev ?? '') + payload)
      if (mv.hash !== expect) issues.push(`seq ${mv.seq}: hash mismatch`)
      prev = mv.hash
    }

    if (m.seedRevealP1 && m.seedRevealP2 && m.serverSalt) {
      const combined = sha256Hex(`${m.seedRevealP1}:${m.seedRevealP2}:${m.serverSalt}`)
      const players = (m.playersJson as any[]).map((p) => p.wallet)
      const cfg: RulesConfig = { players, handSize: 5 }
      let g = initGame(combined, cfg)
      try {
        for (const mv of moves) g = applyMove(g, mv.playerWallet, mv.moveJson as any)
      } catch (err: any) {
        issues.push(`engine error: ${err?.message || 'unknown'}`)
      }
      if (m.status === 'COMPLETE' && publicize(g).status !== 'COMPLETE') {
        issues.push('engine status not COMPLETE but match is COMPLETE')
      }
    } else {
      issues.push('reveals incomplete: cannot verify determinism')
    }

    return res.json({ ok: issues.length === 0, issues, count: moves.length })
  } catch (e: any) {
    console.error(e)
    return res.status(500).json({ ok: false, error: e?.message || 'audit failed' })
  }
})

/* ----------------- listen ----------------- */
const PORT = process.env.PORT || 4000
http.listen(PORT, () => console.log(`server listening on :${PORT}`))
