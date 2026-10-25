import { useId, type CSSProperties } from "react"
import { cn } from "@/lib/utils"
import { MOTIFS } from "./motifs"

type Shape = "circle" | "scallop" | "octagon" | "hexagon" | "square" | "dashed" | "wavy" | "hexagon-flat" | "ticket" | "octagon-turned"

/** Every region prints with its own die, so a filled page reads as a journey across regions. */
const REGION_SHAPE: Record<string, Shape> = {
  "east-asia": "circle",
  "southeast-asia": "scallop",
  "south-asia": "octagon",
  "central-asia": "hexagon",
  "middle-east": "square",
  africa: "dashed",
  caribbean: "wavy",
  "latin-america": "hexagon-flat",
  europe: "ticket",
  "north-america": "octagon-turned",
}

export const regionInk = (region: string) => `var(--r-${region})`

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"]
export function stampDate(iso: string) {
  const [y, m, d] = iso.split("-")
  return `${d} ${MONTHS[Number(m) - 1]} ${y}`
}

function polygon(n: number, r: number, rot = 0) {
  return Array.from({ length: n }, (_, i) => {
    const a = (Math.PI * 2 * i) / n + rot
    return `${(60 + r * Math.cos(a)).toFixed(2)},${(60 + r * Math.sin(a)).toFixed(2)}`
  }).join(" ")
}

function scallop(bumps: number, r: number, depth: number) {
  const pts: string[] = []
  const steps = bumps * 8
  for (let i = 0; i <= steps; i++) {
    const a = (Math.PI * 2 * i) / steps
    const rr = r - depth * (1 - Math.abs(Math.cos((a * bumps) / 2)))
    pts.push(`${(60 + rr * Math.cos(a)).toFixed(2)},${(60 + rr * Math.sin(a)).toFixed(2)}`)
  }
  return `M${pts.join(" L")}Z`
}

function Outline({ shape }: { shape: Shape }) {
  switch (shape) {
    case "circle":
      return (
        <>
          <circle cx="60" cy="60" r="55" strokeWidth="2.4" />
          <circle cx="60" cy="60" r="51.5" strokeWidth="0.9" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.2" />
        </>
      )
    case "scallop":
      return (
        <>
          <path d={scallop(18, 56, 3.2)} strokeWidth="2.2" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.2" />
        </>
      )
    case "wavy":
      return (
        <>
          <path d={scallop(28, 55.5, 1.8)} strokeWidth="2" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.1" strokeDasharray="2 2.4" />
        </>
      )
    case "octagon":
      return (
        <>
          <polygon points={polygon(8, 56, Math.PI / 8)} strokeWidth="2.4" />
          <polygon points={polygon(8, 52, Math.PI / 8)} strokeWidth="0.9" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.1" />
        </>
      )
    case "octagon-turned":
      return (
        <>
          <polygon points={polygon(8, 56, 0)} strokeWidth="2.4" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.2" />
          <circle cx="60" cy="60" r="35" strokeWidth="0.7" />
        </>
      )
    case "hexagon":
      return (
        <>
          <polygon points={polygon(6, 57, Math.PI / 6)} strokeWidth="2.4" />
          <polygon points={polygon(6, 52.5, Math.PI / 6)} strokeWidth="0.8" />
          <circle cx="60" cy="60" r="37" strokeWidth="1.1" />
        </>
      )
    case "hexagon-flat":
      return (
        <>
          <polygon points={polygon(6, 57, 0)} strokeWidth="2.4" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.1" strokeDasharray="5 2" />
        </>
      )
    case "square":
      return (
        <>
          <rect x="6" y="6" width="108" height="108" rx="16" strokeWidth="2.4" />
          <rect x="10" y="10" width="100" height="100" rx="13" strokeWidth="0.9" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.1" />
        </>
      )
    case "dashed":
      return (
        <>
          <circle cx="60" cy="60" r="55" strokeWidth="2.4" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.4" strokeDasharray="1 3.2" strokeLinecap="round" />
          <circle cx="60" cy="60" r="34.5" strokeWidth="0.8" />
        </>
      )
    case "ticket":
      return (
        <>
          <path d="M14 8h92l6 6v92l-6 6H14l-6-6V14Z" strokeWidth="2.4" />
          <path d="M16 12h88l4 4v88l-4 4H16l-4-4V16Z" strokeWidth="0.8" />
          <circle cx="60" cy="60" r="38" strokeWidth="1.1" />
        </>
      )
  }
}

