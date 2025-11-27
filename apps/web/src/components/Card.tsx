'use client';

import React from 'react';

type Props = {
  shape: string;
  value: string | number;
  disabled?: boolean;
  highlight?: boolean;
  onPlay?: () => void;
};

function normShape(s: string) {
  const x = String(s || '').toLowerCase();
  if (['whot','star','★','⭐','w'].includes(x)) return 'star';
  if (['c','circle','●'].includes(x)) return 'circle';
  if (['s','square','■'].includes(x)) return 'square';
  if (['t','triangle','▲'].includes(x)) return 'triangle';
  if (['a','cross','+','plus','✚'].includes(x)) return 'plus';
  return x;
}

function symbol(shape: string) {
  switch (normShape(shape)) {
    case 'star': return '★';
    case 'circle': return '●';
    case 'square': return '■';
    case 'triangle': return '▲';
    case 'plus': return '✚';
    default: return '?';
  }
}

const SHAPE_THEME: Record<string, { from: string; to: string; ring: string }> = {
  star:     { from: 'from-amber-400',  to: 'to-orange-600',  ring: 'ring-amber-300'  },
  circle:   { from: 'from-cyan-400',   to: 'to-sky-600',     ring: 'ring-cyan-300'   },
  square:   { from: 'from-emerald-400',to: 'to-teal-700',    ring: 'ring-emerald-300'},
  triangle: { from: 'from-violet-400', to: 'to-indigo-700',  ring: 'ring-violet-300' },
  plus:     { from: 'from-rose-400',   to: 'to-pink-700',    ring: 'ring-rose-300'   },
};

export default function Card({ shape, value, disabled, highlight, onPlay }: Props) {
  const sh = normShape(shape);
  const theme = SHAPE_THEME[sh] ?? { from: 'from-slate-500', to: 'to-slate-800', ring: 'ring-slate-300' };

  return (
    <button
      type="button"
      onClick={onPlay}
      disabled={disabled}
      className={[
        'relative w-[88px] h-[124px] rounded-2xl shadow ring-1',
        theme.ring,
        'bg-gradient-to-br', theme.from, theme.to,
        'text-white select-none',
        'transition-transform duration-150',
        highlight ? 'outline outline-2 outline-yellow-300/70' : '',
        disabled ? 'opacity-60 cursor-not-allowed' : 'hover:-translate-y-0.5 active:translate-y-0'
      ].join(' ')}
      aria-label={`${value} ${sh}`}
      title={`${value} ${sh}`}
    >
      {/* value top-left */}
      <div className="absolute top-2 left-2 text-sm font-semibold drop-shadow">
        {String(value)}
      </div>

      {/* shape symbol center */}
      <div className="w-full h-full grid place-items-center text-3xl opacity-90">
        {symbol(sh)}
      </div>

      {/* value bottom-right */}
      <div className="absolute bottom-2 right-2 text-sm font-semibold opacity-90 drop-shadow">
        {String(value)}
      </div>
    </button>
  );
}
