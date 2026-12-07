import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Environment files live at the repository root (.env.local), which Vite would not
  // read by default because this app is served from frontend/.
  envDir: '..',
})