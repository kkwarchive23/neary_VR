import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || './',
  build: { rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), section1: fileURLToPath(new URL('./section-1.html', import.meta.url)) } } },
});
