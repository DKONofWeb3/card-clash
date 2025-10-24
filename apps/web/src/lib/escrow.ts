import { createPublicClient, createWalletClient, custom, http } from 'viem'
import { base } from 'viem/chains'
import PotEscrowAbi from '@/abi/PotEscrow.json' // export ABI from your build
export const ESCROW_ADDR = process.env.NEXT_PUBLIC_ESCROW_ADDR as `0x${string}`

export const pub = createPublicClient({ chain: base, transport: http(process.env.NEXT_PUBLIC_BASE_RPC) })

export const getWalletClient = async () => {
  if (!window.ethereum) throw new Error('No wallet')
  return createWalletClient({ chain: base, transport: custom(window.ethereum) })
}

export const escrowAbi = PotEscrowAbi as const
