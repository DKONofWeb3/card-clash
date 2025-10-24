// apps/web/src/lib/wagmi.ts
'use client'

import { createConfig, http } from 'wagmi'
import { base } from 'wagmi/chains'
import { coinbaseWallet, injected } from 'wagmi/connectors'

// Pull from env so you can swap later if needed
export const TREASURY_ADDR = process.env.NEXT_PUBLIC_TREASURY_ADDR as `0x${string}`
export const USDC_ADDR = (process.env.NEXT_PUBLIC_USDC_ADDR ||
  '0x833589fCD6EdB6E08f4c7C32D4f71B54bDa02913') as `0x${string}` // USDC (native) on Base mainnet
export const CHAIN = base

export const wagmiConfig = createConfig({
  chains: [CHAIN],
  transports: {
    [CHAIN.id]: http(process.env.NEXT_PUBLIC_BASE_RPC_URL || 'https://mainnet.base.org'),
  },
  connectors: [
    coinbaseWallet({
      appName: 'WHOT',
      preference: 'all',
      version: '4',
    }),
    injected({ shimDisconnect: true }),
  ],
})
