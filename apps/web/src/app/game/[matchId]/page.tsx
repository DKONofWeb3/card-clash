import GameBoard from '@/components/GameBoard';

export default function Page({ params, searchParams }: any) {
  const matchId = String(params.matchId);
  const wallet = String(searchParams?.wallet || 'local-dev-wallet');

  return (
    // Fullscreen layout – no scroll, fills viewport for GameBoard
    <div className="h-screen w-screen overflow-hidden bg-[#050b1a]">
      <GameBoard matchId={matchId} wallet={wallet} />
    </div>
  );
}