export interface StampProps {
  word: string
  motif: string
  region: string
  /** ISO date when inked; omitted for an empty slot. */
  date?: string | null
  rotation?: number
  variant?: "inked" | "blank" | "pending"
  size?: number | string
  className?: string
  title?: string
  style?: CSSProperties
}

/**
 * A passport stamp drawn in SVG. Inked stamps get the region's ink, an uneven ink texture and
 * their stored angle; blank ones are a faint dotted impression waiting to be filled.
 */
export function Stamp({ word, motif, region, date, rotation = 0, variant = "inked", size = 120, className, title, style }: StampProps) {
  const id = useId().replace(/:/g, "")
  const shape = REGION_SHAPE[region] ?? "circle"
  const blank = variant === "blank"
  const color = blank ? "var(--ink-3)" : regionInk(region)
  const bottom = blank ? "NOT YET VISITED" : variant === "pending" ? "SYNCING · · ·" : date ? stampDate(date) : ""

  return (
    <svg
      viewBox="0 0 120 120"
      width={size}
      height={typeof size === "number" ? size : undefined}
      role={title ? "img" : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={cn("shrink-0 overflow-visible", className)}
      style={{ color, aspectRatio: "1", transform: blank ? undefined : `rotate(${rotation}deg)`, ...style }}
    >
      <defs>
        <path id={`t${id}`} d="M 14,60 A 46,46 0 0,1 106,60" />
        <path id={`b${id}`} d="M 9,60 A 51,51 0 0,0 111,60" />
      </defs>
      <g
        fill="none"
        stroke="currentColor"
        filter={blank ? undefined : "url(#pp-ink)"}
        opacity={blank ? 0.55 : variant === "pending" ? 0.6 : 0.92}
        strokeDasharray={blank ? "3 3.5" : undefined}
      >
        <Outline shape={shape} />
        <g transform="translate(37.5 37.5) scale(1.875)" strokeWidth={blank ? 1.1 : 1.35} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="none">
          {MOTIFS[motif] ?? MOTIFS.bowl}
        </g>
        <g fill="currentColor" stroke="none" fontFamily="var(--font-mono)" fontWeight={500} letterSpacing="1.6">
          <text fontSize={word.length > 10 ? 8 : 9.2}>
            <textPath href={`#t${id}`} startOffset="50%" textAnchor="middle">
              {word}
            </textPath>
          </text>
          <text fontSize="7.4" letterSpacing="1.4">
            <textPath href={`#b${id}`} startOffset="50%" textAnchor="middle" dominantBaseline="hanging">
              {bottom}
            </textPath>
          </text>
          {!blank && (
            <>
              <circle cx="11.5" cy="60" r="1.4" />
              <circle cx="108.5" cy="60" r="1.4" />
            </>
          )}
        </g>
      </g>
    </svg>
  )
}

/** Shared SVG filter for the ink texture; rendered once near the root. */
export function InkDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden>
      <filter id="pp-ink" x="-8%" y="-8%" width="116%" height="116%">
        <feTurbulence type="fractalNoise" baseFrequency="0.95" numOctaves="2" seed="4" result="grain" />
        <feDisplacementMap in="SourceGraphic" in2="grain" scale="1.8" xChannelSelector="R" yChannelSelector="G" result="rough" />
        <feTurbulence type="fractalNoise" baseFrequency="0.22" numOctaves="2" seed="11" result="blot" />
        <feColorMatrix in="blot" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.1 1.75" result="mask" />
        <feComposite in="rough" in2="mask" operator="in" />
      </filter>
    </svg>
  )
}
