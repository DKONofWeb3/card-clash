/* --------- Types --------- */
export type Shape = 'CIRCLE' | 'CROSS' | 'TRIANGLE' | 'SQUARE' | 'STAR' | 'WHOT';
export type Card = { shape: Shape; value: number }; // value 1..14 for shapes, WHOT has value=20
export type PublicState = {
  top: Card;
  needShape?: Exclude<Shape, 'WHOT'>;
  turn: string;                    // wallet who should play
  handSizes: Record<string, number>;
  deckCount: number;
  status: 'ACTIVE' | 'REVEAL' | 'COMPLETE';
};
export type FullState = PublicState & {
  hands: Record<string, Card[]>;   // server-side only
  discard: Card[];
};

export type Move =
  | { type: 'play'; card: Card; wishShape?: Exclude<Shape, 'WHOT'> } // WHOT must include wishShape
  | { type: 'draw' };

export type RulesConfig = {
  players: string[];     // wallets in turn order [p1, p2]
  handSize: number;      // 5 default
};

/* --------- Deterministic RNG from seed --------- */
function xorshift32(seedHex: string) {
  // Turn hex seed into 32-bit state
  let s = 0;
  for (let i = 0; i < seedHex.length; i++) {
    s = (s ^ seedHex.charCodeAt(i)) >>> 0;
    // scramble a bit
    s = (s + ((s << 10) >>> 0)) >>> 0;
  }
  if (s === 0) s = 0x9e3779b9; // non-zero
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17; s >>>= 0;
    s ^= s << 5;  s >>>= 0;
    return s / 0x1_0000_0000; // 0..1
  };
}

/* --------- Deck build & shuffle --------- */
export function buildDeck(): Card[] {
  const shapes: Exclude<Shape, 'WHOT'>[] = ['CIRCLE','CROSS','TRIANGLE','SQUARE','STAR'];
  const deck: Card[] = [];
  // MVP composition (simple & balanced):
  // Numbers 1..14 for each shape (70 cards) + 5 WHOT wilds (value=20) = 75 cards
  for (const sh of shapes) for (let v=1; v<=14; v++) deck.push({ shape: sh, value: v });
  for (let i=0;i<5;i++) deck.push({ shape: 'WHOT', value: 20 });
  return deck;
}

function shuffle<T>(arr: T[], rnd: () => number) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* --------- Init game --------- */
export function initGame(seedHex: string, cfg: RulesConfig): FullState {
  const rnd = xorshift32(seedHex);
  const deck = shuffle(buildDeck(), rnd);

  const hands: Record<string, Card[]> = {};
  for (const p of cfg.players) hands[p] = [];
  // deal round-robin
  for (let r=0; r<cfg.handSize; r++) for (const p of cfg.players) hands[p].push(deck.shift()!);

  // turn up first non-WHOT card as top; if WHOT appears, push back and take next
  let top = deck.shift()!;
  if (top.shape === 'WHOT') {
    deck.push(top);
    top = deck.shift()!;
  }

  const state: FullState = {
    top,
    turn: cfg.players[0],
    handSizes: Object.fromEntries(cfg.players.map(p => [p, hands[p].length])),
    deckCount: deck.length,
    discard: [],
    hands,
    status: 'ACTIVE'
  };

  // stash remaining deck in discard? no—keep implicit: we mutate arrays on applyMove
  (state as any)._deck = deck; // private
  return state;
}

/* --------- Move legality --------- */
export function canPlay(card: Card, state: FullState): boolean {
  if (state.needShape && card.shape !== state.needShape && card.shape !== 'WHOT') return false;
  if (card.shape === 'WHOT') return true;
  return card.shape === state.top.shape || card.value === state.top.value;
}

export function legalMoves(state: FullState, player: string): Move[] {
  if (player !== state.turn) return [];
  const hand = state.hands[player];
  const plays = hand.filter(c => canPlay(c, state)).map(c => ({ type: 'play', card: c } as Move));
  // If a WHOT is playable, player must specify wishShape; client UI will attach it, server verifies
  if (plays.length === 0) plays.push({ type: 'draw' });
  return plays;
}

/* --------- Apply move --------- */
export function applyMove(state: FullState, player: string, move: Move): FullState {
  if (player !== state.turn) throw new Error('not your turn');
  const deck: Card[] = (state as any)._deck;

  if (move.type === 'draw') {
    if (deck.length === 0) throw new Error('deck empty');
    const c = deck.shift()!;
    state.hands[player].push(c);
    state.handSizes[player]++;
    // turn passes
    state.turn = other(player, state);
    state.deckCount = deck.length;
    return state;
  }

  const hand = state.hands[player];
  // find card instance
  const i = hand.findIndex(c => c.shape === move.card.shape && c.value === move.card.value);
  if (i < 0) throw new Error('card not in hand');

  // legality
  const testCard = hand[i];
  const tmp: FullState = { ...state, hands: { ...state.hands } };
  if (!canPlay(testCard, state)) throw new Error('illegal card');

  // play it
  hand.splice(i, 1);
  state.handSizes[player]--;
  state.discard.push(state.top);
  state.top = testCard;
  // clear needShape unless a new WHOT is played with wish
  state.needShape = undefined;

  // WHOT handling (wild must declare a shape)
  if (testCard.shape === 'WHOT') {
    if (!move.wishShape) throw new Error('wishShape required for WHOT');
    state.needShape = move.wishShape;
  }

  // win?
  if (state.handSizes[player] === 0) {
    state.status = 'COMPLETE';
    return state;
  }

  // next turn
  state.turn = other(player, state);
  state.deckCount = deck.length;
  return state;
}

function other(player: string, s: FullState) {
  const ps = Object.keys(s.hands);
  return ps[0] === player ? ps[1] : ps[0];
}

/* --------- Strip private fields for clients --------- */
export function publicize(state: FullState): PublicState {
  const { top, needShape, turn, handSizes, status } = state;
  const deck: Card[] = (state as any)._deck;
  return { top, needShape, turn, handSizes, status, deckCount: deck.length };
}
