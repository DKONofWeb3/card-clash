'use client'

import * as React from 'react'
import type { PropsWithChildren } from 'react'

/** tiny helper so we don't need clsx */
function cn(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

/**
 * NeonArena
 * - Fullscreen neon “arena” board made with layered gradients only.
 * - No dependencies (no clsx, no external assets).
 * - Pass your board UI as children.
 */
export default function NeonArena({
  children,
  className,
}: PropsWithChildren<{ className?: string }>) {
  return (
    <div
      className={cn(
        // base canvas
        'relative min-h-[100dvh] w-full overflow-hidden bg-[#050b1a] text-white',
        className
      )}
    >
      {/* deep space gradient */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(90%_75%_at_50%_40%,#0a1c46_0%,#060e22_55%,#050b1a_100%)]" />

      {/* drifting specks */}
      <BackdropParticles />

      {/* outer neon rim */}
      <div className="pointer-events-none absolute inset-0">
        {/* faint corner glows */}
        <div className="absolute -left-40 -top-40 h-80 w-80 rounded-full bg-cyan-500/10 blur-3xl" />
        <div className="absolute -right-40 -top-40 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="absolute -left-40 -bottom-40 h-80 w-80 rounded-full bg-sky-500/10 blur-3xl" />
        <div className="absolute -right-40 -bottom-40 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl" />

        {/* rectangular rim glow */}
        <div className="absolute inset-10 rounded-[36px] ring-1 ring-cyan-300/20" />
        <div className="absolute inset-[42px] rounded-[28px] ring-1 ring-cyan-200/10" />
        <div className="absolute inset-[42px] rounded-[28px] shadow-[0_0_120px_20px_rgba(0,200,255,0.10)_inset]"></div>
      </div>

      {/* center “platform” & concentric rings */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[12%] h-[36vh]">
        <div className="absolute left-1/2 top-1/2 h-[42vh] w-[42vh] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(0,220,255,0.22),rgba(0,220,255,0.12)_35%,rgba(0,0,0,0)_65%)] blur-sm" />
        <Ring yOffset={-8} size="44vh" opacity={0.25} />
        <Ring yOffset={-2} size="50vh" opacity={0.18} />
        <Ring yOffset={4} size="56vh" opacity={0.12} />
      </div>

      {/* faint scanline sweep */}
      <div className="pointer-events-none absolute inset-x-10 top-24 h-24 animate-[sweep_5s_ease-in-out_infinite] rounded-2xl bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0))] [mask-image:linear-gradient(90deg,transparent,black,transparent)]" />

      {/* content area */}
      <div className="relative z-10 mx-auto w-full max-w-6xl px-4 py-6">
        {children}
      </div>

      {/* keyframes (scoped) */}
      <style jsx>{`
        @keyframes sweep {
          0% {
            transform: translateY(-120%);
            opacity: 0.0;
          }
          30% {
            opacity: 0.6;
          }
          60% {
            opacity: 0.6;
          }
          100% {
            transform: translateY(600%);
            opacity: 0.0;
          }
        }
      `}</style>
    </div>
  )
}

/* -------- helpers -------- */

function Ring({
  size,
  opacity = 0.2,
  yOffset = 0,
}: {
  size: string
  opacity?: number
  yOffset?: number
}) {
  return (
    <div
      className="absolute left-1/2 top-1/2 rounded-full ring-1 ring-cyan-300/30"
      style={{
        width: size,
        height: size,
        transform: `translate(-50%, calc(-50% + ${yOffset}px))`,
        boxShadow:
          '0 0 32px 2px rgba(0,200,255,0.10), inset 0 0 60px rgba(0,200,255,0.08)',
        opacity,
      }}
    />
  )
}

function BackdropParticles() {
  const dots = Array.from({ length: 28 })
  return (
    <div className="pointer-events-none absolute inset-0">
      {dots.map((_, i) => {
        const left = (i * 37) % 100
        const top = (i * 19) % 100
        const s = 2 + ((i * 7) % 5)
        const o = 0.15 + ((i % 5) * 0.03)
        const r = ((i * 47) % 360) - 180
        const d = 6 + (i % 6)
        return (
          <div
            key={i}
            className="absolute rounded-[2px]"
            style={{
              left: `${left}%`,
              top: `${top}%`,
              width: s * 2,
              height: s * 3,
              opacity: o,
              transform: `rotate(${r}deg)`,
              background:
                'linear-gradient(180deg, rgba(120,200,255,0.7), rgba(120,200,255,0.25))',
              filter: 'drop-shadow(0 0 8px rgba(90,180,255,0.35))',
              animation: `float${i} ${d}s ease-in-out infinite`,
            }}
          />
        )
      })}
      <style jsx>{`
        ${Array.from({ length: 28 })
          .map((_, i) => {
            const dy = 12 + (i % 8)
            return `
            @keyframes float${i} {
              0%   { transform: translateY(-${dy}px) rotate(${((i * 47) % 360) - 180}deg); }
              50%  { transform: translateY(${dy}px) rotate(${((i * 47) % 360) - 160}deg); }
              100% { transform: translateY(-${dy}px) rotate(${((i * 47) % 360) - 180}deg); }
            }`
          })
          .join('\n')}
      `}</style>
    </div>
  )
}
