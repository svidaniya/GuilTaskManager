import { resolve } from 'path'
import { API_CONNECT_SOURCE } from './src/config/api'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  main: {},
  preload: {},
  renderer: {
    resolve: {
      alias: {
        '@renderer': resolve('src/renderer/src')
      }
    },
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'local-api-csp',
        transformIndexHtml: (html) =>
          html.replace('__LOCAL_API_CONNECT_SOURCE__', API_CONNECT_SOURCE)
      }
    ]
  }
})
