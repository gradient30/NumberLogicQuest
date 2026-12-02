import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  // GitHub Pages serves the site at /NumberLogicQuest/, so assets must be relative to that path.
  // Local dev (npm run dev) still works at /.
  base: '/NumberLogicQuest/',
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
})
