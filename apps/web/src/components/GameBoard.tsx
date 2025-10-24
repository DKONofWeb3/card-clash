'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import io, { Socket } from 'socket.io-client';
import Card from './Card'; // adjust path if Card.tsx lives elsewhere

type AnyCard = Record<string, any>;

type PublicState = {
  players: string[];
  hands: Record<string, AnyCard[]>;
  top: AnyCard | null;
  deckCount?: number;
  turn: string;
  status: 'ACTIVE' | 'COMPLETE' | string;
};

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || '';

/* ---------- card helpers (tolerant to engine key names) ---------- */
function getValue(card: AnyCard): number | string {
  return card?.value ?? card?.number ?? card?.rank ?? '';
}

function normShape(shape: string | undefined): string {
  const s = String(shape || '').toLowerCase();
  // normalize aliases (keep your originals + plus/cross alias)
  if (s === 'whot' || s === 'star' || s === '★' || s === '⭐') return 'star';
  if (s === 'c' || s === 'circle' || s === '●') return 'circle';
  if (s === 's' || s === 'square' || s === '■') return 'square';
  if (s === 't' || s === 'triangle' || s === '▲') return 'triangle';
  if (s === 'a' || s === 'cross' || s === '+' || s === 'plus' || s === '✚') return 'plus';
  if (s === 'w') return 'star';
  return s;
}

function shapeSymbol(shape: string | undefined): string {
  switch (normShape(shape)) {
    case 'star': return '★';
    case 'circle': return '●';
    case 'square': return '■';
    case 'triangle': return '▲';
    case 'plus': return '✚';
    default: return String(shape || '?');
  }
}

function labelOf(card: AnyCard): string {
  const shape = normShape(card?.shape);
  if (shape === 'star') return 'WHOT';
  const v = getValue(card);
  if (v === '' || v === undefined || v === null) return shapeSymbol(shape);
  return `${v}${shapeSymbol(shape)}`;
}

