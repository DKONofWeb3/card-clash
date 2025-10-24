// apps/server/src/engineLocal.ts
import crypto from 'crypto'

/* ----------------------------------------------------------
   Types
---------------------------------------------------------- */

export type Shape = 'circle' | 'triangle' | 'square' | 'plus' | 'star'
// NOTE: include 14 for General Market
export type Value = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 14
export type Card = { shape: Shape; value: Value }

export type RulesConfig = {
  players: string[]
  handSize: number
}

type Status = 'ACTIVE' | 'COMPLETE'
type Move =
  | { type: 'draw' }
  | { type: 'play'; card: Card }

type Hands = Record<string, Card[]>

/** Server can set this to true at match start; HUD + skills ride on top */
type Skill = 'PEEK' | 'AMPLIFY' | 'SHIELD' | 'TIME_THIEF'
export type SkillCharges = Record<Skill, number>
export type SkillBuffs = {
  [wallet: string]: {
    charges: SkillCharges
    amplifyPrimed?: boolean
    shieldPrimed?: boolean
    lastUsedAt?: number
  }
}
export type Ephemeral = {
  // viewer-specific reveal windows; server personalizes actual cards
  revealWindows?: { [viewerWallet: string]: number }
}

export type FullState = {
  players: string[]
  hands: Hands
  deck: Card[]
  discard: Card[]
  top: Card | null
  turn: string
  status: Status
  winner?: string | null

  // UX + audit
  recycleCount: number
  lastEvent?: { type: 'recycle' | 'skill' | 'play' | 'draw'; [k: string]: any }

  // Skills
  skillsEnabled?: boolean
  buffs?: SkillBuffs
  ephemeral?: Ephemeral
}

export type PublicCard = Card
export type PublicState = {
  players: string[]
  hands: Record<string, number | Card[]> // caller’s hand will be swapped in server personalize()
  deckCount: number
  top: Card | null
  turn: string
  status: Status
  winner?: string | null
  recycleCount: number
  lastEvent?: FullState['lastEvent']
  // Optional carrier for Peek window (server may add {peek:{until}})
}

/* ----------------------------------------------------------
   Deterministic RNG
---------------------------------------------------------- */

function sha256Hex(s: string) {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex')
}

// xorshift32 from a hash seed
function rngFromSeed(seed: string) {
  let x = parseInt(seed.slice(0, 8), 16) || 0x9e3779b9
  const next = () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    // keep unsigned 32
    x >>>= 0
    return x / 0xffffffff
  }
  return { next }
}

