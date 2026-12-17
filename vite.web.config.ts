// Sobe só a interface no navegador comum, com a API falsa (src/renderer/mockApi.ts).
// Uso: npm run dev:web
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'path';

export default defineConfig({
  root: resolve(__dirname, 'src/renderer'),
  plugins: [react()],
  resolve: {
    alias: {
      '@renderer': resolve(__dirname, 'src/renderer'),
    },
  },
  server: {
    port: 5173,
    fs: { allow: [__dirname] },
  },
});
