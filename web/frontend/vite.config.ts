import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run dev`       → mock board in the browser (no backend needed)
// `npm run dev:real`  → talks to the Rust backend; /api is proxied to it
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.TRIPWIRE_BACKEND ?? 'http://localhost:8080', ws: true, changeOrigin: true },
    },
  },
});
