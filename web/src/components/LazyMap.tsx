import { lazy, Suspense } from "react"
import type { MapViewProps } from "./MapView"

const MapView = lazy(() => import("./MapView").then((m) => ({ default: m.MapView })))

/** The map library is large, so it loads only when a map is actually on screen. */
export function LazyMap(props: MapViewProps) {
  return (
    <Suspense fallback={<div className={`${props.className ?? ""} animate-pulse bg-paper-2`} aria-hidden />}>
      <MapView {...props} />
    </Suspense>
  )
}
