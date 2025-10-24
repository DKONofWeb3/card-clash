'use client'
import { useEffect, useState } from 'react'

type SkillId = 'PEEK' | 'AMPLIFY' | 'SHIELD' | 'TIME_THIEF'

type Props = {
  value?: string | null
  onChange?: (id: SkillId) => void
  onSelect?: (id: SkillId) => void // keep backward-compat to avoid “onSelect is not a function”
}

const SKILLS: { id: SkillId; name: string; desc: string }[] = [
  { id: 'PEEK',       name: 'Peek',       desc: 'See opponent cards for 5s' },
  { id: 'AMPLIFY',    name: 'Amplify',    desc: 'Next action resolves twice' },
  { id: 'SHIELD',     name: 'Shield',     desc: 'Negate next effect' },
  { id: 'TIME_THIEF', name: 'Time Thief', desc: '+5s to you, −5s to them' },
]

export default function SkillSelect({ value, onChange, onSelect }: Props) {
  const [sel, setSel] = useState<SkillId | null>((value as SkillId) ?? null)

  // hydrate from localStorage (so refresh keeps selection)
  useEffect(() => {
    if (!sel) {
      const stored = (localStorage.getItem('skill') || '') as SkillId
      if (stored) setSel(stored)
    }
  }, []) // eslint-disable-line

  // keep in sync with controlled parent if it changes
  useEffect(() => {
    if (value && value !== sel) setSel(value as SkillId)
  }, [value]) // eslint-disable-line

  function choose(id: SkillId) {
    setSel(id)
    // support both prop names
    try { onChange?.(id) } catch {}
    try { onSelect?.(id) } catch {}
    try { localStorage.setItem('skill', id) } catch {}
  }

  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {SKILLS.map((s) => {
        const active = sel === s.id
        return (
          <button
            key={s.id}
            onClick={() => choose(s.id)}
            className={`rounded-xl p-3 text-left transition
              border ring-1
              ${active
                ? 'bg-emerald-500/15 border-emerald-400/40 ring-emerald-400/40'
                : 'bg-white/5 border-white/10 ring-white/10 hover:bg-white/10'}`}
          >
            <div className="text-sm font-semibold">{s.name}</div>
            <div className="text-xs opacity-70">{s.desc}</div>
          </button>
        )
      })}
    </div>
  )
}
