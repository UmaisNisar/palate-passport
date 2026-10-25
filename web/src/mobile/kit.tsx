import { useEffect, useRef, useState, type ReactNode } from "react"
import { useNavigate } from "react-router"
import { Dialog } from "radix-ui"
import { motion, useMotionValue, useTransform, animate } from "motion/react"
import { ChevronLeft, X } from "lucide-react"
import { regionInk } from "@/components/stamp/Stamp"
import { Motif } from "@/components/stamp/motifs"
import { haptic, useKeyboardOpen, useReducedMotion, useVisualViewport } from "@/lib/hooks"
import { pickPhoto, sized, type CuisinePhoto } from "@/lib/photos"
import { useCatalog } from "@/lib/queries"
import type { Tradition } from "@/lib/types"
import { cn } from "@/lib/utils"

// ── Photography ─────────────────────────────────────────────────────────────

/** The photo for a cuisine (and the tradition itself), stable for a given seed. */
export function useCuisinePhoto(slug: string | undefined, seed = "") {
  const { data: cat } = useCatalog()
  const tradition = slug ? cat?.bySlug.get(slug) : undefined
  return { photo: pickPhoto(slug, seed, tradition?.parent), tradition }
}

/**
 * A photograph of the cuisine in a fixed frame (the parent sets the size, so nothing shifts as it
 * loads). Without a photo, the frame becomes a printed plate in the region's ink with the motif.
 */
export function PhotoFrame({
  photo,
  tradition,
  width = 500,
  eager,
  className,
  children,
  alt = "",
}: {
  photo: CuisinePhoto | null
  tradition?: Tradition
  width?: 330 | 500 | 960
  eager?: boolean
  className?: string
  children?: ReactNode
  alt?: string
}) {
  const [loaded, setLoaded] = useState(false)
  const [failed, setFailed] = useState(false)
  const showPhoto = photo && !failed
  return (
    <div className={cn("relative overflow-hidden bg-paper-2", className)}>
      {showPhoto ? (
        <img
          src={sized(photo.src, width)}
          alt={alt}
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn("absolute inset-0 size-full object-cover transition-opacity duration-500", loaded ? "opacity-100" : "opacity-0")}
        />
      ) : (
        <PrintedPlate tradition={tradition} />
      )}
      {children}
    </div>
  )
}

/** The no-photo state: a tinted plate with a large motif, like an engraving on a banknote. */
export function PrintedPlate({ tradition }: { tradition?: Tradition }) {
  const ink = regionInk(tradition?.region ?? "europe")
  return (
    <div className="absolute inset-0" style={{ background: `color-mix(in srgb, ${ink} 16%, var(--ivory))` }} aria-hidden>
      <div className="guilloche absolute inset-0 opacity-80" />
      <div className="absolute inset-0 grid place-items-center" style={{ color: ink }}>
        <Motif name={tradition?.motif ?? "bowl"} className="size-[46%] max-h-40 opacity-40" />
      </div>
    </div>
  )
}

/** Attribution for a Commons photo, with an honest note about what it shows. */
export function PhotoCredit({ photo, note, className }: { photo: CuisinePhoto | null; note?: string; className?: string }) {
  if (!photo) return null
  return (
    <p className={cn("text-[11px] leading-snug text-ink-3", className)}>
      {note ? `${note} ` : ""}
      {photo.subject}. Photo:{" "}
      <a href={photo.page} target="_blank" rel="noreferrer" className="link-ink">
        {photo.author}
      </a>
      , {photo.license}, via Wikimedia Commons.
    </p>
  )
}

// ── Full-screen layers ──────────────────────────────────────────────────────

/**
 * A full-screen task layer for phones (stamping, reviewing, a journal entry). It is sized to the
 * visible viewport, so when the keyboard opens the footer rides just above it.
 */
export function Screen({
  open,
  onOpenChange,
  label,
  children,
  className,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  label: string
  children: ReactNode
  className?: string
}) {
  const vv = useVisualViewport()
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => e.preventDefault()}
          className={cn(
            "fixed inset-x-0 z-50 flex flex-col overflow-hidden bg-paper text-ink outline-none",
            "duration-300 data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-6 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-6",
            className,
          )}
          style={{ top: vv.offsetTop, height: vv.height || "100dvh" }}
        >
          <Dialog.Title className="sr-only">{label}</Dialog.Title>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

export function ScreenHeader({ left, title, right, className }: { left?: ReactNode; title?: ReactNode; right?: ReactNode; className?: string }) {
  return (
    <header className={cn("relative z-10 flex h-14 shrink-0 items-center gap-2 px-2", className)} style={{ marginTop: "env(safe-area-inset-top)" }}>
      <div className="flex min-w-12 items-center">{left}</div>
      <div className="min-w-0 flex-1 text-center">{title}</div>
      <div className="flex min-w-12 items-center justify-end">{right}</div>
    </header>
  )
}

export function ScreenBody({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("min-h-0 flex-1 overflow-y-auto overscroll-contain", className)}>{children}</div>
}

export function ScreenFooter({ children, className }: { children: ReactNode; className?: string }) {
  const keyboard = useKeyboardOpen()
  return (
    <footer
      className={cn("shrink-0 border-t border-rule bg-paper px-4 pt-3", className)}
      style={{ paddingBottom: keyboard ? 10 : "max(12px, env(safe-area-inset-bottom))" }}
    >
      {children}
    </footer>
  )
}