function shuffle<T>(arr: T[], seed: string): T[] {
  const r = rngFromSeed(seed)
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/* ----------------------------------------------------------
   Deck / Setup
---------------------------------------------------------- */

const SHAPES: Shape[] = ['circle', 'triangle', 'square', 'plus', 'star']
// Include 14 for General Market
const VALUES: Value[] = [1,2,3,4,5,6,7,8,9,14]

// Simple WHOT-ish pile: 5 shapes × (1..9 & 14) = 50 cards
function buildDeck(): Card[] {
  const out: Card[] = []
  for (const s of SHAPES) for (const v of VALUES) out.push({ shape: s, value: v as Value })
  return out
}

export function initGame(seed: string, cfg: RulesConfig): FullState {
  if (!Array.isArray(cfg.players) || cfg.players.length < 2)
    throw new Error('need at least 2 players')
  const players = cfg.players.slice(0, 2)

  const deck0 = shuffle(buildDeck(), seed)
  const hands: Hands = Object.fromEntries(players.map(p => [p, [] as Card[]]))
  const discard: Card[] = []

  // Deal round-robin
  let deck = deck0.slice()
  for (let i = 0; i < cfg.handSize; i++) {
    for (const p of players) {
      hands[p].push(deck.shift()!)
    }
  }

  // Flip top from deck (no special filter here; simplest start)
  let top: Card | null = null
  while (deck.length) {
    const c = deck.shift()!
    top = c
    break
  }

  const st: FullState = {
    players,
    hands,
    deck,
    discard,
    top,
    turn: players[0],
    status: 'ACTIVE',
    winner: null,
    recycleCount: 0,
    lastEvent: { type: 'play', by: 'INIT' },
    skillsEnabled: false,
    buffs: undefined,
    ephemeral: { revealWindows: {} },
  }
  return st
}

/* ----------------------------------------------------------
   Legal moves
---------------------------------------------------------- */

// Action values mapping (9 is NOT an action; 7 is NOT an action)
// 1=Hold On, 2=Pick Two, 5=Pick Three, 8=Suspend/Skip, 14=General Market
const ACTION_VALUES = new Set<Value>([1,2,5,8,14])

export function legalMoves(state: FullState, wallet: string): Move[] {
  if (state.status !== 'ACTIVE' || state.turn !== wallet) return []
  const my = state.hands[wallet] || []
  const out: Move[] = []
  const t = state.top
  for (const c of my) {
    if (!t || c.shape === t.shape || c.value === t.value) {
      out.push({ type: 'play', card: c })
    }
  }
  out.push({ type: 'draw' })
  return out
}

/* ----------------------------------------------------------
   Publicize (hide opponent cards)
---------------------------------------------------------- */

export function publicize(state: FullState): PublicState {
  const hands: PublicState['hands'] = {}
  for (const p of state.players) {
    const h = state.hands[p] || []
    hands[p] = h.length // server will personalize viewer’s own hand later
  }
  return {
    players: state.players.slice(),
    hands,
    deckCount: state.deck.length,
    top: state.top ? { ...state.top } : null,
    turn: state.turn,
    status: state.status,
    winner: state.winner ?? null,
    recycleCount: state.recycleCount,
    lastEvent: state.lastEvent ? { ...state.lastEvent } : undefined,
  }
}

/* ----------------------------------------------------------
   Helpers
---------------------------------------------------------- */

function otherOf(players: string[], wallet: string) {
  return players[0] === wallet ? players[1] : players[0]
}

function drawOne(state: FullState, who: string) {
  if (state.deck.length === 0) recycle(state)
  if (state.deck.length === 0) return // truly empty
  const c = state.deck.shift()!
  state.hands[who].push(c)
}

function recycle(state: FullState) {
  // move discard (except top) back to deck and shuffle deterministically on lastEvent hash
  const spill = state.discard.slice()
  if (spill.length === 0) return
  const seed = sha256Hex(JSON.stringify({ rc: state.recycleCount, top: state.top }))
  const mixed = shuffle(spill, seed)
  state.deck.push(...mixed)
  state.discard = [] // emptied
  state.recycleCount += 1
  state.lastEvent = { type: 'recycle', count: mixed.length }
}

/* ----------------------------------------------------------
   Action resolution + Skill hooks
---------------------------------------------------------- */

/**
 * Apply a move (draw|play). Enforces:
 * - Legality (shape or value match)
 * - Action effects: 2=>draw2, 5=>draw3, 1=>HOLD ON (extra turn), 8=>SUSPEND (skip), 14=>GENERAL MARKET
 * - Amplify: doubles action magnitudes (draws / skips / market)
 * - Shield: cancels incoming action effects (one use)
 *
 * NOTE: The server owns the *activation* of amplify/shield flags & charges.
 * Here we only *consume* them when a relevant card resolves.
 */
export function applyMove(s: FullState, wallet: string, move: Move): FullState {
  if (s.status !== 'ACTIVE') throw new Error('game complete')
  if (s.turn !== wallet) throw new Error('not your turn')

  // shallow clone containers we mutate (keep arrays by reference for perf)
  const next: FullState = s

  if (move.type === 'draw') {
    drawOne(next, wallet)
    next.lastEvent = { type: 'draw', by: wallet }
    // end turn to opponent
    next.turn = otherOf(next.players, wallet)
    return next
  }

  // play
  const my = next.hands[wallet] || []
  // find identical card (first match)
  const idx = my.findIndex(c => c.shape === move.card.shape && c.value === move.card.value)
  if (idx === -1) throw new Error('card not in hand')

  // check legal
  const t = next.top
  const legal = !t || move.card.shape === t.shape || move.card.value === t.value
  if (!legal) throw new Error('illegal play')

  // place old top to discard, set new top
  if (t) next.discard.push(t)
  const played = my.splice(idx, 1)[0]
  next.top = played

  // compute skill flags (may be undefined if skills disabled)
  const buffs = next.buffs?.[wallet]
  const oppBuffs = next.buffs?.[otherOf(next.players, wallet)]
  const amplify = !!buffs?.amplifyPrimed && ACTION_VALUES.has(played.value)
  let opponentShielded = false

  // resolve action effect
  let keepTurn = false
  if (ACTION_VALUES.has(played.value)) {
    // does opponent have shield?
    const opp = otherOf(next.players, wallet)
    if (oppBuffs?.shieldPrimed) {
      // consume shield and negate all incoming action effects
      oppBuffs.shieldPrimed = false
      opponentShielded = true
      // Amplify is still consumed if you primed it and played an action
      if (amplify) buffs!.amplifyPrimed = false
    } else {
      // normal action resolution (with Amplify multiplier)
      const mult = amplify ? 2 : 1
      const res = resolveAction(next, wallet, played, mult)
      keepTurn = res.keepTurn
      // consume amplify after resolving
      if (amplify) buffs!.amplifyPrimed = false
    }
  } else {
    // non-action: clear amplify if it was primed; no effect
    if (buffs?.amplifyPrimed) buffs.amplifyPrimed = false
  }

  next.lastEvent = { type: 'play', by: wallet, card: played, amplified: amplify || undefined, shielded: opponentShielded || undefined }

  // winner?
  if (my.length === 0) {
    next.status = 'COMPLETE'
    next.winner = wallet
    return next
  }

  // Turn handoff
  if (keepTurn) {
    // stay on same player
  } else {
    next.turn = otherOf(next.players, wallet)
  }

  return next
}

/**
 * Resolve action semantics. Return { keepTurn } telling whether the current player
 * plays again immediately.
 *
 * Mapping:
 *  - 2   => opponent draws 2 * mult
 *  - 5   => opponent draws 3 * mult
 *  - 1   => HOLD ON (you keep the turn; mult>1 still just keeps once here)
 *  - 8   => SUSPEND (skip opponent; you keep the turn; mult>1 treated the same)
 *  - 14  => GENERAL MARKET (opponent draws 1 * mult; you keep the turn)
 *
 * 9 and 7 are NORMAL cards (no side-effect).
 */
function resolveAction(state: FullState, actor: string, card: Card, mult: number): { keepTurn: boolean } {
  const opp = otherOf(state.players, actor)
  let keepTurn = false

  switch (card.value) {
    case 2: {
      const n = 2 * mult
      for (let i = 0; i < n; i++) drawOne(state, opp)
      break
    }
    case 5: {
      const n = 3 * mult
      for (let i = 0; i < n; i++) drawOne(state, opp)
      break
    }
    case 1: { // HOLD ON — actor plays again
      keepTurn = true
      break
    }
    case 8: { // SUSPEND — skip opponent; actor plays again
      keepTurn = true
      break
    }
    case 14: { // GENERAL MARKET — opponent draws (1 * mult); actor plays again
      const n = 1 * mult
      for (let i = 0; i < n; i++) drawOne(state, opp)
      keepTurn = true
      break
    }
    default:
      break
  }

  return { keepTurn }
}
