import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    setupFiles: ['tests/setup.ts'],
    // Todos os arquivos compartilham o mesmo banco e o truncate entre testes.
    fileParallelism: false,
  },
});
