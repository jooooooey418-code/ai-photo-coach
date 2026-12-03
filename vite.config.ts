import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/ai-photo-coach/',
  build: {
    outDir: 'dist',
    sourcemap: false,
    target: 'es2022',
    assetsDir: 'assets',
  },
  server: {
    host: '0.0.0.0',
    port: 5173,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
