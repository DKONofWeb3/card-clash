export type StakeMode = "SAFE" | "RISK";

export type Card = { suit: "C" | "S" | "T" | "A" | "W" | "STAR"; value: number; id: string };

export type Move =
  | { type: "play"; card: Card }
  | { type: "draw" }
  | { type: "declare"; word?: string }
  | { type: "pass" };

export interface MatchState {
  id: string;
  mode: StakeMode;
  stake: string; // nanoTONs as string
  funded: Record<string, boolean>;
  players: string[];
  turn: string;
  hands: Record<string, Card[]>;
  top: Card | null;
  pile: Card[];
  deckCount: number;
  winner?: string;
  log: Array<{ at: number; by: string; move: Move }>;
  commits: Record<string, string>;
  reveals: Record<string, { nonce: string; seed: string } | undefined>;
}

export interface ServerToClientEvents {
  "game:update": (state: MatchState) => void;
  "game:ended": (payload: { matchId: string; winner: string }) => void;
}

export interface ClientToServerEvents {
  "room:join": (matchId: string, wallet: string) => void;
}
