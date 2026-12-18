import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Sadece yerel geliştirme (npm run dev) için: canlıda bu işi nginx yapıyor.
  server: {
    proxy: {
      // Görseller frontend'de /api/uploads/... olarak isteniyor, backend /uploads/... sunuyor
      '/api/uploads': {
        target: 'http://localhost:5000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api/, ''),
      },
      '/api': { target: 'http://localhost:5000', changeOrigin: true },
    },
  },
  build: {
    outDir: 'frontend',
    emptyOutDir: true,
  },
})
