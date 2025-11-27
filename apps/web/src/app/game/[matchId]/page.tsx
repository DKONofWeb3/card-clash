// apps/web/src/app/game/[matchId]/page.tsx
import GameBoard from '@/components/GameBoard'

function getGuestId() {
  if (typeof window === 'undefined')
    return `guest-${Math.random().toString(36).slice(2, 8)}`
  const k = 'cc_guest_id'
  let v = localStorage.getItem(k)
  if (!v) {
    v = `guest-${Math.random().toString(36).slice(2, 8)}`
    localStorage.setItem(k, v)
  }
  return v
}

export default function Page({ params, searchParams }: any) {
  const matchId = String(params?.matchId ?? '')
  const fromQs =
    typeof searchParams?.wallet === 'string' ? searchParams.wallet : undefined
  const wallet = fromQs || getGuestId()

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#050b1a]">
      <GameBoard matchId={matchId} wallet={wallet} />
    </div>
  )
}
