import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { APP_VERSION } from './shared/version.js';

// In dev, Vite serves the UI on :5173 and proxies sockets/API to the game server on :3000.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Shown in the hub footer, so you can tell which version is live.
  define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
  server: {
    host: true,
    allowedHosts: true,
    proxy: {
      '/socket.io': { target: 'http://localhost:3000', ws: true },
      '/api': 'http://localhost:3000',
    },
  },
});
