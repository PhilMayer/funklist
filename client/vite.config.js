import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:3001',
      '^/(privacy|terms|text-signup)$': 'http://localhost:3001', // server/legal.js
    },
  },
})
