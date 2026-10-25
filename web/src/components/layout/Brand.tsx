import { cn } from "@/lib/utils"

/** The crest: a compass rose in a double ring, like the emblem on a passport cover. */
export function Emblem({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={cn("text-gold", className)} fill="none" stroke="currentColor" aria-hidden>
      <circle cx="24" cy="24" r="22" strokeWidth="1.3" />
      <circle cx="24" cy="24" r="18.5" strokeWidth="0.7" />
      <path d="M24 7.5 26.6 21.4 40.5 24 26.6 26.6 24 40.5 21.4 26.6 7.5 24 21.4 21.4Z" strokeWidth="1.1" strokeLinejoin="round" />
      <path d="M24 13.5v21M13.5 24h21" strokeWidth="0.6" />
      <circle cx="24" cy="24" r="2" fill="currentColor" stroke="none" />
    </svg>
  )
}

export function Wordmark({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <Emblem className={compact ? "size-7" : "size-9"} />
      <span className="leading-none">
        <span className={cn("block font-display italic", compact ? "text-[19px]" : "text-[23px]")} style={{ fontVariationSettings: '"SOFT" 100, "WONK" 1', fontWeight: 420 }}>
          Palate
        </span>
        <span className="mt-0.5 block font-mono text-[9.5px] tracking-[0.34em] text-gold uppercase">Passport</span>
      </span>
    </span>
  )
}
