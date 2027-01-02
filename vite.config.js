import {registrationCatalog} from './scripts/registration-catalog.mjs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), registrationCatalog()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: 'phone', test: /node_modules\/libphonenumber-js\// },
            { name: 'languages', test: /src\/(translations|system-i18n|final-i18n)\.js$/ }
          ]
        }
      }
    }
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true
      }
    }
  }
})
