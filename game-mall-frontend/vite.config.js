import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  build: {
    // pages are lazy-loaded in App.jsx, so the 3D code is split out automatically
    chunkSizeWarningLimit: 1200,
  },
})
