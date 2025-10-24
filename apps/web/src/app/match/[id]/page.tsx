import Board from '@/components/Board'

// This is a Server Component page (Next 13+)
export default function MatchPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: Record<string, string | string[] | undefined>
}) {
  const id = String(params.id)
  const wallet =
    typeof searchParams?.wallet === 'string'
      ? searchParams.wallet
      : typeof searchParams?.w === 'string'
      ? searchParams.w
      : '' // fallback to empty string (Board handles it)

  return <Board matchId={id} wallet={wallet} />
}
