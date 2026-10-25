import { useEffect, useLayoutEffect, useMemo, useState, type RefObject } from "react"

/**
 * Liquid glass. Every browser gets the material from CSS (.pp-glass): a light tint, a blur, a
 * specular rim and a soft shadow. Chromium can also run an SVG filter inside backdrop-filter, so
 * there the glass bends what's behind it toward its edges like a real lens. WebKit (every browser
 * on iOS) and Firefox can't, and keep the blur.
 */
export function canRefract() {
  if (typeof navigator === "undefined") return false
  const ua = navigator.userAgent
  return /Chrome\/\d/.test(ua) && !/iPhone|iPad|iPod/.test(ua) && !matchMedia("(prefers-reduced-transparency: reduce), (prefers-contrast: more)").matches
}

export function useElementSize(ref: RefObject<HTMLElement | null>) {
  const [size, setSize] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(() => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight })))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])
  return size
}

/** The value once it has stopped changing for a moment. */
export function useSettled<T>(value: T, ms = 160): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setSettled(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return settled
}

/**
 * A displacement map for a rounded rectangle of glass: within `bezel` of the rim the surface
 * curves away, so the backdrop is sampled from further in (up to `depth` px); `zoom` above 1
 * magnifies the whole pane, as a drop of water does.
 */
function displacementMap(w: number, h: number, radius: number, bezel: number, depth: number, zoom: number) {
  const vx = new Float32Array(w * h)
  const vy = new Float32Array(w * h)
  const cx = w / 2
  const cy = h / 2
  let max = 0.001
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const px = x + 0.5 - cx
      const py = y + 0.5 - cy
      const ax = Math.abs(px) - (cx - radius)
      const ay = Math.abs(py) - (cy - radius)
      let inside: number
      let ux = 0
      let uy = 0
      if (ax > 0 && ay > 0) {
        const d = Math.hypot(ax, ay)
        inside = radius - d
        ux = (Math.sign(px) * ax) / d
        uy = (Math.sign(py) * ay) / d
      } else if (ax > ay) {
        inside = cx - Math.abs(px)
        ux = Math.sign(px)
      } else {
        inside = cy - Math.abs(py)
        uy = Math.sign(py)
      }
      const t = Math.min(Math.max(inside, 0) / bezel, 1)
      const bend = depth * (1 - t) ** 2
      const shrink = 1 - 1 / zoom
      const dx = -ux * bend - px * shrink
      const dy = -uy * bend - py * shrink
      vx[y * w + x] = dx
      vy[y * w + x] = dy
      max = Math.max(max, Math.abs(dx), Math.abs(dy))
    }
  }
  const canvas = document.createElement("canvas")
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  const img = ctx.createImageData(w, h)
  for (let i = 0; i < w * h; i++) {
    img.data[i * 4] = 128 + (vx[i] / max) * 127
    img.data[i * 4 + 1] = 128 + (vy[i] / max) * 127
    img.data[i * 4 + 2] = 128
    img.data[i * 4 + 3] = 255
  }
  ctx.putImageData(img, 0, 0)
  return { href: canvas.toDataURL(), scale: max * 2 }
}

/** The SVG filter a pane points its backdrop-filter at (Chromium only; see canRefract). */
export function Refraction({ id, w, h, radius, bezel = 16, depth = 10, zoom = 1, blur = 4, saturate = 1.7 }: { id: string; w: number; h: number; radius?: number; bezel?: number; depth?: number; zoom?: number; blur?: number; saturate?: number }) {
  const r = radius ?? h / 2
  const map = useMemo(() => (w > 0 && h > 0 ? displacementMap(Math.round(w), Math.round(h), Math.min(r, h / 2), bezel, depth, zoom) : null), [w, h, r, bezel, depth, zoom])
  if (!map) return null
  return (
    <svg aria-hidden width="0" height="0" style={{ position: "absolute" }}>
      <filter id={id} x="0" y="0" width={w} height={h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
        <feGaussianBlur in="SourceGraphic" stdDeviation={blur} result="soft" />
        <feImage href={map.href} x="0" y="0" width={w} height={h} preserveAspectRatio="none" result="map" />
        <feDisplacementMap in="soft" in2="map" scale={map.scale} xChannelSelector="R" yChannelSelector="G" result="bent" />
        <feColorMatrix in="bent" type="saturate" values={String(saturate)} />
      </filter>
    </svg>
  )
}

export type Tone = "light" | "dark"

/** How light a colour string is (0–1), or null when it is mostly transparent. */
function lightness(color: string): number | null {
  const n = color.match(/[\d.]+/g)?.map(Number)
  if (!n || n.length < 3) return null
  if (color.startsWith("rgb")) {
    if ((n[3] ?? 1) < 0.5) return null
    return (0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]) / 255
  }
  if (color.startsWith("color(srgb")) {
    if ((n[3] ?? 1) < 0.5) return null
    return 0.2126 * n[0] + 0.7152 * n[1] + 0.0722 * n[2]
  }
  if (color.startsWith("oklab") || color.startsWith("oklch")) {
    if ((n[3] ?? 1) < 0.5) return null
    return n[0] > 1 ? n[0] / 100 : n[0]
  }
  return null
}

function lightnessAt(x: number, y: number, self: HTMLElement): number {
  const hit = document.elementsFromPoint(x, y).find((e) => !self.contains(e))
  for (let e: Element | null = hit ?? null; e; e = e.parentElement) {
    // Photographs here are food: warm and mostly dark. Treat them as dark ground.
    if (e.tagName === "VIDEO") return 0.3
    if (e instanceof HTMLImageElement) {
      if (e.complete && e.naturalWidth > 0) return 0.3
      continue
    }
    const l = lightness(getComputedStyle(e).backgroundColor)
    if (l !== null) return l
  }
  return lightness(getComputedStyle(document.body).backgroundColor) ?? 1
}

/**
 * Light or dark glass, from what is under the pane right now, as iOS does: the bar goes dark
 * over a photograph and light again over the page. Five samples across the pane, majority rules,
 * re-checked once a frame at most while the page scrolls or changes.
 */
export function useToneBeneath(ref: RefObject<HTMLElement | null>, active: boolean): Tone | undefined {
  const [tone, setTone] = useState<Tone>()
  useEffect(() => {
    if (!active) return
    let frame = 0
    const check = () => {
      frame = 0
      const el = ref.current
      if (!el) return
      const r = el.getBoundingClientRect()
      let dark = 0
      for (const f of [0.12, 0.31, 0.5, 0.69, 0.88]) if (lightnessAt(r.left + r.width * f, r.top + r.height / 2, el) < 0.45) dark++
      setTone(dark >= 3 ? "dark" : "light")
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(check)
    }
    schedule()
    window.addEventListener("scroll", schedule, { passive: true, capture: true })
    window.addEventListener("resize", schedule)
    const changes = new MutationObserver(schedule)
    changes.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "src"] })
    changes.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    // Images arriving don't mutate the DOM; catch them as they load.
    document.addEventListener("load", schedule, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("scroll", schedule, { capture: true })
      window.removeEventListener("resize", schedule)
      document.removeEventListener("load", schedule, true)
      changes.disconnect()
    }
  }, [ref, active])
  return tone
}
