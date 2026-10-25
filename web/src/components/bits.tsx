import type { ReactNode } from "react"
import { AlertCircle, RotateCw, Star } from "lucide-react"
import { Button } from "@/components/ui/button"
import { regionInk } from "@/components/stamp/Stamp"
import type { CuisineTag, RestaurantCard } from "@/lib/types"
import { cn } from "@/lib/utils"

export function CuisineChip({ tag, stamped, className }: { tag: Pick<CuisineTag, "name" | "region">; stamped?: boolean; className?: string }) {
  return (
    <span
      className={cn("inline-flex h-6 items-center gap-1.5 rounded-full border px-2.5 text-[12px] font-medium whitespace-nowrap", className)}
      style={{ borderColor: `color-mix(in srgb, ${regionInk(tag.region)} 38%, transparent)`, color: regionInk(tag.region) }}
    >
      <span className="size-1.5 rounded-full" style={{ background: regionInk(tag.region), opacity: stamped ? 1 : 0.55 }} aria-hidden />
      {tag.name}
      {stamped && <span className="sr-only">(stamped)</span>}
    </span>
  )
}

export function OpenBadge({ card, className }: { card: Pick<RestaurantCard, "openState" | "openDetail">; className?: string }) {
  if (card.openState === "unknown") return <span className={cn("text-[12.5px] text-ink-3", className)}>Hours not listed</span>
  const open = card.openState === "open"
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[12.5px]", open ? "text-sage" : "text-ink-2", className)}>
      <span className={cn("size-1.5 rounded-full", open ? "bg-sage" : "bg-ink-3")} aria-hidden />
      <span className="font-medium">{open ? "Open" : "Closed"}</span>
      {card.openDetail && <span className="text-ink-3">· {card.openDetail}</span>}
    </span>
  )
}

export function Stars({ value, size = 14, className, label }: { value: number; size?: number; className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-gold", className)} role="img" aria-label={label ?? `${value} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} style={{ width: size, height: size }} className={i <= Math.round(value) ? "fill-current" : "opacity-30"} strokeWidth={1.5} />
      ))}
    </span>
  )
}

export function Eyebrow({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("label-mono", className)}>{children}</div>
}

export function SectionHeading({ eyebrow, title, action, className }: { eyebrow?: ReactNode; title: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-4 flex items-end justify-between gap-4", className)}>
      <div className="min-w-0">
        {eyebrow && <Eyebrow className="mb-1.5">{eyebrow}</Eyebrow>}
        <h2 className="display-md">{title}</h2>
      </div>
      {action}
    </div>
  )
}

export function EmptyState({ art, title, body, action, className }: { art?: ReactNode; title: string; body?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center px-6 py-12 text-center", className)}>
      {art && <div className="mb-5">{art}</div>}
      <h3 className="display-sm">{title}</h3>
      {body && <p className="mt-2 max-w-sm text-[14px] text-ink-2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry, className }: { message?: string; onRetry?: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-3 px-6 py-10 text-center", className)}>
      <AlertCircle className="size-6 text-terracotta" />
      <p className="max-w-sm text-[14px] text-ink-2">{message ?? "We couldn't load this just now."}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCw /> Try again
        </Button>
      )}
    </div>
  )
}

export function Shimmer({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-paper-2", className)} aria-hidden />
}

/** Required attribution for OpenStreetMap-sourced places. */
export function OsmCredit({ className }: { className?: string }) {
  return (
    <p className={cn("text-[12px] text-ink-3", className)}>
      Places data ©{" "}
      <a className="link-ink" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
        OpenStreetMap contributors
      </a>
      , ODbL. Editor's picks are hand-checked; each shows the date it was checked.
    </p>
  )
}

export function Dots() {
  return (
    <span className="inline-flex gap-1" aria-hidden>
      {[0, 1, 2].map((i) => (
        <span key={i} className="size-1 animate-pulse rounded-full bg-current" style={{ animationDelay: `${i * 160}ms` }} />
      ))}
    </span>
  )
}

/**
 * A pencilled note in the margin of the journal: hairline gold rule, small label, body ink.
 * Used for practical cautions (like pork) so they inform without shouting.
 */
export function MarginNote({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <aside className={cn("border-l border-gold/70 pl-4", className)}>
      <div className="label-mono mb-1 !text-gold">{label}</div>
      <p className="text-[14px] leading-relaxed text-ink-2">{children}</p>
    </aside>
  )
}
