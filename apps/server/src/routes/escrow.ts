import { Router } from 'express'

const router = Router()

// sanity check endpoint at GET /api/escrow/health
router.get('/health', (_req, res) => {
  res.json({ ok: true, escrow: 'router-alive' })
})

export default router