export function CloseButton({ onClick, label = "Close", back }: { onClick: () => void; label?: string; back?: boolean }) {
  const Icon = back ? ChevronLeft : X
  return (
    <button type="button" onClick={onClick} aria-label={label} className="press grid size-11 place-items-center rounded-full text-ink-2 hover:bg-paper-2 hover:text-ink">
      <Icon className="size-[22px]" strokeWidth={1.7} />
    </button>
  )
}

// ── Page chrome ─────────────────────────────────────────────────────────────

/** A round button that floats over a photograph (back, save, share). */
export function FloatButton({ onClick, label, children, pressed, className }: { onClick: () => void; label: string; children: ReactNode; pressed?: boolean; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      aria-pressed={pressed}
      className={cn("press grid size-11 place-items-center rounded-full bg-[rgb(12_18_30/0.42)] text-[#f6f1e6] backdrop-blur-md transition-colors", className)}
    >
      {children}
    </button>
  )
}

export function useBack(fallback = "/") {
  const navigate = useNavigate()
  return () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(fallback, { replace: true }))
}

/**
 * The slim action bar for detail screens. It takes the tab bar's place (the tab bar steps aside
 * on these screens) so the page never carries two bars, and it hides while typing.
 */
export function ActionBar({ children }: { children: ReactNode }) {
  const keyboard = useKeyboardOpen()
  if (keyboard) return null
  return (
    <div
      className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-paper/94 px-4 pt-2.5 backdrop-blur-md"
      style={{ paddingBottom: "max(10px, env(safe-area-inset-bottom))" }}
    >
      <div className="mx-auto flex max-w-xl items-center gap-2.5">{children}</div>
    </div>
  )
}

/** Space at the end of a page so the last content clears the fixed bar below it. */
export function BarSpacer() {
  return <div aria-hidden style={{ height: "calc(76px + env(safe-area-inset-bottom))" }} />
}

export function SectionTitle({ eyebrow, title, action, className }: { eyebrow?: ReactNode; title?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-3.5 flex items-end justify-between gap-4 px-4", className)}>
      <div className="min-w-0">
        {eyebrow && <div className="label-mono mb-1">{eyebrow}</div>}
        {title && <h2 className="font-display text-[23px] leading-[1.12] tracking-[-0.015em]" style={{ fontVariationSettings: '"SOFT" 60' }}>{title}</h2>}
      </div>
      {action}
    </div>
  )
}

export function Segmented<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: [T, string][]; label: string; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-full border border-rule-strong bg-ivory/60 p-[3px]", className)}>
      {options.map(([v, l]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={cn("relative h-9 min-w-[44px] rounded-full px-3.5 text-[13.5px] font-medium transition-colors", value === v ? "text-paper" : "text-ink-2")}
        >
          {value === v && <motion.span layoutId={`seg-${label}`} className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", stiffness: 520, damping: 40 }} />}
          <span className="relative">{l}</span>
        </button>
      ))}
    </div>
  )
}

export function Chip({ on, onClick, children, ink, className, label }: { on?: boolean; onClick: () => void; children: ReactNode; ink?: string; className?: string; label?: string }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={label}
      onClick={onClick}
      className={cn(
        "press inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] whitespace-nowrap transition-colors",
        on ? "border-transparent text-paper" : "border-rule-strong text-ink-2",
        className,
      )}
      style={on ? { background: ink ?? "var(--ink)" } : undefined}
    >
      {children}
    </button>
  )
}

// ── Hold to stamp ───────────────────────────────────────────────────────────

const HOLD_MS = 620

/**
 * The stamp is pressed, not tapped: hold for a moment and the ring fills, so a stamp is never
 * added by an accidental brush. Keyboard and assistive-tech activation stamps straight away.
 */
export function HoldToStamp({ onConfirm, disabled, busy, children, ink }: { onConfirm: () => void; disabled?: boolean; busy?: boolean; children: ReactNode; ink?: string }) {
  const progress = useMotionValue(0)
  const width = useTransform(progress, (p) => `${p * 100}%`)
  const anim = useRef<ReturnType<typeof animate> | null>(null)
  const reduced = useReducedMotion()
  const fired = useRef(false)

  const start = () => {
    if (disabled || busy) return
    fired.current = false
    haptic(6)
    anim.current?.stop()
    anim.current = animate(progress, 1, {
      duration: HOLD_MS / 1000,
      ease: "linear",
      onComplete: () => {
        fired.current = true
        onConfirm()
      },
    })
  }
  const cancel = () => {
    if (fired.current) return
    anim.current?.stop()
    anim.current = animate(progress, 0, { duration: reduced ? 0 : 0.25 })
  }
  useEffect(() => () => anim.current?.stop(), [])
  useEffect(() => {
    if (!busy) progress.set(0)
  }, [busy, progress])

  return (
    <button
      type="button"
      disabled={disabled || busy}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture?.(e.pointerId)
        start()
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        // A click with no pointer press behind it comes from the keyboard or a screen reader.
        if (e.detail === 0 && !disabled && !busy) onConfirm()
      }}
      className="relative h-14 w-full touch-none overflow-hidden rounded-full bg-ink text-[15.5px] font-medium text-paper select-none disabled:opacity-45"
      style={{ WebkitUserSelect: "none" }}
    >
      <motion.span className="absolute inset-y-0 left-0" style={{ width, background: ink ?? "var(--terracotta)" }} aria-hidden />
      <span className="relative inline-flex items-center gap-2">{children}</span>
    </button>
  )
}
