import { defineConfig } from 'vite'
import { resolve } from 'path'
export default defineConfig({
  root: 'src', base: './',
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 9000, target: 'chrome130',
    rollupOptions: { input: { sheet: resolve('src/sheet/index.html'), doc: resolve('src/doc/index.html') } } }
})
