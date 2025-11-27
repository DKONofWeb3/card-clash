import GameBoard from '@/components/GameBoard';

type Params = { id: string };
type Search = Record<string, string | string[] | undefined>;

export default async function MatchPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<Search>;
}) {
  const { id } = await params;
  const _search = await searchParams;

  // Render your previous content here (unchanged),
  // just use `id` as you did before.
  return (
    <main className="min-h-[100dvh] text-white">
      <div className="mx-auto max-w-3xl p-6">
        <h1 className="text-2xl font-bold tracking-wide">Match</h1>
        <p className="mt-2 opacity-80">Match ID: {id}</p>
      </div>
    </main>
  );
}
