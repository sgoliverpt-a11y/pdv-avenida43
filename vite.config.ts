import react from '@vitejs/plugin-react'
import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // separacao.html: mesma app, mas com o manifesto do app "Separação 43" (tablet)
  build: { rolldownOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), separacao: resolve(import.meta.dirname, 'separacao.html') } } },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'PDV Avenida 43',
        short_name: 'PDV 43',
        lang: 'pt-BR',
        id: '/pdv',
        start_url: '/pdv',
        // Só o PDV: assim /separacao e /admin não abrem dentro do app do celular
        scope: '/pdv',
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
        // A tela de separação tem página própria (separacao.html, via vercel.json)
        navigateFallbackDenylist: [/^\/separacao/],
        // Fotos, logo e telas ficam no celular para vender sem internet
        globPatterns: ['**/*.{js,css,html,png,webp,svg,webmanifest}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        // O PDF do extrato (jsPDF e o que ele carrega) é só do back office: não vai para o celular
        globIgnores: ['**/jspdf*.js', '**/html2canvas*.js', '**/purify*.js', '**/index.es-*.js'],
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
    {
      // O plugin do PWA põe o manifesto do PDV em toda página; a separação fica só com o dela
      name: 'manifesto-da-separacao',
      enforce: 'post',
      transformIndexHtml: {
        order: 'post',
        handler: (html, ctx) => (ctx.filename.endsWith('separacao.html')
          ? html.replace(/<link rel="manifest" href="\/manifest\.webmanifest"[^>]*>/, '') : html),
      },
    },
  ],
})
