// apps/server/src/chain/onechain.ts
import crypto from 'crypto'

/**
 * ONE place to talk to OneChain.
 * - In dev: we use an in-memory mock token ledger so the app runs end-to-end.
 * - Later: swap to a real OneChain SDK implementation (keep the same interface).
 */

export type Address = string

export type EscrowRecord = {
  matchId: string
  token: string
  amount: bigint
  payerA: Address
  payerB: Address
  status: 'OPEN' | 'PAID_OUT' | 'REFUNDED'
  winner?: Address | null
}

export interface OneChainClient {
  getBalance(addr: Address, token: string): Promise<bigint>
  faucet(addr: Address, token: string, amount: bigint): Promise<void>

  // Stake into match escrow (both players deposit).
  escrowStake(matchId: string, token: string, payer: Address, amount: bigint): Promise<void>

  // Resolve the match: pay total pot (minus optional fee) to winner.
  payoutWinner(matchId: string, winner: Address, feeBps: number, feeSink?: Address): Promise<void>

  // Refund both players (if a match never starts, etc.)
  refundEscrow(matchId: string): Promise<void>

  // Simple token transfer (for shop purchases)
  transfer(from: Address, to: Address, token: string, amount: bigint): Promise<void>

  // Debug / read
  getEscrow(matchId: string): Promise<EscrowRecord | null>
}

/* ----------------------- DEV MOCK IMPLEMENTATION ----------------------- */

type Ledger = Map<string, bigint> // key = `${token}:${addr}` -> balance
const key = (token: string, addr: Address) => `${token}:${addr}`

export class MockOneChain implements OneChainClient {
  private ledger: Ledger = new Map()
  private escrows: Map<string, EscrowRecord> = new Map()

  constructor(
    private opts: {
      feeSink?: Address // where fees go in payoutWinner()
    } = {}
  ) {}

  async getBalance(addr: Address, token: string): Promise<bigint> {
    return this.ledger.get(key(token, addr)) ?? 0n
  }

  async faucet(addr: Address, token: string, amount: bigint): Promise<void> {
    const k = key(token, addr)
    const cur = this.ledger.get(k) ?? 0n
    this.ledger.set(k, cur + amount)
  }

  async transfer(from: Address, to: Address, token: string, amount: bigint): Promise<void> {
    if (amount <= 0n) return
    const kFrom = key(token, from)
    const kTo = key(token, to)
    const bal = this.ledger.get(kFrom) ?? 0n
    if (bal < amount) throw new Error('insufficient balance')
    this.ledger.set(kFrom, bal - amount)
    this.ledger.set(kTo, (this.ledger.get(kTo) ?? 0n) + amount)
  }

  async escrowStake(matchId: string, token: string, payer: Address, amount: bigint): Promise<void> {
    if (amount <= 0n) throw new Error('amount must be > 0')
    // Move funds from payer to escrow-holder (virtual)
    const k = key(token, payer)
    const bal = this.ledger.get(k) ?? 0n
    if (bal < amount) throw new Error('insufficient balance')

    this.ledger.set(k, bal - amount)

    const prev = this.escrows.get(matchId)
    if (!prev) {
      // create escrow with first payer
      const rec: EscrowRecord = {
        matchId,
        token,
        amount,
        payerA: payer,
        payerB: '' as Address,
        status: 'OPEN',
        winner: null,
      }
      this.escrows.set(matchId, rec)
    } else {
      if (prev.status !== 'OPEN') throw new Error('escrow not open')
      if (prev.token !== token) throw new Error('token mismatch')
      if (prev.payerA && prev.payerA !== payer && !prev.payerB) {
        // second payer
        prev.payerB = payer
        prev.amount += amount
      } else if (prev.payerA === payer && !prev.payerB) {
        // same payer trying to add more? allow (e.g., top-up) — not typical
        prev.amount += amount
      } else if (prev.payerB === payer) {
        prev.amount += amount
      } else {
        // someone else (3rd wallet) — block
        throw new Error('unexpected payer for this escrow')
      }
    }
  }

  async payoutWinner(matchId: string, winner: Address, feeBps: number, feeSink?: Address): Promise<void> {
    const rec = this.escrows.get(matchId)
    if (!rec || rec.status !== 'OPEN') throw new Error('escrow not open')
    rec.status = 'PAID_OUT'
    rec.winner = winner

    const total = rec.amount
    const fee = feeBps > 0 ? (total * BigInt(feeBps)) / 10000n : 0n
    const toWinner = total - fee

    // credit winner
    const kw = key(rec.token, winner)
    this.ledger.set(kw, (this.ledger.get(kw) ?? 0n) + toWinner)

    // fee to sink (optional)
    const sink = feeSink ?? this.opts.feeSink
    if (sink && fee > 0n) {
      const ks = key(rec.token, sink)
      this.ledger.set(ks, (this.ledger.get(ks) ?? 0n) + fee)
    }

    // zero out escrow amount (already moved logically)
    rec.amount = 0n
  }

  async refundEscrow(matchId: string): Promise<void> {
    const rec = this.escrows.get(matchId)
    if (!rec || rec.status !== 'OPEN') return
    // refund evenly based on who deposited (we only tracked total; for accuracy we could track A/B amounts)
    // For simplicity: if both payers present, split 50/50; if only one, refund all to A.
    const token = rec.token
    const amt = rec.amount
    let backA = amt
    let backB = 0n
    if (rec.payerA && rec.payerB) {
      backA = amt / 2n
      backB = amt - backA
    }
    if (rec.payerA) {
      const kA = key(token, rec.payerA)
      this.ledger.set(kA, (this.ledger.get(kA) ?? 0n) + backA)
    }
    if (rec.payerB) {
      const kB = key(token, rec.payerB)
      this.ledger.set(kB, (this.ledger.get(kB) ?? 0n) + backB)
    }
    rec.amount = 0n
    rec.status = 'REFUNDED'
  }

  async getEscrow(matchId: string): Promise<EscrowRecord | null> {
    return this.escrows.get(matchId) ?? null
  }
}

/* ----------------------- factory & singleton ----------------------- */

let singleton: OneChainClient | null = null

export function getOneChain(): OneChainClient {
  if (singleton) return singleton
  // Later, add: if (process.env.ONECHAIN_MODE==='sdk') return (singleton = new RealOneChainSDK(...))
  const feeSink = process.env.ONECHAIN_FEE_SINK ?? 'treasury'
  singleton = new MockOneChain({ feeSink })
  return singleton
}

/** Helpers */
export function parseUnits(amount: string | number, decimals = 18): bigint {
  const s = String(amount)
  if (!s.includes('.')) return BigInt(s) * 10n ** BigInt(decimals)
  const [i, f] = s.split('.')
  const frac = (f + '0'.repeat(decimals)).slice(0, decimals)
  return BigInt(i || '0') * 10n ** BigInt(decimals) + BigInt(frac || '0')
}
export function formatUnits(value: bigint, decimals = 18): string {
  const neg = value < 0n ? '-' : ''
  const v = value < 0n ? -value : value
  const i = v / 10n ** BigInt(decimals)
  const f = v % 10n ** BigInt(decimals)
  const fStr = f.toString().padStart(decimals, '0').replace(/0+$/, '')
  return neg + i.toString() + (fStr ? `.${fStr}` : '')
}
