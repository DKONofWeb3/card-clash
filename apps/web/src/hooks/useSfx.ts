// apps/web/src/hooks/useSfx.ts
import { useEffect, useMemo, useRef } from 'react'

type SfxKey = 'shuffle-soft'

type Bank = Partial<Record<SfxKey, HTMLAudioElement>>

/**
 * Very tiny SFX bank: preloads sounds and returns a play() fn.
 * - No external libs
 * - Prevents overlap by cloning if currently playing
 */
export function useSfx() {
  const bankRef = useRef<Bank>({})

  const load = (key: SfxKey, src: string) => {
    const a = new Audio(src)
    a.preload = 'auto'
    bankRef.current[key] = a
  }

  useEffect(() => {
    // NOTE: put your audio file in /public/sfx/shuffle-soft.mp3 (or .wav)
    load('shuffle-soft', '/sfx/shuffle-soft.mp3')
  }, [])

  const play = useMemo(
    () => (key: SfxKey, volume = 0.6) => {
      const a = bankRef.current[key]
      if (!a) return
      try {
        // If already playing, clone to avoid cutting off
        const node = a.paused ? a : (a.cloneNode(true) as HTMLAudioElement)
        node.volume = volume
        node.currentTime = 0
        node.play().catch(() => {})
      } catch {}
    },
    []
  )

  return { play }
}
