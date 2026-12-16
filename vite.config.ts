import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// base './' — один и тот же dist работает локально, в Docker и на GitHub Pages.
export default defineConfig({
  base: './',
  plugins: [react()],
  server: { port: 5174 },
  preview: { port: 4174 },
})
