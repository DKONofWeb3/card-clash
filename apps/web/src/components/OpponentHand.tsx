'use client'
import Image from 'next/image'

export default function OpponentHand({ count, name }: { count:number; name:string }) {
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="text-white/80 text-xs">{name}</div>
      <div className="flex gap-2">
        {Array.from({ length: Math.min(count, 10) }).map((_, i) => (
          <div key={i} className="relative rounded-2xl overflow-hidden shadow ring-1 ring-white/10" style={{width:72,height:102}}>
            <Image src="/cards/back.svg" alt="back" fill sizes="72px" className="object-cover" />
          </div>
        ))}
        {count > 10 && <span className="text-white/70 text-sm">+{count-10}</span>}
      </div>
    </div>
  )
}
