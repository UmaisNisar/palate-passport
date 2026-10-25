// Renders the PNG app icons from public/favicon.svg (bundled headless Chromium).
//   any       the crest large on the navy cover
//   maskable  the crest inside the 80% safe zone, so Android's circle/squircle crops never clip it
//   apple     iOS home screen (it rounds the corners itself)
import { chromium } from "@playwright/test"
import { readFileSync } from "node:fs"
const svg = readFileSync("public/favicon.svg", "utf8")
const jobs = [
  ["icon-192.png", 192, 0.8],
  ["icon-512.png", 512, 0.8],
  ["maskable-192.png", 192, 0.56],
  ["maskable-512.png", 512, 0.56],
  ["apple-touch-icon.png", 180, 0.66],
]
const b = await chromium.launch()
for (const [file, size, scale] of jobs) {
  const p = await b.newPage({ viewport: { width: size, height: size } })
  await p.setContent(`<html><body style="margin:0;background:#15233c;display:grid;place-items:center;height:100vh">${svg.replace("<svg ", `<svg width="${size * scale}" height="${size * scale}" `)}</body></html>`)
  await p.screenshot({ path: `public/${file}` })
}
await b.close()
