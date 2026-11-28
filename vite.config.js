import { defineConfig } from 'vite';
export default defineConfig({
  // relative asset and data paths, so the build works from any folder (a domain root or a GitHub Pages /repo/ path)
  base: './',
  server: { port: 5173, host: true },
  build: { target: 'es2022', chunkSizeWarningLimit: 2000 },
});
