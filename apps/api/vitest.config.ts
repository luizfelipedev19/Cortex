import { defineConfig } from 'vitest/config';

// Resolve @cortex/shared pelo fonte (export condition), sem exigir packages/shared/dist.
export default defineConfig({
  // Os testes de integração compartilham o banco e as settings globais.
  test: { fileParallelism: false },
  resolve: { conditions: ['@cortex/source'] },
  ssr: { resolve: { conditions: ['@cortex/source'] } },
});
