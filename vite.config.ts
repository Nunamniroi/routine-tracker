import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import fs from 'node:fs'
import path from 'node:path'

// Демо-сторінка …/demo/ має власний маніфест (інша назва й іконка — окремий застосунок на телефоні).
// Плагін PWA додає основний маніфест у кожну сторінку — для демо прибираємо його.
let outDir = 'dist'
const demoOwnManifest: Plugin = {
  name: 'demo-own-manifest',
  apply: 'build',
  configResolved: c => { outDir = c.build.outDir },
  closeBundle: () => {
    const f = path.resolve(outDir, 'demo/index.html')
    if (!fs.existsSync(f)) return
    const html = fs.readFileSync(f, 'utf8')
    fs.writeFileSync(f, html.replace(/<link rel="manifest" href="[^"]*\/manifest\.webmanifest"[^>]*>/g, m => m.includes('/demo/') ? m : ''))
  },
}

export default defineConfig({
  base: process.env.BASE ?? '/',
  build: { rollupOptions: { input: { main: 'index.html', demo: 'demo/index.html' } } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Трекер рутини',
        short_name: 'Рутина',
        description: 'Стріки з пощадою, таймер для практик, «не роблю» і статистика',
        lang: 'uk',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0E0F12',
        theme_color: '#0E0F12',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,png,svg,webmanifest}'], navigateFallback: 'index.html', navigateFallbackDenylist: [/\/demo\//] },
    }),
    demoOwnManifest, // після PWA: прибирає вже вставлений основний маніфест
  ],
  test: { environment: 'node' },
})
