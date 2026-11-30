import { defineConfig } from 'vitest/config';

// Resolve @cortex/shared pelo fonte (export condition), sem exigir packages/shared/dist.
export default defineConfig({
  resolve: { conditions: ['@cortex/source'] },
  ssr: { resolve: { conditions: ['@cortex/source'] } },
});
