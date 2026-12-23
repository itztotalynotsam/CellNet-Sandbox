import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

// Cesium serves its static assets (Workers, Assets, ThirdParty, Widgets) from /cesium/.
// They are copied by `npm run setup:cesium` (also runs before dev/build via predev/prebuild).
export default defineConfig({
  // Relative base: the same build works at a domain root, in a GitHub Pages
  // project sub-path (/CellNet-Sandbox/) and inside Electron (app://cellnet/).
  base: './',
  plugins: [react(), tailwindcss()],
  server: { host: '127.0.0.1', port: 5173, strictPort: true },
  preview: { host: '127.0.0.1', port: 4173 },
  worker: { format: 'es' },
  build: {
    chunkSizeWarningLimit: 6000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/cesium') || id.includes('@cesium')) return 'cesium';
          if (id.includes('node_modules/maplibre-gl')) return 'maplibre';
          if (id.includes('node_modules/recharts') || id.includes('node_modules/d3-')) return 'charts';
          return undefined;
        },
      },
    },
  },
  optimizeDeps: {
    // Cesium and its CommonJS dependency mersenne-twister must be pre-bundled for the
    // dev server; otherwise browsers fail to import the CJS module as ESM.
    include: ['cesium', 'mersenne-twister', 'maplibre-gl', 'recharts', 'zustand'],
  },
});
