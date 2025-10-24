// apps/server/src/routes/onechain.ts
import { Router } from 'express'
import { getOneChain, parseUnits, formatUnits } from '../chain/onechain'
import { prisma } from '../prisma'

const router = Router()
const TOKEN = process.env.ONECHAIN_TOKEN_SYMBOL || 'TEST'
const DECIMALS = Number(process.env.ONECHAIN_TOKEN_DECIMALS || 18)
const DEFAULT_FAUCET = process.env.ONECHAIN_FAUCET_AMOUNT || '1000' // in whole tokens
const TREASURY = process.env.ONECHAIN_TREASURY || 'treasury'

/**
 * POST /api/onechain/faucet
 * { wallet: "alice", amount?: "250" }
 */
router.post('/faucet', async (req, res) => {
  try {
    const { wallet, amount } = req.body || {}
    if (!wallet) return res.status(400).json({ ok: false, error: 'wallet required' })
    const amt = parseUnits(amount ?? DEFAULT_FAUCET, DECIMALS)
    const oc = getOneChain()
    await oc.faucet(wallet, TOKEN, amt)
    const bal = await oc.getBalance(wallet, TOKEN)
    return res.json({ ok: true, token: TOKEN, balance: formatUnits(bal, DECIMALS) })
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: e?.message || 'faucet failed' })
  }
})

/**
 * GET /api/onechain/balance/:wallet
 */
router.get('/balance/:wallet', async (req, res) => {
  try {
    const wallet = String(req.params.wallet || '')
    if (!wallet) return res.status(400).json({ ok: false, error: 'wallet required' })
    const oc = getOneChain()
    const bal = await oc.getBalance(wallet, TOKEN)
    return res.json({ ok: true, token: TOKEN, balance: formatUnits(bal, DECIMALS) })
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: e?.message || 'balance failed' })
  }
})

/**
 * POST /api/onechain/escrow/stake
 * { matchId, wallet, stake: "1.00" }
 * - Moves stake from player wallet into match escrow (mocked for now).
 * - Both players must call this once; after both staked, game can start.
 */
router.post('/escrow/stake', async (req, res) => {
  try {
    const { matchId, wallet, stake } = req.body || {}
    if (!matchId || !wallet || !stake) {
      return res.status(400).json({ ok: false, error: 'matchId, wallet, stake required' })
    }
    const id = BigInt(matchId)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })

    const oc = getOneChain()
    const amt = parseUnits(stake, DECIMALS)
    await oc.escrowStake(String(matchId), TOKEN, wallet, amt)

    const esc = await oc.getEscrow(String(matchId))
    return res.json({ ok: true, escrow: esc })
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: e?.message || 'stake failed' })
  }
})

/**
 * POST /api/onechain/escrow/payout
 * { matchId, winnerWallet }
 * - Called by server when match ends (you can also wire it inside your existing completion path).
 */
router.post('/escrow/payout', async (req, res) => {
  try {
    const { matchId, winnerWallet } = req.body || {}
    if (!matchId || !winnerWallet) return res.status(400).json({ ok: false, error: 'matchId & winnerWallet required' })
    const id = BigInt(matchId)
    const m = await prisma.match.findUnique({ where: { id } })
    if (!m) return res.status(404).json({ ok: false, error: 'match not found' })

    const feeBps = m.feeBps ?? Number(process.env.SAFE_FEE_BPS || 500)
    const oc = getOneChain()
    await oc.payoutWinner(String(matchId), winnerWallet, feeBps, TREASURY)

    const esc = await oc.getEscrow(String(matchId))
    return res.json({ ok: true, escrow: esc })
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: e?.message || 'payout failed' })
  }
})

/**
 * POST /api/onechain/escrow/refund
 * { matchId }
 */
router.post('/escrow/refund', async (req, res) => {
  try {
    const { matchId } = req.body || {}
    if (!matchId) return res.status(400).json({ ok: false, error: 'matchId required' })
    const oc = getOneChain()
    await oc.refundEscrow(String(matchId))
    const esc = await oc.getEscrow(String(matchId))
    return res.json({ ok: true, escrow: esc })
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: e?.message || 'refund failed' })
  }
})

/**
 * POST /api/onechain/shop/buy-character
 * { wallet, characterId, price: "25" }
 * - Transfers tokens from player to TREASURY. Persist ownership in DB if you like.
 */
router.post('/shop/buy-character', async (req, res) => {
  try {
    const { wallet, characterId, price } = req.body || {}
    if (!wallet || !characterId || !price) {
      return res.status(400).json({ ok: false, error: 'wallet, characterId, price required' })
    }
    const oc = getOneChain()
    const amt = parseUnits(price, DECIMALS)
    await oc.transfer(wallet, TREASURY, TOKEN, amt)

    // OPTIONAL: persist ownership in your DB (userCharacters table if you add it)
    // await prisma.userCharacter.upsert({ ... })

    const bal = await oc.getBalance(wallet, TOKEN)
    return res.json({ ok: true, token: TOKEN, balance: formatUnits(bal, DECIMALS), purchased: { characterId, price } })
  } catch (e: any) {
    return res.status(500).json({ ok: false, error: e?.message || 'purchase failed' })
  }
})

export default router
