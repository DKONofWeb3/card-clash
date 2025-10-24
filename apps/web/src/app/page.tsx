'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import Image from 'next/image';

export default function Home() {
  return (
    <main className="relative min-h-[100dvh] overflow-hidden text-white">
      {/* BG image layer (behind everything) */}
      <div className="absolute inset-0 -z-10">
        <Image
          src="/bg/arena.jpg"        // put file at apps/web/public/bg/arena.jpg
          alt="Card Clash arena background"
          fill
          priority
          sizes="100vw"
          className="object-cover"
        />
      </div>

      {/* starfield / shards */}
      <Shards />

      {/* subtle vignette (keeps content readable on bright areas) */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(70%_60%_at_50%_40%,rgba(49,98,255,0.22)_0%,rgba(7,11,26,0.35)_55%,rgba(7,11,26,0.85)_100%)]" />

      {/* top particles sweep */}
      <div className="pointer-events-none absolute -inset-x-40 -top-40 h-80 bg-[conic-gradient(from_200deg_at_50%_50%,rgba(23,124,255,0.25),transparent_40%)] blur-2xl opacity-70" />

      {/* Title */}
      <section className="relative z-10 mx-auto flex max-w-6xl flex-col items-center px-6 pt-24 text-center md:pt-28">
        <motion.h1
          className="font-black tracking-[0.1em] leading-none"
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.6, ease: 'easeOut' }}
        >
          <span
            className="block text-[12vw] md:text-[8rem] lg:text-[10rem] 
            bg-clip-text text-transparent
            bg-[linear-gradient(180deg,#a7d8ff_0%,#7cc3ff_25%,#53a8ff_55%,#77d1ff_80%,#b4f0ff_100%)]
            drop-shadow-[0_8px_24px_rgba(80,160,255,0.35)]"
          >
            CARD
          </span>
          <span
            className="block -mt-3 text-[12vw] md:text-[8rem] lg:text-[10rem]
            bg-clip-text text-transparent
            bg-[linear-gradient(180deg,#a7d8ff_0%,#7cc3ff_25%,#53a8ff_55%,#77d1ff_80%,#b4f0ff_100%)]
            drop-shadow-[0_8px_24px_rgba(80,160,255,0.35)]"
          >
            CLASH
          </span>
        </motion.h1>

        {/* Tagline */}
        <motion.p
          className="mt-4 text-sm md:text-base tracking-[0.2em] uppercase text-cyan-200/80"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15, duration: 0.5 }}
        >
          Enter the arena. Outsmart. Outplay. Conquer.
        </motion.p>

        {/* Doors */}
        <div className="mt-14 grid w-full max-w-5xl grid-cols-1 gap-10 md:grid-cols-2">
          <PortalDoor label="Open Lobby" glowFrom="cyan" href="/lobby" />
          <PortalDoor label="Risk Room" glowFrom="pink" href="/risk" />
        </div>
      </section>

      {/* floor glow */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[25vh] 
        bg-[radial-gradient(60%_100%_at_50%_120%,rgba(0,196,255,0.2)_0%,rgba(0,0,0,0)_70%)]"
      />
    </main>
  );
}

/* ---------------------- Portal Door ---------------------- */

function PortalDoor({
  label,
  glowFrom,
  href,
}: {
  label: string;
  glowFrom: 'cyan' | 'pink';
  href: string;
}) {
  const neon =
    glowFrom === 'cyan'
      ? {
          base: 'from-[#0ae2ff] to-[#6af0ff]',
          ring: 'shadow-[0_0_24px_4px_rgba(0,212,255,0.45),inset_0_0_32px_rgba(98,230,255,0.35)]',
          text: 'text-cyan-100',
          beam: 'from-cyan-400/60',
        }
      : {
          base: 'from-[#ff2d6f] to-[#ff6ca8]',
          ring: 'shadow-[0_0_24px_4px_rgba(255,45,111,0.45),inset_0_0_32px_rgba(255,131,173,0.3)]',
          text: 'text-pink-100',
          beam: 'from-pink-400/60',
        };

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.6, ease: 'easeOut' }}
      className="relative"
    >
      {/* floor reflection */}
      <div
        className={`pointer-events-none absolute -bottom-8 left-1/2 h-16 w-[70%] -translate-x-1/2 
        bg-gradient-to-b ${neon.beam} to-transparent blur-2xl`}
      />

      <Link href={href} className="group relative block">
        {/* outer frame */}
        <motion.div
          whileHover={{ scale: 1.02 }}
          className={`relative mx-auto aspect-[4/5] w-[min(88vw,420px)] rounded-3xl
            bg-gradient-to-b from-[#0b1026]/90 to-[#0a0f20]/90 border border-white/10
            ${neon.ring}`}
        >
          {/* inner glowing frame lines */}
          <div className="absolute inset-0 rounded-3xl p-3">
            <div
              className={`h-full w-full rounded-2xl border border-white/10
              bg-[linear-gradient(180deg,rgba(255,255,255,0.08),rgba(255,255,255,0.02))]
              backdrop-blur-[2px]`}
            />
            <div
              className={`pointer-events-none absolute inset-5 rounded-2xl 
              bg-[radial-gradient(60%_60%_at_50%_30%,rgba(255,255,255,0.12),transparent_60%)]`}
            />
          </div>

          {/* portal core gradient */}
          <div
            className={`absolute inset-6 rounded-2xl bg-gradient-to-b ${neon.base} opacity-10`}
          />

          {/* animated scanline */}
          <motion.div
            initial={{ y: '120%' }}
            animate={{ y: ['120%', '-20%'] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
            className={`pointer-events-none absolute left-6 right-6 top-0 h-16 rounded-xl 
              bg-gradient-to-b ${neon.base} to-transparent opacity-60 blur-md`}
          />

          {/* label */}
          <div className="absolute inset-0 grid place-items-center">
            <span
              className={`select-none text-3xl md:text-4xl font-extrabold uppercase tracking-wide ${neon.text}
              drop-shadow-[0_6px_18px_rgba(255,255,255,0.25)]`}
            >
              {label}
            </span>
          </div>

          {/* hover pulse ring */}
          <motion.div
            className="pointer-events-none absolute inset-0 rounded-3xl"
            initial={{ boxShadow: '0 0 0 0 rgba(255,255,255,0)' }}
            whileHover={{ boxShadow: '0 0 80px 8px rgba(160,220,255,0.25)' }}
            transition={{ type: 'spring', stiffness: 120, damping: 14 }}
          />
        </motion.div>
      </Link>
    </motion.div>
  );
}

/* ---------------------- Shards backdrop ---------------------- */

function Shards() {
  // Render a bunch of blurred, rotated “cards” drifting like the reference
  const shards = Array.from({ length: 26 }).map((_, i) => {
    const delay = (i % 13) * 0.15;
    const x = (i * 37) % 100; // pseudo-random
    const size = 12 + ((i * 13) % 22);
    const rotate = ((i * 47) % 360) - 180;
    const opacity = 0.12 + ( (i % 5) * 0.04 );

    return (
      <motion.div
        key={i}
        className="absolute rounded-md bg-[linear-gradient(180deg,rgba(108,180,255,0.7),rgba(120,220,255,0.4))]"
        style={{
          width: size,
          height: size * 1.5,
          left: `${x}%`,
          top: `${(i * 7) % 100}%`,
          filter: 'drop-shadow(0 0 8px rgba(90,180,255,0.35))',
          rotate,
          opacity,
        }}
        initial={{ y: -40 }}
        animate={{ y: [-40, 20, -40] }}
        transition={{ duration: 6 + (i % 6), delay, repeat: Infinity, ease: 'easeInOut' }}
      />
    );
  });

  return <div className="pointer-events-none absolute inset-0 -z-0">{shards}</div>;
}
