import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { wealthPathApiPlugin } from './server/localApi';

export default defineConfig({
  plugins: [react(), wealthPathApiPlugin()],
  base: './',
  server: {
    port: 5173,
    open: false,
  },
});
