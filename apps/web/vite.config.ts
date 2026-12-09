import { defineConfig, defaultClientConditions } from 'vite';
import react from '@vitejs/plugin-react';

const polling =
  process.env.CHOKIDAR_USEPOLLING === 'true' || process.env.VITE_USE_POLLING === 'true';

export default defineConfig({
  plugins: [react()],
  resolve: { conditions: ['@cortex/source', ...defaultClientConditions] },
  // Testes (SSR do Vite) também leem o pacote compartilhado pelo código-fonte, nunca por um dist antigo.
  ssr: { resolve: { conditions: ['@cortex/source'] } },
  server: {
    host: true,
    port: 5173,
    // Em Docker/Windows o inotify não propaga eventos; polling garante o hot reload.
    watch: polling ? { usePolling: true } : undefined,
    proxy: {
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET ?? 'http://localhost:3000',
        changeOrigin: true,
        // Anexa o IP do cliente ao X-Forwarded-For (a API confia em 1 salto).
        xfwd: true,
      },
    },
  },
});
