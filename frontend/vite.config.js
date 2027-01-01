import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ command, mode }) => {
  // On Render a missing or wrong API URL must fail the build, not ship a site that calls localhost.
  if (command === 'build' && globalThis.process.env.RENDER) {
    const apiUrl = (loadEnv(mode, globalThis.process.cwd(), 'VITE_').VITE_API_URL || '').replace(/\/+$/, '')
    if (!/^https:\/\/.+\/api$/.test(apiUrl)) {
      throw new Error('Set VITE_API_URL to the deployed backend, for example https://your-api.onrender.com/api')
    }
  }
  return { plugins: [react()] }
})
