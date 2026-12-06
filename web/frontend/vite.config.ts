import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// `npm run dev`       → mock board in the browser (no hardware, no keys)
// `npm run dev:real`  → the real board through NETPIE, keys from public/config.js (see public/config.example.js)
// `npm run build`     → static files in dist/; the server adds /config.js (docs/deploy.md)
export default defineConfig({
  plugins: [react()],
  server: { port: 5173 },
});
