'use client'
import { motion } from 'framer-motion'
import Image from 'next/image'

/** Normalize various engine spellings/cases to our SVG filenames */
function normShape(s: string | undefined) {
  const x = String(s || '').toLowerCase()
  if (x === 'whot' || x === 'star' || x === '⭐' || x === '★') return 'star'
  if (x === 'circle' || x === 'c' || x === '●') return 'circle'
  if (x === 'triangle' || x === 't' || x === '▲') return 'triangle'
  if (x === 'square' || x === 's' || x === '■') return 'square'
  if (x === 'plus' || x === 'cross' || x === 'a' || x === '+' || x === '✚') return 'plus'
  return x
}

type Props = {
  shape: string;          // we’ll normalize internally
  value: number | string; // tolerate either
  disabled?: boolean;
  highlight?: boolean;
  onPlay?: () => void;
  className?: string;
};

export default function Card({ shape, value, disabled, highlight, onPlay, className }: Props) {
  const s = normShape(shape)
  return (
    <motion.button
      disabled={disabled}
      onClick={onPlay}
      whileHover={!disabled ? { y: -6 } : {}}
      whileTap={!disabled ? { scale: 0.98 } : {}}
      className={`relative select-none rounded-2xl overflow-hidden shadow-lg ring-1 ring-white/10 
        ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'} ${className ?? ''}`}
      style={{ width: 88, height: 124 }}
      aria-label={`${s} ${value}`}
      title={`${s} ${value}`}
    >
      <Image
        src={`/cards/${s}.svg`}
        alt={`${s} ${value}`}
        fill
        sizes="88px"
        priority={false}
        className="object-cover"
      />
      {/* value badge */}
      <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-black/60 text-white">
        {value}
      </div>
      {/* playable highlight */}
      {highlight && (
        <span className="absolute inset-0 ring-2 ring-emerald-400 rounded-2xl pointer-events-none" />
      )}
    </motion.button>
  )
}
