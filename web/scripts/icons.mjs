// Renders the PNG app icons from public/favicon.svg (bundled headless Chromium).
import { chromium } from "@playwright/test"
import { readFileSync } from "node:fs"
const svg = readFileSync("public/favicon.svg", "utf8")
const b = await chromium.launch()
for (const size of [192, 512]) {
  const p = await b.newPage({ viewport: { width: size, height: size } })
  // Full-bleed square with the crest inset, so maskable crops stay inside the safe zone.
  await p.setContent(`<html><body style="margin:0;background:#15233c;display:grid;place-items:center;height:100vh">${svg.replace("<svg ", `<svg width="${size * 0.8}" height="${size * 0.8}" `)}</body></html>`)
  await p.screenshot({ path: `public/icon-${size}.png` })
}
await b.close()
