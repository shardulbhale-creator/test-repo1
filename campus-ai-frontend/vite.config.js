import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const BACKEND_TARGET = 'http://127.0.0.1:8000'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  base: './', // Ensures assets load reliably on Vercel, GitHub Pages, or any domain
  server: {
    host: true, // Listen on all network addresses (0.0.0.0) so phone can access on local Wi-Fi
    port: 5173,
    allowedHosts: true, // Allow all hosts (including Cloudflare Tunnel)
    proxy: {
      '/api': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      '/chat': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      '/quiz': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      '/code': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      '/studyplan': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      '/auth': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      '/sync': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
      '/health': {
        target: BACKEND_TARGET,
        changeOrigin: true,
      },
    },
  },
})
