import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// No GitHub Pages a app vive em /URCharneca/ (definido no workflow de deploy).
const base = process.env.PAGES_BASE || '/'

export default defineConfig({
  base,
  build: {
    // Nomes de ficheiros só com letras e números: os hashes em base64 podem gerar nomes como
    // `Sheet--abc.js`, e o deploy do GitHub Pages falhou com eles.
    rollupOptions: { output: { hashCharacters: 'hex' } },
  },
  plugins: [
    react(),
    VitePWA({
      // 'prompt': a versão nova espera e é aplicada ao mudar de página (src/lib/appUpdate.ts), sem recarregar a meio do trabalho
      registerType: 'prompt',
      injectRegister: null,
      includeAssets: ['icons/*.png'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webp,webmanifest}'],
        cleanupOutdatedCaches: true,
        importScripts: ['push-sw.js'],
        // Tipos de letra (Google Fonts): guardados na primeira visita para a app manter o aspeto sem rede.
        // Sem eles, o CSS usa as alternativas de sistema (ver --font-sans / --font-display em src/index.css).
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'google-fonts-css', expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 } },
          },
          {
            urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
            handler: 'CacheFirst',
            options: {
              cacheName: 'google-fonts-files',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
      manifest: {
        id: base,
        name: 'U.R. Charneca Atletismo',
        short_name: 'URC Atletismo',
        description: 'App Oficial da Equipa de Atletismo da União Recreativa da Charneca (Armada Azul): Troféu de Cascais, provas, transporte, dorsais e treinos',
        theme_color: '#004c94',
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        // Emblema da U.R. Charneca. Os "maskable" têm margem: o Android corta o ícone em círculo ou quadrado.
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-192.png', sizes: '192x192', type: 'image/png', purpose: 'maskable' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      }
    })
  ]
})
