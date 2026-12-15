import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// Aislamiento entre orígenes para Stockfish multihilo (en producción: public/_headers).
const isolation = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '2.0.0') },
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: null,
      includeAssets: ['favicon.svg', 'pieces/**/*.svg', 'data/*'],
      manifest: {
        name: 'IraChess',
        short_name: 'IraChess',
        description: 'Aprende de tus partidas de ajedrez: análisis con Stockfish, problemas y entrenamiento.',
        lang: 'es',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        display_override: ['window-controls-overlay', 'standalone'],
        background_color: '#0A0F1F',
        theme_color: '#0A0F1F',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        file_handlers: [{ action: '/', accept: { 'application/x-chess-pgn': ['.pgn'] } }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,woff2,png,tsv,csv}'],
        globIgnores: ['engine/**', 'packs/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: '/index.html',
        runtimeCaching: [
          {
            // El motor se guarda al usarlo por primera vez (funciona sin conexión después).
            urlPattern: ({ url }) => url.pathname.startsWith('/engine/') && !url.pathname.startsWith('/engine/full/'),
            handler: 'CacheFirst',
            options: { cacheName: 'engine', expiration: { maxEntries: 12 } },
          },
        ],
      },
    }),
  ],
  server: { headers: isolation },
  preview: { headers: isolation },
  build: { target: 'es2022', sourcemap: false, chunkSizeWarningLimit: 700 },
  worker: { format: 'es' },
});
