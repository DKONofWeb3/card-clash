// apps/web/src/lib/wagmi.ts
import { createConfig, http } from 'wagmi'
import { base } from 'viem/chains'
import { injected, walletConnect, coinbaseWallet } from '@wagmi/connectors'

// You can later add polygon, baseSepolia, etc.
export const CHAIN = base
export const TREASURY_ADDR = '0x0000000000000000000000000000000000000000'
export const USDC_ADDR = '0x0000000000000000000000000000000000000000'

// Define connectors using the new Wagmi v6 connector creators
export const wagmiConfig = createConfig({
  chains: [CHAIN],
  transports: {
    [CHAIN.id]: http(),
  },
  connectors: [
    injected(),
    walletConnect({
      projectId: process.env.WC_PROJECT_ID ?? 'example-project-id',
    }),
    coinbaseWallet({
      appName: 'Card Clash',
    }),
  ],
  ssr: true,
})
