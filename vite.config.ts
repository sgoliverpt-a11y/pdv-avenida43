import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'PDV Avenida 43',
        short_name: 'PDV 43',
        lang: 'pt-BR',
        start_url: '/pdv',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#ffffff',
        theme_color: '#4caf50',
        icons: [
          { src: '/logo-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/logo-512.png', sizes: '512x512', type: 'image/png' },
        ],
      },
      workbox: {
        navigateFallback: '/index.html',
        // Fotos, logo e telas ficam no celular para vender sem internet
        globPatterns: ['**/*.{js,css,html,png,webp,svg,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // Fotos enviadas pelo back office (Supabase Storage): guardadas no celular na primeira vez que aparecem.
        // Cada troca de foto gera um arquivo novo, então o cache nunca fica com a foto velha.
        runtimeCaching: [{
          urlPattern: ({ url }) => url.pathname.startsWith('/storage/v1/object/public/produtos/'),
          handler: 'CacheFirst',
          options: {
            cacheName: 'fotos-produtos',
            expiration: { maxEntries: 400, maxAgeSeconds: 60 * 60 * 24 * 365 },
            cacheableResponse: { statuses: [0, 200] },
          },
        }],
      },
    }),
  ],
})
