import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, '.'),
    },
  },
  server: {
    proxy: {
      // web/scripts/dev_api_server.py runs the real web/api/*.py handlers
      // locally on these two ports -- see that script's own docstring.
      '/api/triage': 'http://127.0.0.1:8787',
      '/api/liveness': 'http://127.0.0.1:8788',
    },
  },
});
