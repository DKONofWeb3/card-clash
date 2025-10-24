// apps/web/src/components/ConnectAndStake.tsx
'use client'

import { useEffect, useState } from 'react'
import {
  useAccount,
  useBalance,
  useConnect,
  useDisconnect,
  useSwitchChain,
  useChains,
} from 'wagmi'
import { CHAIN, TREASURY_ADDR, USDC_ADDR } from '@/lib/wagmi'
import { base } from 'wagmi/chains'
import {
  createWalletClient,
  custom,
  erc20Abi,
  parseEther,
} from 'viem'
import { post } from '@/lib/api'

type TokenKind = 'USDC' | 'ETH'

export default function ConnectAndStake({
  defaultAmount = '1.00',
  onStaked,
  mode = 'SAFE',
}: {
  defaultAmount?: string
  onStaked?: (args: { txHash: `0x${string}`; token: TokenKind; amount: string }) => void
  mode?: 'SAFE' | 'RISK'
}) {
  const { connectors, connect, isPending: connecting } = useConnect()
  const { disconnect } = useDisconnect()
  const { address, isConnected, chainId } = useAccount()
  const { switchChain, isPending: switching } = useSwitchChain()
  const { chains } = useChains()

  const [token, setToken] = useState<TokenKind>('USDC')
  const [amount, setAmount] = useState(defaultAmount)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  const needSwitch = isConnected && chainId !== base.id
  const { data: ethBal } = useBalance({
    address,
    chainId: base.id,
    query: { enabled: !!address },
  })

  useEffect(() => {
    if (msg) {
      const t = setTimeout(() => setMsg(''), 4000)
      return () => clearTimeout(t)
    }
  }, [msg])

  async function ensureBase() {
    if (!needSwitch) return
    switchChain({ chainId: base.id })
  }

  async function stakeNow() {
    if (!isConnected || !address) return
    if (!amount || Number(amount) <= 0) {
      setMsg('Enter a valid amount')
      return
    }
    if (needSwitch) {
      await ensureBase()
      return
    }

    setBusy(true)
    try {
      // prefer active connector’s provider
      const active = connectors.find((c) => c.id === 'coinbaseWallet') || connectors[0]
      // @ts-ignore
      const provider = await active?.getProvider?.()
      const client = createWalletClient({
        account: address as `0x${string}`,
        chain: base,
        transport: custom(provider),
      })

      let txHash: `0x${string}`

      if (token === 'ETH') {
        const value = parseEther(amount)
        txHash = await client.sendTransaction({ to: TREASURY_ADDR, value })
      } else {
        // USDC (6 decimals)
        const scale = 10n ** 6n
        const [a, b = ''] = amount.split('.')
        const raw =
          BigInt(a || '0') * scale +
          BigInt(b.padEnd(6, '0').slice(0, 6) || '0')
        txHash = await client.writeContract({
          abi: erc20Abi,
          address: USDC_ADDR,
          functionName: 'transfer',
          args: [TREASURY_ADDR, raw],
        })
      }

      setMsg('Stake sent. Notifying server…')
      await post('/api/escrow/stake', {
        wallet: address,
        amount,
        mode,
        token,
        txHash,
        to: token === 'ETH' ? TREASURY_ADDR : USDC_ADDR,
      })

      setMsg('Staked ✅')
      onStaked?.({ txHash, token, amount })
    } catch (e: any) {
      setMsg(e?.shortMessage || e?.message || 'Stake failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
      {!isConnected ? (
        <div className="grid gap-2">
          {connectors.map((c) => (
            <button
              key={c.id}
              onClick={() => connect({ connector: c, chainId: base.id })}
              disabled={connecting}
              className="px-4 py-2 rounded-xl bg-emerald-500/20 ring-1 ring-emerald-400/40"
            >
              Connect with {c.name}
            </button>
          ))}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-3">
            <div className="text-sm opacity-80">
              Connected:{' '}
              <span className="font-semibold">
                {address!.slice(0, 6)}…{address!.slice(-4)}
              </span>
              {ethBal && (
                <span className="ml-2 opacity-70">
                  • {Number(ethBal.formatted).toFixed(4)} ETH
                </span>
              )}
            </div>
            <button
              onClick={() => disconnect()}
              className="text-xs px-3 py-1.5 rounded-xl bg-white/10"
            >
              Disconnect
            </button>
          </div>

          {needSwitch && (
            <div className="mb-3 p-2 text-xs rounded-lg bg-amber-500/20 border border-amber-500/40">
              You’re on the wrong network.{' '}
              <button
                className="underline"
                onClick={ensureBase}
                disabled={switching}
              >
                Switch to Base
              </button>
            </div>
          )}

          <div className="grid gap-3">
            <label className="text-sm opacity-80">Stake token</label>
            <div className="flex gap-2">
              {(['USDC', 'ETH'] as TokenKind[]).map((k) => (
                <button
                  key={k}
                  onClick={() => setToken(k)}
                  className={`px-3 py-1.5 rounded-xl border ${
                    token === k
                      ? 'bg-emerald-500/20 border-emerald-400/40'
                      : 'bg-white/5 border-white/10'
                  }`}
                >
                  {k}
                </button>
              ))}
            </div>

            <label className="text-sm opacity-80">Amount</label>
            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              inputMode="decimal"
              className="bg-white/5 rounded-xl px-3 py-2 border border-white/10"
              placeholder={token === 'USDC' ? 'e.g. 5.00' : 'e.g. 0.01'}
            />

            <button
              onClick={stakeNow}
              disabled={busy || needSwitch}
              className="mt-2 px-4 py-2 rounded-xl bg-emerald-500/20 ring-1 ring-emerald-400/40 disabled:opacity-50"
            >
              {busy ? 'Processing…' : `Stake ${amount} ${token}`}
            </button>

            {msg && <div className="text-xs opacity-80 mt-1">{msg}</div>}
          </div>
        </>
      )}
    </div>
  )
}
