'use client'
import { MouseEvent, useMemo } from 'react'
import { motion } from 'framer-motion'
import Image from 'next/image'

export type CardLike = { shape: 'circle'|'triangle'|'square'|'plus'|'star'; value: number }

export default function Hand({
  cards,
  legal,
  canDraw,
  onPlay,
  onDraw,
}: {
  cards: CardLike[]
  legal: CardLike[]
  canDraw: boolean
  onPlay: (card: CardLike, fromRect: DOMRect, isLast: boolean) => void
  onDraw: () => void
}) {
  const legalKey = useMemo(() => new Set(legal.map(c => `${c.shape}:${c.value}`)), [legal])

  const handlePlay = (e: MouseEvent<HTMLButtonElement>, c: CardLike) => {
    const btn = e.currentTarget
    const rect = btn.getBoundingClientRect()
    const isLast = cards.length === 1 // if you play this now, it’s your last card
    onPlay(c, rect, isLast)
  }

  return (
    <div className="flex items-center gap-3">
      <div className="flex gap-2 overflow-x-auto pb-2">
        {cards.map((c, idx) => {
          const k = `${c.shape}:${c.value}`
          const can = legalKey.has(k)
          return (
            <motion.button
              key={`${k}-${idx}`}
              onClick={(e) => handlePlay(e, c)}
              disabled={!can}
              whileHover={can ? { y: -6 } : {}}
              whileTap={can ? { scale: 0.98 } : {}}
              className={`relative select-none rounded-2xl overflow-hidden shadow ring-1 ring-white/10
                          min-w-[80px] min-h-[112px]
                          ${can ? 'cursor-pointer' : 'opacity-40 cursor-not-allowed'}`}
            >
              <Image
                src={`/cards/${c.shape}.svg`}
                alt={`${c.shape} ${c.value}`}
                fill
                sizes="80px"
                className="object-cover"
              />
              <div className="absolute top-1 left-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-black/60 text-white">
                {c.value}
              </div>
            </motion.button>
          )
        })}
      </div>
      <button
        onClick={onDraw}
        disabled={!canDraw}
        className="px-4 py-2 rounded-xl bg-indigo-600 text-white disabled:opacity-40 shrink-0"
      >
        Draw
      </button>
    </div>
  )
}
