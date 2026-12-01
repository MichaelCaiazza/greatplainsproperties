import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
// __PREVIEW__: true only in the single-file preview (tools/single-file.mjs), which opens with sample deals.
export default defineConfig({ plugins: [react()], define: { __PREVIEW__: 'false' } })
