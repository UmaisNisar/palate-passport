import { useEffect, useRef } from "react"
import * as maplibregl from "maplibre-gl"
import "maplibre-gl/dist/maplibre-gl.css"
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url"
import { distance, price } from "@/lib/format"
import { useMediaQuery } from "@/lib/hooks"
import type { RestaurantCard } from "@/lib/types"

// MapLibre loads its worker from a sibling file next to its own module. Bundling moves the module,
// so point it at the worker file Vite emits instead — without this, no tiles ever render.
maplibregl.setWorkerUrl(workerUrl)

const STYLE_LIGHT = "https://tiles.openfreemap.org/styles/positron"
const STYLE_DARK = "https://tiles.openfreemap.org/styles/dark"

function isDark() {
  return document.documentElement.classList.contains("dark")
}

/** Tints the basemap toward the app's parchment and ink so the map feels printed, not pasted in. */
function tint(map: maplibregl.Map) {
  const css = getComputedStyle(document.documentElement)
  const paper = css.getPropertyValue("--paper").trim()
  const paper2 = css.getPropertyValue("--paper-2").trim()
  const water = isDark() ? "#16233a" : "#d5dde0"
  for (const layer of map.getStyle().layers ?? []) {
    try {
      if (layer.type === "background") map.setPaintProperty(layer.id, "background-color", paper)
      else if (layer.type === "fill" && /water/.test(layer.id)) map.setPaintProperty(layer.id, "fill-color", water)
      else if (layer.type === "fill" && /landcover|landuse|park/.test(layer.id)) map.setPaintProperty(layer.id, "fill-color", paper2)
    } catch {
      /* layer without that property */
    }
  }
}

/** The card that appears when you hover (or tab to) a pin: the essentials, built as DOM so names are never parsed as HTML. */
function hoverCard(c: RestaurantCard) {
  const el = (tag: string, cls: string, text?: string) => {
    const n = document.createElement(tag)
    n.className = cls
    if (text) n.textContent = text
    return n
  }
  const root = el("div", "pp-pop")
  const top = el("div", "pp-pop-eyebrow", [c.cuisines.map((x) => x.name).slice(0, 2).join(" · "), c.source === "curated" ? "Editor's pick" : null].filter(Boolean).join("  ·  "))
  top.style.color = `var(--r-${c.cuisines[0]?.region ?? "europe"})`
  root.append(top, el("div", "pp-pop-name", c.name))
  const meta = [c.neighbourhood, distance(c.distanceKm), price(c.price)].filter(Boolean).join(" · ")
  if (meta) root.append(el("div", "pp-pop-meta", meta))
  const status = el("div", "pp-pop-status")
  const open = el("span", "pp-pop-hours", c.openState === "unknown" ? "Hours not listed" : `${c.openState === "open" ? "Open" : "Closed"}${c.openDetail ? ` · ${c.openDetail}` : ""}`)
  open.dataset.state = c.openState
  status.append(open)
  if (c.community) status.append(el("span", "pp-pop-rating", `★ ${c.community.average} (${c.community.count})`))
  root.append(status)
  if (c.editorialOrder) root.append(el("div", "pp-pop-order", `Order: ${c.editorialOrder}`))
  const flags = [c.stampedSlugs.length ? "Stamped" : "A new stamp", c.saved ? "Saved" : null, c.visitCount ? `Visited ${c.visitCount}×` : null].filter(Boolean).join(" · ")
  root.append(el("div", "pp-pop-flags", flags))
  return root
}

export interface MapViewProps {
  items: RestaurantCard[]
  center: { lat: number; lng: number }
  activeId?: string | null
  onSelect?: (id: string) => void
  className?: string
  /** A still map (inside a scrolling page on a phone) that never captures a swipe. */
  interactive?: boolean
}

