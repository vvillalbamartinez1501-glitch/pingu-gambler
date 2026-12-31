import { defineConfig } from 'vite';

export default defineConfig({
  base: '/pingu-gambler/',
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
  },
});
