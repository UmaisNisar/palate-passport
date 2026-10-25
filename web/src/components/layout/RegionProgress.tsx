import { motion } from "motion/react"
import { regionInk } from "@/components/stamp/Stamp"
import { useCatalog, usePassport } from "@/lib/queries"
import { cn } from "@/lib/utils"

/** A bar that fills with each region's ink as stamps are collected. */
export function RegionProgress({ className, track = "var(--paper-2)" }: { className?: string; track?: string }) {
  const { data: cat } = useCatalog()
  const { data: passport } = usePassport()
  if (!cat || !passport) return <div className={cn("h-1.5 rounded-full", className)} style={{ background: track }} />
  const total = cat.traditions.length
  const stamped = new Set(passport.entries.map((e) => e.slug))
  return (
    <div className={cn("flex h-1.5 overflow-hidden rounded-full", className)} style={{ background: track }} role="img" aria-label={`${stamped.size} of ${total} cuisines stamped`}>
      {cat.regions.map((r) => {
        const n = cat.traditions.filter((t) => t.region === r.id && stamped.has(t.slug)).length
        return (
          <motion.span
            key={r.id}
            className="block h-full"
            style={{ background: regionInk(r.id) }}
            initial={false}
            animate={{ width: `${(n / total) * 100}%` }}
            transition={{ type: "spring", stiffness: 120, damping: 20 }}
          />
        )
      })}
    </div>
  )
}