export default function GameBoard({
  matchId,
  wallet,
}: {
  matchId: string;
  wallet: string;
}) {
  const [state, setState] = useState<PublicState | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootNeeded, setBootNeeded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dealing, setDealing] = useState(false);
  const sock = useRef<Socket | null>(null);

  const me = wallet;
  const opp = useMemo(
    () => (state ? state.players.find((p) => p !== me) || '' : ''),
    [state, me]
  );
  const myTurn = state?.turn === me;

  const fetchState = useCallback(async () => {
    setError(null);
    try {
      // PERSONALIZED fetch so your hand is face-up
      const r = await fetch(`${API_BASE}/api/game/state/${matchId}?wallet=${encodeURIComponent(wallet)}`)
      if (r.status === 404) {
        setBootNeeded(true);
        setLoading(false);
        return;
      }
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'failed');
      setState(j.state);
    } catch (e: any) {
      setError(e?.message || 'Failed to load state');
    } finally {
      setLoading(false);
    }
  }, [matchId, wallet]);

  // initial load
  useEffect(() => { fetchState(); }, [fetchState]);

  // sockets: always refetch to get personalized view
  useEffect(() => {
    const s = io(API_BASE, { transports: ['websocket'] });
    sock.current = s;
    s.emit('match:join', { matchId, wallet: me });
    const onUpdate = () => fetchState();
    s.on('game:update', onUpdate);
    return () => {
      s.emit('match:leave', { matchId, wallet: me });
      s.off('game:update', onUpdate);
      s.disconnect();
    };
  }, [matchId, me, fetchState]);

  // dealing animation when we first get an ACTIVE state
  useEffect(() => {
    if (state && state.status !== 'COMPLETE') {
      setDealing(true);
      const t = setTimeout(() => setDealing(false), 900);
      return () => clearTimeout(t);
    }
  }, [state?.status]);

  async function autostart() {
    setError(null);
    try {
      const r = await fetch(`${API_BASE}/api/dev/autostart`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId })
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'autostart failed');
      setBootNeeded(false);
      // refetch personalized view (so your hand is face-up)
      fetchState();
    } catch (e: any) {
      setError(e?.message || 'Autostart failed');
    }
  }

  async function sendMove(move: { type: 'draw' } | { type: 'play'; card: AnyCard }) {
    try {
      const r = await fetch(`${API_BASE}/api/game/move`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId, wallet: me, move }),
      });
      const j = await r.json();
      if (!j.ok) throw new Error(j.error || 'move failed');
      // response might be generic from server; fetch personalized just in case
      fetchState();
    } catch (e: any) {
      setError(e?.message || 'Move failed');
    }
  }

 function canPlay(card: AnyCard) {
  if (!state?.top) return true; // if no card yet, any card can start
  const sTop = normShape(state.top.shape);
  const sCard = normShape(card.shape);
  const vTop = getValue(state.top);
  const vCard = getValue(card);
  return sCard === sTop || String(vCard) === String(vTop);
}


  const winner =
    state?.status === 'COMPLETE'
      ? state.players.find((p) => (state.hands[p]?.length ?? 0) === 0) || null
      : null;

  if (loading) return <div className="p-6">Loading match…</div>;

  if (bootNeeded) {
    return (
      <div className="p-6 space-y-4">
        <div className="text-lg font-semibold">Game not started yet</div>
        <div className="text-sm opacity-70">For dev, click Autostart to generate commits/reveals and start the engine.</div>
        <button onClick={autostart} className="rounded-xl px-4 py-2 bg-indigo-600 text-white">
          Autostart (dev)
        </button>
        {error && <div className="text-red-600 text-sm">{error}</div>}
      </div>
    );
  }

  if (!state) return <div className="p-6 text-red-600">Failed to load state. {error ?? ''}</div>;

  return (
    <div className="min-h-[100dvh] flex flex-col">
      {/* HUD */}
      <div className="w-full flex items-center justify-between p-3 border-b bg-white/70 backdrop-blur">
        <div className="font-medium">Turn: <span className="font-bold">{myTurn ? 'You' : 'Opponent'}</span></div>
        <div className="opacity-70">Top: {state.top ? labelOf(state.top) : '—'}</div>
        <div className="opacity-70">Deck: {state.deckCount ?? '—'}</div>
      </div>

      {/* Opponent */}
      <div className="py-4">
        <div className="flex gap-2 justify-center">
          {Array.from({ length: state.hands[opp]?.length ?? 0 }).map((_, i) => (
            <div
              key={i}
              className={`w-[88px] h-[124px] rounded-2xl shadow ring-1 ring-white/10 
                          bg-gradient-to-br from-teal-500 to-emerald-600
                          ${dealing ? 'opacity-0 translate-y-3' : 'opacity-100 translate-y-0'}`}
              style={{
                transition: 'opacity 300ms ease, transform 300ms ease',
                transitionDelay: dealing ? `${i * 70}ms` : '0ms',
              }}
              aria-label="Opponent card (hidden)"
              title="Opponent card"
            />
          ))}
        </div>
        <div className="mt-2 text-center text-xs opacity-60">{opp || 'Opponent'}</div>
      </div>

      {/* Center pile */}
      <div className="flex-1 grid place-items-center">
        <div className="flex items-center gap-6">
          {/* deck back */}
          <div className="rounded-2xl w-[64px] h-[96px] grid place-items-center shadow ring-1 ring-white/10
                          bg-gradient-to-br from-slate-500 to-slate-700 text-white/90">
            {state.deckCount ?? '—'}
          </div>
          <div className="text-sm opacity-70">Deck</div>
          {/* top card face */}
          <div className="relative">
            {state.top ? (
              <Card shape={state.top.shape} value={getValue(state.top)} disabled />
            ) : (
              <div className="rounded-2xl border w-[88px] h-[124px] grid place-items-center bg-white shadow text-xs opacity-60">
                —
              </div>
            )}
            <div className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] uppercase opacity-60 text-white">
              Top
            </div>
          </div>
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-center gap-3 pb-3">
        <button
          onClick={() => sendMove({ type: 'draw' })}
          disabled={!myTurn || state.status === 'COMPLETE'}
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white disabled:opacity-40"
        >
          Draw
        </button>
      </div>

      {/* My hand */}
      <div className="p-3 border-t bg-slate-50">
        <div className="flex gap-2 overflow-x-auto pb-2">
          {(state.hands[me] ?? []).map((c, idx) => {
            const playable = canPlay(c)
            return (
              <div
                key={(c.id ?? '') + idx}
                className={`${dealing ? 'opacity-0 translate-y-3' : 'opacity-100 translate-y-0'}`}
                style={{
                  transition: 'opacity 300ms ease, transform 300ms ease',
                  transitionDelay: dealing ? `${idx * 80}ms` : '0ms',
                }}
                title={labelOf(c)}
              >
                <Card
                  shape={c.shape}
                  value={getValue(c)}
                  onPlay={() => sendMove({ type: 'play', card: c })}
                  disabled={!myTurn || state.status === 'COMPLETE' || !playable}
                  highlight={myTurn && playable}
                />
              </div>
            )
          })}
        </div>
        <div className="mt-1 text-xs opacity-60">{me}</div>
      </div>

      {/* Winner modal */}
      {state.status === 'COMPLETE' && (
        <div className="fixed inset-0 bg-black/60 grid place-items-center">
          <div className="bg-white rounded-2xl p-6 w-80 text-center">
            <div className="text-2xl font-bold mb-2">
              {winner ? (winner === me ? 'You Win!' : 'You Lost') : 'Match Complete'}
            </div>
            <button onClick={fetchState} className="mt-2 inline-block px-4 py-2 rounded-xl bg-slate-900 text-white">
              Close
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="fixed bottom-3 right-3 rounded-lg bg-red-600 text-white px-3 py-2 text-sm shadow">
          {error}
        </div>
      )}
    </div>
  );
}
