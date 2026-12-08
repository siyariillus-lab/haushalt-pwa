/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }
const tesseractVersion = (
  JSON.parse(readFileSync(new URL('./node_modules/tesseract.js/package.json', import.meta.url), 'utf8')) as { version: string }
).version

function gitSha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7)
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() || 'dev'
  } catch {
    return 'dev'
  }
}

let base = process.env.VITE_BASE || '/'
if (!base.startsWith('/')) base = '/' + base
if (!base.endsWith('/')) base += '/'

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_TIME__: JSON.stringify(new Date().toISOString()),
    __GIT_SHA__: JSON.stringify(gitSha()),
    __TESSERACT_VERSION__: JSON.stringify(tesseractVersion),
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: false,
      // Alle Dateien (inkl. Icons) werden über globPatterns precached – keine Duplikate
      includeAssets: [],
      includeManifestIcons: false,
      manifest: {
        id: base,
        name: 'Haushalt',
        short_name: 'Haushalt',
        description: 'Einkaufsliste, Quittungen, Garantien und Abos – offline auf deinem Handy.',
        lang: 'de-CH',
        dir: 'ltr',
        theme_color: '#0b0f14',
        background_color: '#0b0f14',
        display: 'standalone',
        orientation: 'portrait',
        scope: base,
        start_url: base,
        categories: ['productivity', 'lifestyle'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // OCR-Dateien (Worker, WASM-Core, Sprachdaten ~6 MB) NICHT beim Installieren laden,
        // sondern erst bei der ersten Texterkennung (runtimeCaching unten) → danach offline verfügbar
        globIgnores: ['ocr/**'],
        runtimeCaching: [
          {
            urlPattern: new RegExp(`^[^?#]*${base.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}ocr/`),
            handler: 'CacheFirst',
            options: {
              cacheName: 'ocr-assets',
              // Pfade sind versioniert (tesseract-<version>/) → alte Versionen fallen per LRU raus
              expiration: { maxEntries: 12, purgeOnQuotaError: false },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
        clientsClaim: true,
        skipWaiting: true,
        cleanupOutdatedCaches: true,
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
