import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { BrowserRouter } from "react-router"
import { QueryClientProvider } from "@tanstack/react-query"
import { guessStartingCity } from "@/lib/location"
import { listenForInstall } from "@/lib/pwa"
import { queryClient } from "@/lib/queries"
import App from "./App"
import "./index.css"

// Start waking the API before React has even rendered.
void fetch("/api/health", { credentials: "include" }).catch(() => {})

// Installable app: catch the browser's install offer early, and serve the shell offline.
listenForInstall()
// Start a first visit in the nearest city we cover, not always Toronto.
guessStartingCity()
// An app doesn't pinch-zoom its own chrome. Safari ignores user-scalable=no, so stop its pinch
// gesture directly (maps still zoom: they read touches, not this gesture). Phones only.
if (matchMedia("(pointer: coarse)").matches) {
  const stop = (e: Event) => e.preventDefault()
  for (const type of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(type, stop, { passive: false })
}
if (import.meta.env.PROD && "serviceWorker" in navigator)
  window.addEventListener("load", () => void navigator.serviceWorker.register("/sw.js").catch(() => {}))

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
)