export function MapView({ items, center, activeId, onSelect, className, interactive = true }: MapViewProps) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<maplibregl.Map | null>(null)
  const markers = useRef(new Map<string, { marker: maplibregl.Marker; node: HTMLButtonElement }>())
  const me = useRef<maplibregl.Marker | null>(null)
  const dark = useMediaQuery("(prefers-color-scheme: dark)")
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const cards = useRef(new Map<string, RestaurantCard>())
  const popup = useRef<maplibregl.Popup | null>(null)
  const canHover = useMediaQuery("(hover: hover)")

  useEffect(() => {
    if (!el.current) return
    const m = new maplibregl.Map({
      container: el.current,
      style: isDark() ? STYLE_DARK : STYLE_LIGHT,
      center: [center.lng, center.lat],
      zoom: 13.4,
      attributionControl: { compact: true },
      cooperativeGestures: false,
      interactive,
    })
    // Fingers pinch to zoom; only mice get the +/− buttons.
    if (interactive && !matchMedia("(pointer: coarse)").matches) m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right")
    m.on("style.load", () => tint(m))
    map.current = m
    const store = markers.current
    return () => {
      store.clear()
      m.remove()
      map.current = null
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Follow the app theme.
  useEffect(() => {
    const m = map.current
    if (!m) return
    const obs = new MutationObserver(() => m.setStyle(isDark() ? STYLE_DARK : STYLE_LIGHT))
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] })
    return () => obs.disconnect()
  }, [dark])

  // "You are here"
  useEffect(() => {
    const m = map.current
    if (!m) return
    if (!me.current) {
      const dot = document.createElement("div")
      dot.className = "pp-me"
      dot.innerHTML = '<span></span>'
      me.current = new maplibregl.Marker({ element: dot }).setLngLat([center.lng, center.lat]).addTo(m)
    } else me.current.setLngLat([center.lng, center.lat])
  }, [center.lat, center.lng])

  // Restaurant markers
  useEffect(() => {
    const m = map.current
    if (!m) return
    const seen = new Set<string>()
    for (const c of items) {
      seen.add(c.id)
      cards.current.set(c.id, c)
      if (markers.current.has(c.id)) continue
      const node = document.createElement("button")
      node.type = "button"
      node.className = "pp-pin"
      node.setAttribute("aria-label", c.name)
      node.style.setProperty("--pin", `var(--r-${c.cuisines[0]?.region ?? "europe"})`)
      if (c.source === "curated") node.dataset.pick = "true"
      if (c.stampedSlugs.length) node.dataset.stamped = "true"
      node.addEventListener("click", (e) => {
        e.stopPropagation()
        onSelectRef.current?.(c.id)
      })
      const marker = new maplibregl.Marker({ element: node }).setLngLat([c.lng, c.lat]).addTo(m)
      const show = () => {
        const card = cards.current.get(c.id)
        if (!card || !map.current) return
        popup.current?.remove()
        popup.current = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 16, maxWidth: "280px", className: "pp-popup" })
          .setLngLat(marker.getLngLat())
          .setDOMContent(hoverCard(card))
          .addTo(map.current)
      }
      const hide = () => {
        popup.current?.remove()
        popup.current = null
      }
      if (canHover) {
        node.addEventListener("mouseenter", show)
        node.addEventListener("mouseleave", hide)
      }
      node.addEventListener("focus", show)
      node.addEventListener("blur", hide)
      markers.current.set(c.id, { marker, node })
    }
    for (const [id, { marker }] of markers.current) {
      if (!seen.has(id)) {
        marker.remove()
        markers.current.delete(id)
        cards.current.delete(id)
      }
    }
    if (items.length > 0) {
      const b = new maplibregl.LngLatBounds()
      b.extend([center.lng, center.lat])
      for (const c of items.slice(0, 40)) b.extend([c.lng, c.lat])
      m.fitBounds(b, { padding: 56, maxZoom: 15.2, duration: 600 })
    } else m.easeTo({ center: [center.lng, center.lat], zoom: 13.4, duration: 600 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, center.lat, center.lng])

  useEffect(() => {
    for (const [id, { node }] of markers.current) node.dataset.active = id === activeId ? "true" : "false"
    const active = activeId ? markers.current.get(activeId) : undefined
    if (active && map.current) {
      const ll = active.marker.getLngLat()
      if (!map.current.getBounds().contains(ll)) map.current.easeTo({ center: ll, duration: 400 })
    }
  }, [activeId, items])

  return <div ref={el} className={className} role="region" aria-label="Map of restaurants" />
}
