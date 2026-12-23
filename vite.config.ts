import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  // GitHub Pages sert le jeu sous /DATOKPAVIBES/ : chemin fixé par l'action de déploiement.
  base: process.env.BASE_PATH ?? '/',
  server: { host: false },
  build: { target: 'es2020', chunkSizeWarningLimit: 900 },
  test: { include: ['tests/**/*.test.ts'], testTimeout: 20000 },
  plugins: [
    // Appli installable, jouable hors ligne après la première visite (tout est mis en cache).
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/favicon.svg', 'icons/apple-touch-icon.png'],
      manifest: {
        name: 'Dantokpa Dash',
        short_name: 'Dantokpa',
        description: 'Livre les commandes à travers le marché de Dantokpa et la ville, avant 22h.',
        lang: 'fr',
        theme_color: '#2b2f6b',
        background_color: '#2b2f6b',
        display: 'fullscreen',
        orientation: 'landscape',
        start_url: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,glb,webmanifest,json,mp3,webm,m4a,jpg}'],
        // Versions pleines des figurants Rocketbox : non chargées par le jeu (seuls koffi et police le sont).
        globIgnores: ['**/models/characters/[fm][0-9].glb'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
      },
    }),
  ],
} as never);
