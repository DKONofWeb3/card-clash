'use client';

import React from 'react';
import Card from './Card';
import type { PublicCard } from '@/lib/api';

type Props = {
  cards: PublicCard[];
  legal: (c: PublicCard) => boolean;
  canDraw: boolean;
  onPlay: (c: PublicCard) => void;
  onDraw: () => void;
  wallet?: string;
};

export default function Hand({
  cards,
  legal,
  canDraw,
  onPlay,
  onDraw,
  wallet,
}: Props) {
  return (
    <div className="w-full">
      {/* actions */}
      <div className="flex items-center justify-center gap-3 mb-2">
        <button
          onClick={onDraw}
          disabled={!canDraw}
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white disabled:opacity-40"
        >
          Draw
        </button>
      </div>

      {/* my hand */}
      <div className="flex gap-2 overflow-x-auto pb-2">
        {cards.map((c, idx) => {
          const playable = legal(c);
          return (
            <div
              key={(c.id ?? '') + idx}
              className="transition-all"
              title={String(c.value)}
            >
              <Card
                shape={String(c.shape)}
                value={c.value}
                onPlay={() => onPlay(c)}
                disabled={!playable}
                highlight={playable}
              />
            </div>
          );
        })}
      </div>

      {wallet && (
        <div className="mt-1 text-xs opacity-60 text-center">{wallet}</div>
      )}
    </div>
  );
}
