import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, searchForWorkspaceRoot } from 'vite'

const backend = process.env.VITE_BACKEND_URL ?? 'http://127.0.0.1:8000'

// The SPA reaches the Laravel API through this proxy in development, so requests stay same-origin.
const proxied = { target: backend, changeOrigin: false }

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  build: {
    rolldownOptions: {
      output: {
        // Third-party code in a few long-lived chunks, cached across deploys that only change app code.
        codeSplitting: {
          groups: [
            { name: 'react-vendor', test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/, priority: 30 },
            { name: 'ui-vendor', test: /node_modules[\\/](radix-ui|@radix-ui|cmdk|sonner|lucide-react|@floating-ui)[\\/]/, priority: 20 },
            { name: 'data-vendor', test: /node_modules[\\/](@tanstack|zod|react-hook-form|@hookform)[\\/]/, priority: 20 },
          ],
        },
      },
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    proxy: {
      '/api': proxied,
      // Invoice fonts are served by the API (api/public/fonts) so the editor and the PDF use the same files.
      '/fonts': proxied,
    },
    // ../shared holds data both the API and the SPA read (currencies, calculation test cases).
    fs: { allow: [searchForWorkspaceRoot(process.cwd()), fileURLToPath(new URL('../shared', import.meta.url))] },
  },
})
