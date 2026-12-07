import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'STARTUPREACH_')
  return {
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      proxy: {
        '/api': { target: env.STARTUPREACH_DEV_API_ORIGIN || 'http://127.0.0.1:4000' },
      },
    },
    preview: {
      proxy: {
        '/api': { target: env.STARTUPREACH_DEV_API_ORIGIN || 'http://127.0.0.1:4000' },
      },
    },
  }
})
