import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/**
 * Emits sw.js with this build's version and its app-shell files baked in. A browser only
 * installs a new worker when the script's bytes change, and installing it is what clears the
 * previous deploy's caches. The map library and its worker are left to load on demand.
 */
function serviceWorker(): Plugin {
  return {
    name: 'pp-service-worker',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => f.startsWith('assets/'))
      const precache = files.filter((f) => /\.(js|css)$/.test(f) && !/maplibre|MapView/i.test(f)).map((f) => `/${f}`)
      const version = createHash('sha256').update(files.sort().join('|')).digest('hex').slice(0, 12)
      const source = readFileSync(path.resolve(__dirname, 'sw/sw.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(precache))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), serviceWorker()],
  resolve: { alias: { '@': path.resolve(__dirname, './src') } },
  server: {
    port: 5173,
    proxy: { '/api': { target: process.env.API_URL ?? 'http://localhost:5180', changeOrigin: true } },
  },
  optimizeDeps: { exclude: ['maplibre-gl'] },
  build: { chunkSizeWarningLimit: 1200 },
})
