import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const localHttpsDirectory = resolve('server', 'local-https')
const localHttpsKey = resolve(localHttpsDirectory, 'key.pem')
const localHttpsCertificate = resolve(localHttpsDirectory, 'cert.pem')
const localHttps = existsSync(localHttpsKey) && existsSync(localHttpsCertificate)
  ? {
      key: readFileSync(localHttpsKey),
      cert: readFileSync(localHttpsCertificate),
    }
  : undefined

if (process.env.LOVEAPP_HTTPS === '1' && !localHttps) {
  throw new Error('Certificat HTTPS local introuvable dans server/local-https/.')
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    https: localHttps,
    proxy: {
      '/api': 'http://127.0.0.1:3001',
      '/socket.io': {
        target: 'http://127.0.0.1:3001',
        ws: true,
      },
    },
  },
})
